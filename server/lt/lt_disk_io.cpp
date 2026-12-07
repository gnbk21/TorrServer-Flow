// libtorrent custom disk_interface implementation.
//
// Backs every piece read/write/hash with a Go callback. New torrents get
// a shim-minted storage_id; Go uses that id to associate operations with
// the right per-torrent Cache. The translation between libtorrent's
// `peer_request` (piece + offset + length) and the Go-side Piece layout
// is a 1:1 pass-through.
//
// Callbacks run on a bounded piece-ordered worker queue; completions return
// to libtorrent's network executor. Go owns the RAM/disk cache and verification
// bitmap. The native queue retains only in-flight buffers, never a second cache.

#include "lt_disk_io.h"
#include "lt_io_queue.hpp"
#include <libtorrent/disk_observer.hpp>
#include "lt_shim.h"

#include <libtorrent/disk_buffer_holder.hpp>
#include <libtorrent/disk_interface.hpp>
#include <libtorrent/file_storage.hpp>
#include <libtorrent/hasher.hpp>
#include <libtorrent/io_context.hpp>
#include <libtorrent/peer_request.hpp>
#include <libtorrent/session_params.hpp>
#include <libtorrent/storage_defs.hpp>
#include <libtorrent/units.hpp>
#include <libtorrent/version.hpp>
#if LIBTORRENT_VERSION_NUM >= 20103
#include <libtorrent/torrent_info.hpp>
#elif LIBTORRENT_VERSION_NUM >= 20100
#include <libtorrent/aux_/torrent.hpp>
#else
#include <libtorrent/torrent.hpp>
#endif

#include <atomic>
#include <array>
#include <algorithm>
#include <stdexcept>
#include <condition_variable>
#include <cstdlib>
#include <cstring>
#include <deque>
#include <functional>
#include <memory>
#include <mutex>
#include "lt_shared_mutex.hpp"
#include <thread>
#include <unordered_map>
#include <vector>

namespace lt = libtorrent;

// ============================================================================
// global Go-callback registry
// ============================================================================
namespace {

// Posted read completions may outlive the disk backend during shutdown. Their
// allocator therefore has process lifetime and separately bounds retained bytes.
class completion_allocator final : public lt::buffer_allocator_interface {
public:
    static constexpr std::size_t kStandardBlockSize = 16 * 1024;
    static constexpr std::size_t kMaxPooledBlocks = 256; // 4 MiB ceiling

    ~completion_allocator() {
        std::lock_guard<std::mutex> lock(pool_mu_);
        for (auto* header : freelist_) std::free(header);
        freelist_.clear();
    }

    char* allocate(std::size_t size) {
        auto used = bytes_.load();
        do {
            if (size > flow_io_queue::limit_bytes-used) return nullptr;
        } while (!bytes_.compare_exchange_weak(used, used+size));
        std::size_t* header = nullptr;
        if (size == kStandardBlockSize) {
            std::lock_guard<std::mutex> lock(pool_mu_);
            if (!freelist_.empty()) {
                header = freelist_.back();
                freelist_.pop_back();
            }
        }
        if (!header) {
            header = static_cast<std::size_t*>(std::malloc(sizeof(std::size_t)+size));
            if (!header) { bytes_ -= size; return nullptr; }
            *header = size;
        }
        return reinterpret_cast<char*>(header+1);
    }
    void free_disk_buffer(char* buffer) override {
        if (!buffer) return;
        auto* header = reinterpret_cast<std::size_t*>(buffer)-1;
        auto const size = *header;
        bytes_ -= size;
        if (size == kStandardBlockSize) {
            std::lock_guard<std::mutex> lock(pool_mu_);
            if (freelist_.size() < kMaxPooledBlocks) {
                freelist_.push_back(header);
                return;
            }
        }
        std::free(header);
    }
#if LIBTORRENT_VERSION_NUM >= 20100
    void free_multiple_buffers(lt::span<char*> buffers) override {
        for (auto* buffer : buffers) free_disk_buffer(buffer);
    }
#endif
private:
    std::atomic<std::size_t> bytes_{0};
    std::mutex pool_mu_;
    std::vector<std::size_t*> freelist_;
};
completion_allocator g_completion_allocator;

std::mutex                g_cb_mu;
tsl_storage_callbacks     g_cb{};
bool                      g_cb_set = false;
std::mutex g_io_mu;
std::vector<flow_io_queue*> g_io_queues;
std::array<std::atomic<uint64_t>, 32> g_wait_hist{}, g_callback_hist{};
std::atomic<uint64_t> g_completed{0}, g_wait_max{0}, g_callback_max{0};
// A retiring session may still own posted completions when its replacement
// opens storage. IDs must not collide in the process-wide Go cache registry.
std::atomic<int64_t> g_next_storage_id{1};

void record_latency(uint64_t value, std::array<std::atomic<uint64_t>, 32>& hist,
                    std::atomic<uint64_t>& maximum) {
    auto old = maximum.load();
    while (value > old && !maximum.compare_exchange_weak(old, value)) {}
    unsigned bucket = 0;
    auto remaining = value;
    while (remaining > 1 && bucket < 31) { remaining = (remaining+1)/2; ++bucket; }
    ++hist[bucket];
}
void record_io_latency(uint64_t wait, uint64_t execution) {
    record_latency(wait, g_wait_hist, g_wait_max);
    record_latency(execution, g_callback_hist, g_callback_max);
    ++g_completed;
}
uint64_t percentile(std::array<std::atomic<uint64_t>, 32> const& hist) {
    uint64_t total = 0, seen = 0;
    for (auto const& bucket : hist) total += bucket.load();
    if (!total) return 0;
    auto const target = total-total/20;
    for (unsigned i = 0; i < hist.size(); ++i) {
        seen += hist[i].load();
        if (seen >= target) return uint64_t(1) << i;
    }
    return uint64_t(1) << 31;
}

bool callbacks_complete(tsl_storage_callbacks const& c) {
    return c.open && c.close && c.deleted && c.read && c.write && c.have;
}

} // namespace

extern "C" void lt_storage_io_stats(tsl_io_stats* out) {
    if (!out) return;
    *out = {};
    std::lock_guard<std::mutex> lock(g_io_mu);
    for (auto* queue : g_io_queues) {
        auto const s = queue->status();
        out->queued_bytes += s.bytes;
        out->peak_queue_bytes += s.peak;
        out->queued_jobs += s.jobs;
        out->rejected_jobs += s.rejected;
    }
    out->completed_jobs = g_completed.load();
    out->wait_p95_us = percentile(g_wait_hist);
    out->wait_max_us = g_wait_max.load();
    out->callback_p95_us = percentile(g_callback_hist);
    out->callback_max_us = g_callback_max.load();
}

extern "C" int lt_install_storage_callbacks_full(tsl_storage_callbacks const* cb) {
    std::lock_guard<std::mutex> lk(g_cb_mu);
    if (!cb) {
        g_cb = {};
        g_cb_set = false;
        return LT_OK;
    }
    if (!callbacks_complete(*cb)) return LT_ERR_INVALID;
    g_cb = *cb;
    g_cb_set = true;
    return LT_OK;
}

bool tsl_has_storage_callbacks() {
    std::lock_guard<std::mutex> lk(g_cb_mu);
    return g_cb_set;
}

namespace {
// Snapshot of the registered callbacks. Holds a local copy at session
// creation time so a later lt_install_storage_callbacks_full(nullptr) on
// another thread can't pull the rug out.
tsl_storage_callbacks current_callbacks() {
    std::lock_guard<std::mutex> lk(g_cb_mu);
    return g_cb;
}
} // namespace

// ============================================================================
// helpers
// ============================================================================
namespace {

inline lt::storage_error make_io_error(char const* op) {
    lt::storage_error se;
    // errc values belong to the portable generic category. Windows system
    // code 5 means access denied, not the generic I/O error with value 5.
    se.ec = boost::system::errc::make_error_code(boost::system::errc::io_error);
    se.operation = std::strncmp(op, "write", 5) == 0
        ? lt::operation_t::file_write : lt::operation_t::file_read;
    return se;
}

inline std::string sha1_raw_from(lt::sha1_hash const& h) {
    return std::string(reinterpret_cast<char const*>(h.data()), 20);
}

// libtorrent's storage_index_t is aux::strong_typedef wrapping either
// `int` (Ubuntu's 2.0.10 packaged headers) or `unsigned int` (upstream
// RC_2_0 git). Use the public underlying_index_t meta-function so the
// shim compiles against both.
inline int64_t storage_id_of(lt::storage_index_t s) {
    using U = typename lt::aux::underlying_index_t<lt::storage_index_t>::type;
    return static_cast<int64_t>(static_cast<U>(s));
}

// libtorrent 2.1 turned status_t into a flags type: "no error" is the empty
// flag set and the bits live in lt::disk_status::*. 2.0 spelled the same
// thing status_t::no_error. One name for both so the handlers read clean.
#if LIBTORRENT_VERSION_NUM >= 20100
constexpr lt::status_t tsl_status_ok{};
#else
constexpr lt::status_t tsl_status_ok = lt::status_t::no_error;
#endif

} // namespace

// ============================================================================
// the custom disk_interface
// ============================================================================
extern "C" int lt_storage_prune_partial(int64_t storage_id, int piece) {
    auto cb = current_callbacks();
    return cb.prune ? cb.prune(storage_id, piece) : 0;
}

extern "C" int lt_storage_evict_complete(int64_t storage_id, int piece) {
    auto cb = current_callbacks();
    return cb.evict ? cb.evict(storage_id, piece) : 0;
}

namespace {

struct storage_state {
    std::shared_ptr<lt::file_storage const> files;
    int          num_pieces   = 0;
    int          piece_length = 0;
    lt::sha1_hash info_hash;
    int64_t id = 0;
    tsl_storage_callbacks callbacks{};
    ~storage_state() { if (callbacks.close) callbacks.close(id); }
};

class tsl_disk_io final
    : public lt::disk_interface
    , public lt::buffer_allocator_interface
{
public:
    tsl_disk_io(lt::io_context& io,
                lt::settings_interface const& sets,
                lt::counters& cnt,
                tsl_storage_callbacks const& cb)
        : io_(io), sets_(sets), cnt_(cnt), cb_(cb)
    {
        std::lock_guard<std::mutex> lock(g_io_mu);
        g_io_queues.push_back(&work_);
    }

    ~tsl_disk_io() override {
        work_.stop();
        std::lock_guard<std::mutex> lock(g_io_mu);
        g_io_queues.erase(std::remove(g_io_queues.begin(), g_io_queues.end(), &work_), g_io_queues.end());
    }

    // ----- storage lifecycle -----

    lt::storage_holder new_torrent(lt::storage_params const& p,
                                   std::shared_ptr<void> const& owner) override
    {
        int64_t idx = g_next_storage_id.fetch_add(1);

        auto ss = std::make_shared<storage_state>();
        ss->id = idx;
        ss->callbacks = cb_;
        ss->files = std::make_shared<lt::file_storage>(p.files);
        ss->num_pieces = ss->files->num_pieces();
        ss->piece_length = ss->files->piece_length();
        ss->info_hash = p.info_hash;

        {
            std::unique_lock<flow_shared_mutex> lk(map_mu_);
            storages_.emplace(idx, ss);
        }

        auto raw = sha1_raw_from(p.info_hash);
        if (cb_.open_full && owner) {
#if LIBTORRENT_VERSION_NUM >= 20103
            auto ti = std::static_pointer_cast<lt::torrent_info>(owner);
            auto const& hashes = ti->info_hashes();
#elif LIBTORRENT_VERSION_NUM >= 20100
            auto tor = std::static_pointer_cast<lt::aux::torrent>(owner);
            auto const& hashes = tor->info_hash();
#else
            auto tor = std::static_pointer_cast<lt::torrent>(owner);
            auto const& hashes = tor->info_hash();
#endif
            std::array<uint8_t,33> identity{};
            if (hashes.has_v1()) std::memcpy(identity.data(), hashes.v1.data(), 20);
            else { std::memcpy(identity.data(), hashes.v2.data(), 32); identity[32]=2; }
            cb_.open_full(idx, identity.data(), ss->num_pieces, ss->piece_length);
        } else cb_.open(idx, reinterpret_cast<uint8_t const*>(raw.data()),
                       ss->num_pieces, ss->piece_length);
        if (cb_.size) cb_.size(idx, p.files.total_size());
        // BEP 52 file tails may be short in the middle of the torrent. Publish
        // their actual resident size before any native write can be queued.
        if (p.files.v2() && cb_.geometry) {
            std::vector<int64_t> tails;
            for (auto file : p.files.file_range()) {
                if (p.files.pad_file_at(file) || p.files.file_size(file)<=0) continue;
                auto piece=lt::piece_index_t(int((p.files.file_offset(file)+p.files.file_size(file)-1)/ss->piece_length));
                int const size=p.files.piece_size2(piece);
                if (size!=p.files.piece_size(piece)) {
                    tails.push_back(int(piece));tails.push_back(size);
                }
            }
            if (!tails.empty()) cb_.geometry(idx,tails.data(),int(tails.size()/2));
        }

        if (cb_.ready) cb_.ready(idx);
        auto storage_idx = lt::storage_index_t(static_cast<int>(idx));
        return lt::storage_holder(storage_idx, *this);
    }

    void remove_torrent(lt::storage_index_t s) override {
        int64_t idx = storage_id_of(s);
        {
            std::unique_lock<flow_shared_mutex> lk(map_mu_);
            storages_.erase(idx);
        }
        // Queued jobs retain the storage until their callbacks have settled.
    }

    void abort(bool /*wait*/) override { work_.stop(); }

    // ----- I/O -----

    void async_read(lt::storage_index_t s,
                    lt::peer_request const& r,
                    std::function<void(lt::disk_buffer_holder, lt::storage_error const&)> handler,
                    lt::disk_job_flags_t /*flags*/ = {}) override
    {
        auto state = storage(s);
        auto h = std::make_shared<decltype(handler)>(std::move(handler));
        auto fail = [this, h] {
            lt::post(io_, [h] { (*h)(lt::disk_buffer_holder{}, make_io_error("read")); });
        };
        bool throttle = false;
        if (!state || r.length <= 0 || r.start < 0 || int(r.piece)<0 || int(r.piece)>=state->num_pieces
            || r.start>state->files->piece_size(r.piece) || r.length>state->files->piece_size(r.piece)-r.start
            || !work_.submit(storage_id_of(s), int(r.piece),
                std::size_t(r.length), [this, state, r, h] {
            char* buf = g_completion_allocator.allocate(std::size_t(r.length));
            lt::storage_error err;
            int const actual = state->files->v2()
                ? std::min(r.length,std::max(0,state->files->piece_size2(r.piece)-r.start)) : r.length;
            if (!buf || (actual>0 && cb_.read(state->id, int(r.piece), r.start,
                    reinterpret_cast<uint8_t*>(buf), actual) != actual)) err=make_io_error("read");
            if (buf && actual<r.length) std::memset(buf+actual,0,r.length-actual);
#if LIBTORRENT_VERSION_NUM >= 20100
            lt::disk_buffer_holder holder(g_completion_allocator, buf);
#else
            lt::disk_buffer_holder holder(g_completion_allocator, buf, r.length);
#endif
            lt::post(io_, [h, state, holder = std::move(holder), err]() mutable {
                (*h)(std::move(holder), err);
            });
        }, throttle)) fail();
    }

    bool async_write(lt::storage_index_t s,
                     lt::peer_request const& r, char const* buf,
                     std::shared_ptr<lt::disk_observer> observer,
                     std::function<void(lt::storage_error const&)> handler,
                     lt::disk_job_flags_t /*flags*/ = {}) override
    {
        auto state = storage(s);
        auto h = std::make_shared<decltype(handler)>(std::move(handler));
        bool throttle = false;
        // libtorrent owns buf only until this call returns. The queue budget
        // includes this copy; there is no second piece cache or write staging.
        if (!state || !buf || r.length <= 0 || r.start<0 || int(r.piece)<0 || int(r.piece)>=state->num_pieces
            || r.start>state->files->piece_size(r.piece) || r.length>state->files->piece_size(r.piece)-r.start
            || std::size_t(r.length) > flow_io_queue::limit_bytes) {
            lt::post(io_, [h] { (*h)(make_io_error("write")); });
            return false;
        }
        std::shared_ptr<std::vector<char>> data;
        try { data = std::make_shared<std::vector<char>>(buf, buf+r.length); }
        catch (...) {
            lt::post(io_, [h] { (*h)(make_io_error("write:allocate")); });
            return false;
        }
        auto wake = [this, observer] {
            if (observer) lt::post(io_, [observer] { observer->on_disk(); });
        };
        if (!work_.submit(state->id, int(r.piece), data->size(), [this, state, r, data, h] {
            lt::storage_error err;
            int const actual = state->files->v2()
                ? std::min(r.length,std::max(0,state->files->piece_size2(r.piece)-r.start)) : r.length;
            bool const valid_pad=std::all_of(data->begin()+actual,data->end(),[](char byte){return byte==0;});
            if (!valid_pad || (actual>0 && cb_.write(state->id, int(r.piece), r.start,
                    reinterpret_cast<uint8_t const*>(data->data()), actual) != actual))
                err = make_io_error("write");
            lt::post(io_, [h, state, err] { (*h)(err); });
        }, throttle, std::move(wake))) {
            lt::post(io_, [h] { (*h)(make_io_error("write:queue-full")); });
            return false;
        }
        return throttle;
    }

    void async_hash(lt::storage_index_t s, lt::piece_index_t piece,
                    lt::span<lt::sha256_hash> v2, lt::disk_job_flags_t flags,
                    std::function<void(lt::piece_index_t, lt::sha1_hash const&, lt::storage_error const&)> handler) override
    {
        auto state = storage(s);
        auto h = std::make_shared<decltype(handler)>(std::move(handler));
        bool throttle = false;
        // Stream SHA-1 through a fixed buffer instead of allocating an entire
        // potentially very large piece on each of four workers.
        if (!state || !work_.submit(storage_id_of(s), int(piece), 64*1024,
                [this, state, piece, v2, flags, h] {
            lt::storage_error err;
            lt::sha1_hash digest;
            try {
                if (int(piece)<0 || int(piece)>=state->num_pieces)
                    throw std::out_of_range("piece hash");
                bool const want_v1 = bool(flags & lt::disk_interface::v1_hash);
                int const data_length = state->files->v2()
                    ? state->files->piece_size2(piece) : state->files->piece_size(piece);
                int const length = want_v1 ? state->files->piece_size(piece) : data_length;
                int const blocks = (data_length+lt::default_block_size-1)/lt::default_block_size;
                if (!v2.empty() && v2.size()<blocks) throw std::out_of_range("block hash span");
                for (auto& block_hash : v2) block_hash.clear();
                std::array<char, 64*1024> data;
                lt::hasher hash;
                for (int offset = 0; offset < length; ) {
                    int const count = std::min(int(data.size()), length-offset);
                    int const actual = std::min(count, std::max(0,data_length-offset));
                    // Hybrid SHA-1 includes the known alignment pad, while BEP
                    // 52 hashes only actual file bytes (including short blocks).
                    std::fill(data.begin(), data.begin()+count, 0);
                    if (actual>0 && cb_.read(state->id, int(piece), offset,
                            reinterpret_cast<uint8_t*>(data.data()), actual) != actual) {
                        err = make_io_error("hash:short-read"); break;
                    }
                    if (want_v1) hash.update(lt::span<char const>(data.data(), count));
                    if (!v2.empty()) {
                        for (int local=0; local<actual;local+=lt::default_block_size) {
                            int const bytes=std::min(lt::default_block_size,actual-local);
                            v2[(offset+local)/lt::default_block_size] = lt::hasher256(lt::span<char const>(data.data()+local,bytes)).final();
                        }
                    }
                    offset += count;
                }
                if (!err.ec && want_v1) digest = hash.final();
            } catch (...) { err = make_io_error("hash"); }
            lt::post(io_, [h, state, piece, digest, err] { (*h)(piece, digest, err); });
        }, throttle)) lt::post(io_, [h, piece] { (*h)(piece, lt::sha1_hash{}, make_io_error("hash:queue-full")); });
    }

    void async_hash2(lt::storage_index_t s,
                     lt::piece_index_t piece,
                     int offset,
                     lt::disk_job_flags_t,
                     std::function<void(lt::piece_index_t, lt::sha256_hash const&, lt::storage_error const&)> handler) override
    {
        auto state = storage(s);
        auto h = std::make_shared<decltype(handler)>(std::move(handler));
        bool throttle = false;
        if (!state || !work_.submit(storage_id_of(s), int(piece), lt::default_block_size,
                [this,state,piece,offset,h] {
            lt::storage_error err;
            lt::sha256_hash digest;
            try {
                if (int(piece)<0 || int(piece)>=state->num_pieces || offset<0
                        || offset%lt::default_block_size!=0) throw std::out_of_range("block offset");
                int const size=state->files->piece_size2(piece);
                if (offset>=size) throw std::out_of_range("block beyond file");
                int const length=std::min(lt::default_block_size,size-offset);
                std::array<char,lt::default_block_size> data;
                if (cb_.read(state->id,int(piece),offset,reinterpret_cast<uint8_t*>(data.data()),length)!=length)
                    err=make_io_error("hash2:short-read");
                else digest=lt::hasher256(lt::span<char const>(data.data(),length)).final();
            } catch (...) { err=make_io_error("hash2"); }
            lt::post(io_,[h,state,piece,digest,err] {(*h)(piece,digest,err);});
        },throttle)) lt::post(io_,[h,piece] {(*h)(piece,lt::sha256_hash{},make_io_error("hash2:queue-full"));});
    }

    // ----- async maintenance ----- (handlers posted to io_, see async_read)

    void async_move_storage(lt::storage_index_t,
                            std::string p,
                            lt::move_flags_t,
                            std::function<void(lt::status_t, std::string const&, lt::storage_error const&)> handler) override
    {
        lt::post(io_, [h = std::move(handler), p = std::move(p)]() mutable {
            h(tsl_status_ok, p, lt::storage_error{});
        });
    }

    void async_release_files(lt::storage_index_t, std::function<void()> handler) override {
        work_.fence([this, h = std::move(handler)]() mutable { lt::post(io_, std::move(h)); });
    }

    void async_delete_files(lt::storage_index_t s,
                            lt::remove_flags_t,
                            std::function<void(lt::storage_error const&)> handler) override
    {
        auto state = storage(s);
        work_.fence([this, state, h = std::move(handler)]() mutable {
            if (state && cb_.deleted) cb_.deleted(state->id);
            lt::post(io_, [state, h = std::move(h)]() mutable { h(lt::storage_error{}); });
        });
    }

    void async_check_files(lt::storage_index_t /*s*/,
                           lt::add_torrent_params const* /*resume*/,
                           lt::aux::vector<std::string, lt::file_index_t> /*links*/,
                           std::function<void(lt::status_t, lt::storage_error const&)> handler) override
    {
        // 4.1: nothing on disk yet — let libtorrent treat all pieces as missing.
        // 4.2 hooks `have()` callback to populate the bitmap before this step.
        lt::post(io_, [h = std::move(handler)]() mutable {
            h(tsl_status_ok, lt::storage_error{});
        });
    }

    void async_rename_file(lt::storage_index_t,
                           lt::file_index_t idx,
                           std::string name,
                           std::function<void(std::string const&, lt::file_index_t, lt::storage_error const&)> handler) override
    {
        lt::post(io_, [h = std::move(handler), idx, name = std::move(name)]() mutable {
            h(name, idx, lt::storage_error{});
        });
    }

    void async_stop_torrent(lt::storage_index_t, std::function<void()> handler) override {
        work_.fence([this, h = std::move(handler)]() mutable { lt::post(io_, std::move(h)); });
    }

    void async_set_file_priority(lt::storage_index_t,
                                 lt::aux::vector<lt::download_priority_t, lt::file_index_t> prio,
                                 std::function<void(lt::storage_error const&, lt::aux::vector<lt::download_priority_t, lt::file_index_t>)> handler) override
    {
        lt::post(io_, [h = std::move(handler), prio = std::move(prio)]() mutable {
            h(lt::storage_error{}, std::move(prio));
        });
    }

    void async_clear_piece(lt::storage_index_t s,
                           lt::piece_index_t idx,
                           std::function<void(lt::piece_index_t)> handler) override
    {
        auto state = storage(s);
        auto h = std::make_shared<decltype(handler)>(std::move(handler));
        bool throttle = false;
        auto clear = [this, state, idx, h] {
            if (state && cb_.clear_piece) cb_.clear_piece(state->id, int(idx));
            lt::post(io_, [state, idx, h] { (*h)(idx); });
        };
        // Keep clears in the piece's FIFO lane even at the ordinary job cap.
        // Once admission is closed, fence waits for every remaining worker.
        if (!work_.submit(storage_id_of(s), int(idx), 0, clear, throttle, {}, true))
            work_.fence(std::move(clear));
    }

    // ----- accounting / control -----

    void update_stats_counters(lt::counters&) const override {}
    std::vector<lt::open_file_state> get_status(lt::storage_index_t) const override { return {}; }
    void submit_jobs() override {}
    void settings_updated() override {}

    // ----- buffer_allocator_interface -----

    void free_disk_buffer(char* buf) override { std::free(buf); }

#if LIBTORRENT_VERSION_NUM >= 20100
    // New pure virtual in 2.1: batched frees from the peer connection loop.
    void free_multiple_buffers(lt::span<char*> bufs) override {
        for (char* b : bufs) std::free(b);
    }
#endif

private:
    std::shared_ptr<storage_state> storage(lt::storage_index_t s) {
        std::shared_lock<flow_shared_mutex> lock(map_mu_);
        auto it = storages_.find(storage_id_of(s));
        return it == storages_.end() ? nullptr : it->second;
    }

    lt::io_context&               io_;
    lt::settings_interface const& sets_;
    lt::counters&                 cnt_;
    tsl_storage_callbacks         cb_;

    flow_shared_mutex                              map_mu_;
    std::unordered_map<int64_t, std::shared_ptr<storage_state>>     storages_;

    flow_io_queue work_{record_io_latency};
};

// Factory used by session_params.disk_io_constructor. Captures the
// callback snapshot taken at session_new time via a function-local
// static — see tsl_install_disk_io_on().
tsl_storage_callbacks g_session_cb{};

std::unique_ptr<lt::disk_interface> tsl_make_disk_io(
    lt::io_context& io, lt::settings_interface const& s, lt::counters& cnt)
{
    return std::make_unique<tsl_disk_io>(io, s, cnt, g_session_cb);
}

} // namespace

void tsl_install_disk_io_on(lt::session_params& params) {
    if (!tsl_has_storage_callbacks()) return;
    g_session_cb = current_callbacks();
    params.disk_io_constructor = &tsl_make_disk_io;
}
