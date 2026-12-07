// Package lt is the Go-side facade over the libtorrent (arvidn) C-shim.
//
// All cross-FFI work funnels through this package; the rest of the server
// must NOT import "C" or touch lt_shim.h directly. The package exposes
// Go-idiomatic types (Session, Torrent, Status, Alert) and a small set of
// errors mirroring the LT_ERR_* codes from lt_shim.h.
//
// Threading:
//   - Session and Torrent methods are safe to call from any goroutine.
//   - WaitAlert / PopAlerts must be driven from at most one goroutine per
//     Session; the shim serialises them under an internal mutex, but the
//     intent is a dedicated alert-pump goroutine on the Go side.
//
// Memory:
//   - The shim never holds Go pointers across C calls; all data crosses as
//     byte buffers or JSON-encoded strings, which are copied into Go space
//     before being returned.
package lt

/*
#cgo CFLAGS: -I${SRCDIR}
#cgo CXXFLAGS: -std=c++17 -I${SRCDIR} -I${SRCDIR}/third_party
#cgo pkg-config: libtorrent-rasterbar
#cgo !android LDFLAGS: -lstdc++
// No -lstdc++ on android: NDK clang++ rewrites it to the SHARED libc++ even
// when -static-libstdc++ is passed, leaving the binary needing a
// libc++_shared.so that the TorrServe app never ships ("cannot locate symbol
// __ndk1..." at startup). There the C++ runtime comes from -static-libstdc++
// in build/android-*.sh (extld is clang++, which then picks libc++_static.a).

#include <stdlib.h>
#include "lt_shim.h"
#include "lt_disk_io.h"

int tsl_install_go_storage_callbacks(void);
int tsl_uninstall_go_storage_callbacks(void);
*/
import "C"

import (
	"encoding/json"
	"errors"
	"fmt"
	"server/flow"
	"sync"
	"sync/atomic"
	"time"
	"unsafe"
)

// ----- error codes -----

var (
	ErrInvalid        = errors.New("lt: invalid argument")
	ErrNotFound       = errors.New("lt: not found")
	ErrTimeout        = errors.New("lt: timeout")
	ErrIO             = errors.New("lt: i/o error")
	ErrParse          = errors.New("lt: parse error")
	ErrNotImplemented = errors.New("lt: not implemented")
	ErrInternal       = errors.New("lt: internal error")
)

func codeToErr(code C.int) error {
	switch code {
	case C.LT_OK:
		return nil
	case C.LT_ERR_INVALID:
		return wrap(ErrInvalid)
	case C.LT_ERR_NOT_FOUND:
		return wrap(ErrNotFound)
	case C.LT_ERR_TIMEOUT:
		return wrap(ErrTimeout)
	case C.LT_ERR_IO:
		return wrap(ErrIO)
	case C.LT_ERR_PARSE:
		return wrap(ErrParse)
	case C.LT_ERR_NOT_IMPL:
		return wrap(ErrNotImplemented)
	default:
		return wrap(ErrInternal)
	}
}

func wrap(base error) error {
	msg := C.GoString(C.lt_last_error())
	if msg == "" {
		return base
	}
	return fmt.Errorf("%w: %s", base, msg)
}

// baseForCode maps a numeric LT_ERR_* to its Go sentinel, defaulting to
// ErrInternal for unknown values.
func baseForCode(code C.int) error {
	switch code {
	case C.LT_OK:
		return nil
	case C.LT_ERR_INVALID:
		return ErrInvalid
	case C.LT_ERR_NOT_FOUND:
		return ErrNotFound
	case C.LT_ERR_TIMEOUT:
		return ErrTimeout
	case C.LT_ERR_IO:
		return ErrIO
	case C.LT_ERR_PARSE:
		return ErrParse
	case C.LT_ERR_NOT_IMPL:
		return ErrNotImplemented
	default:
		return ErrInternal
	}
}

// lastError reads the thread-local code+message left by the most recent
// failed shim call and wraps the corresponding Go sentinel.
func lastError() error {
	base := baseForCode(C.lt_last_error_code())
	if base == nil {
		base = ErrInternal
	}
	msg := C.GoString(C.lt_last_error())
	if msg == "" {
		return base
	}
	return fmt.Errorf("%w: %s", base, msg)
}

// ----- versions -----

// Version returns the libtorrent version string the shim was compiled against,
// e.g. "2.0.10.0".
func Version() string {
	return cStringBuf(func(buf *C.char, cap C.size_t) C.size_t {
		return C.lt_engine_version(buf, cap)
	}, 32)
}

// ShimVersion returns the TorrServer-LT shim's own version tag.
func ShimVersion() string {
	return cStringBuf(func(buf *C.char, cap C.size_t) C.size_t {
		return C.lt_shim_version(buf, cap)
	}, 32)
}

// ----- low-level buffer helpers -----

// cStringBuf invokes a "fill caller-provided buffer" shim function. It first
// tries `initialCap` and retries once with the exact size the shim reported
// if the value did not fit.
func cStringBuf(call func(*C.char, C.size_t) C.size_t, initialCap int) string {
	if initialCap < 16 {
		initialCap = 16
	}
	buf := make([]byte, initialCap)
	n := call((*C.char)(unsafe.Pointer(&buf[0])), C.size_t(initialCap))
	if int(n) > initialCap {
		buf = make([]byte, int(n)+1)
		n = call((*C.char)(unsafe.Pointer(&buf[0])), C.size_t(len(buf)))
	}
	if int(n) == 0 {
		return ""
	}
	return string(buf[:int(n)])
}

// cAlloc invokes a "shim allocates a buffer" function and returns the
// captured Go bytes (the C buffer is freed afterwards via lt_free).
func cAlloc(call func(*C.size_t) *C.char) ([]byte, error) {
	var n C.size_t
	p := call(&n)
	if p == nil {
		return nil, lastError()
	}
	defer C.lt_free(unsafe.Pointer(p))
	if n == 0 {
		return nil, nil
	}
	return C.GoBytes(unsafe.Pointer(p), C.int(n)), nil
}

// ----- Session -----

// Session wraps a libtorrent session.
type Session struct {
	id        C.lt_session // immutable identity; native lookup fences destruction
	closed    atomic.Bool
	closeDone chan struct{}
}

// SessionConfig is a thin alias over the JSON-encodable settings_pack dict.
// Use NewSession(SessionConfig{...}) to start a session with non-default
// settings. Refer to libtorrent's settings_pack documentation for the
// recognised keys.
type SessionConfig map[string]any

// NewSession constructs a libtorrent session with the given settings.
// Pass nil for defaults.
func NewSession(cfg SessionConfig) (*Session, error) {
	return NewSessionWithDHT(cfg, nil)
}

// NewSessionWithDHT restores only native DHT routing state before networking starts.
func NewSessionWithDHT(cfg SessionConfig, state []byte) (*Session, error) {
	var cs *C.char
	if cfg != nil {
		b, err := json.Marshal(cfg)
		if err != nil {
			return nil, fmt.Errorf("%w: marshal settings: %v", ErrParse, err)
		}
		cs = C.CString(string(b))
		defer C.free(unsafe.Pointer(cs))
	}
	if len(state) > 1<<20 {
		return nil, ErrInvalid
	}
	var ptr *C.char
	if len(state) > 0 {
		ptr = (*C.char)(unsafe.Pointer(&state[0]))
	}
	id := C.lt_session_new_with_dht(cs, ptr, C.size_t(len(state)))
	if id == 0 {
		return nil, lastError()
	}
	return &Session{id: id, closeDone: make(chan struct{})}, nil
}

// NormalizeDHTState validates bounded native state and strips every non-DHT field.
func NormalizeDHTState(state []byte) ([]byte, error) {
	if len(state) == 0 || len(state) > 1<<20 {
		return nil, ErrInvalid
	}
	return cAlloc(func(n *C.size_t) *C.char {
		return C.lt_dht_state_normalize((*C.char)(unsafe.Pointer(&state[0])), C.size_t(len(state)), n)
	})
}

func DHTStateNodes(state []byte) (int, error) {
	if len(state) == 0 || len(state) > 1<<20 {
		return 0, ErrInvalid
	}
	n := int(C.lt_dht_state_nodes((*C.char)(unsafe.Pointer(&state[0])), C.size_t(len(state))))
	if n < 0 {
		return 0, codeToErr(C.int(n))
	}
	return n, nil
}

func (s *Session) DHTState() ([]byte, error) {
	if s == nil || s.id == 0 || s.closed.Load() {
		return nil, ErrInvalid
	}
	return cAlloc(func(n *C.size_t) *C.char { return C.lt_session_dht_state(s.id, n) })
}

// Close destroys the session and drops all torrents (without persisting).
// After Close the Session is unusable.
func (s *Session) Close() error {
	if s == nil || s.id == 0 {
		return nil
	}
	if !s.closed.CompareAndSwap(false, true) {
		<-s.closeDone // concurrent callers also join native disk/session teardown
		return nil
	}
	defer close(s.closeDone)
	rc := C.lt_session_destroy(s.id)
	return codeToErr(rc)
}

// ApplySettings updates a running session.
func (s *Session) ApplySettings(cfg SessionConfig) error {
	if s == nil || s.id == 0 || s.closed.Load() {
		return ErrInvalid
	}
	b, err := json.Marshal(cfg)
	if err != nil {
		return fmt.Errorf("%w: marshal settings: %v", ErrParse, err)
	}
	cs := C.CString(string(b))
	defer C.free(unsafe.Pointer(cs))
	return codeToErr(C.lt_session_apply_settings(s.id, cs))
}

// SettingInt reads back an int settings_pack value from the live session by
// name (e.g. "dht_max_peers"). Useful to confirm a setting was actually applied.
func (s *Session) SettingInt(name string) (int64, error) {
	if s == nil || s.id == 0 || s.closed.Load() {
		return 0, ErrInvalid
	}
	cName := C.CString(name)
	defer C.free(unsafe.Pointer(cName))
	var out C.int64_t
	if err := codeToErr(C.lt_session_get_setting_int(s.id, cName, &out)); err != nil {
		return 0, err
	}
	return int64(out), nil
}

// SetIPFilter installs an IP filter from a P2P-format text block.
// Pass "" to clear the filter.
func (s *Session) SetIPFilter(p2pText string) error {
	if s == nil || s.id == 0 || s.closed.Load() {
		return ErrInvalid
	}
	cs := C.CString(p2pText)
	defer C.free(unsafe.Pointer(cs))
	return codeToErr(C.lt_session_set_ip_filter(s.id, cs))
}

// SetAlertMask installs the libtorrent alert_mask. Pass 0 for defaults.
func (s *Session) SetAlertMask(mask uint32) error {
	if s == nil || s.id == 0 || s.closed.Load() {
		return ErrInvalid
	}
	return codeToErr(C.lt_session_set_alert_mask(s.id, C.uint32_t(mask)))
}

// ----- AddTorrent -----

// AddTorrentParams describes what to load.
type AddTorrentParams struct {
	// Link may be a magnet URI, a 40-hex info hash, or empty when InfoBytes
	// carries the .torrent payload.
	Link string
	// InfoBytes is the raw .torrent file. Mutually exclusive with magnet/hash
	// links (if both are set, InfoBytes takes precedence).
	InfoBytes []byte
	// Trackers is a list of announce URLs appended on top of whatever the
	// link or metadata already carries.
	Trackers     []string
	TrackerTiers [][]string
	// SavePath is the directory libtorrent's default storage would use
	// (ignored once the custom storage is wired in Etap 4).
	SavePath string
	// Paused starts the torrent paused.
	Paused bool
	// HavePieces is a packed bitmap (LSB-first) indicating pieces that
	// are already present locally. PieceCount must be set to the number
	// of valid bits (typically the torrent's piece count). When non-empty,
	// libtorrent skips the post-add hash verification and treats the
	// listed pieces as known-complete. The caller must verify exact lengths and
	// metadata hashes first; file sizes alone never establish completeness.
	HavePieces []byte
	PieceCount int
}

// AddTorrent adds a torrent to the session and returns a handle.
func (s *Session) AddTorrent(p AddTorrentParams) (*Torrent, error) {
	if s == nil || s.id == 0 || s.closed.Load() {
		return nil, ErrInvalid
	}
	var (
		cLink     *C.char
		cTrackers *C.char
		cSave     *C.char
		cInfo     *C.uint8_t
		cInfoLen  C.size_t
	)
	if p.Link != "" {
		cLink = C.CString(p.Link)
		defer C.free(unsafe.Pointer(cLink))
	}
	if p.TrackerTiers != nil || len(p.Trackers) > 0 {
		tiers := p.TrackerTiers
		if tiers == nil {
			tiers = [][]string{p.Trackers}
		}
		raw, err := json.Marshal(tiers)
		if err != nil {
			return nil, err
		}
		cTrackers = C.CString(string(raw))
		defer C.free(unsafe.Pointer(cTrackers))
	}
	if p.SavePath != "" {
		cSave = C.CString(p.SavePath)
		defer C.free(unsafe.Pointer(cSave))
	}
	if len(p.InfoBytes) > 0 {
		cInfo = (*C.uint8_t)(unsafe.Pointer(&p.InfoBytes[0]))
		cInfoLen = C.size_t(len(p.InfoBytes))
	}
	paused := C.int(0)
	if p.Paused {
		paused = 1
	}
	var (
		cHaveBuf  *C.uint8_t
		cHaveBits C.int
	)
	if len(p.HavePieces) > 0 && p.PieceCount > 0 {
		cHaveBuf = (*C.uint8_t)(unsafe.Pointer(&p.HavePieces[0]))
		cHaveBits = C.int(p.PieceCount)
	}
	id := C.lt_session_add_torrent(s.id, cLink, cInfo, cInfoLen, cTrackers, cSave, paused, cHaveBuf, cHaveBits)
	if id == 0 {
		return nil, lastError()
	}
	return &Torrent{sess: s, id: id}, nil
}

// ----- Torrent -----

// Torrent is a handle to a single torrent inside a Session.
type Torrent struct {
	sess    *Session
	id      C.lt_torrent // immutable so captured readers remain safe during Remove
	removed atomic.Bool
}

// ID returns the opaque shim handle.
func (t *Torrent) ID() int64 {
	if t == nil || t.removed.Load() {
		return 0
	}
	return int64(t.id)
}

// Remove deletes the torrent from the session. If deleteFiles is true,
// libtorrent also unlinks the on-disk data (currently unused — see Etap 4).
func (t *Torrent) Remove(deleteFiles bool) error {
	if t == nil || t.id == 0 || t.sess == nil || !t.removed.CompareAndSwap(false, true) {
		return ErrInvalid
	}
	df := C.int(0)
	if deleteFiles {
		df = 1
	}
	rc := C.lt_torrent_remove(t.sess.id, t.id, df)
	if rc != C.LT_OK {
		t.removed.Store(false)
	}
	return codeToErr(rc)
}

func (t *Torrent) Pause() error        { return codeToErr(C.lt_torrent_pause(t.id)) }
func (t *Torrent) Resume() error       { return codeToErr(C.lt_torrent_resume(t.id)) }
func (t *Torrent) ForceRecheck() error { return codeToErr(C.lt_torrent_force_recheck(t.id)) }

func (t *Torrent) ReplaceTrackers(tiers [][]string) error {
	raw, err := json.Marshal(tiers)
	if err != nil {
		return err
	}
	if tiers == nil {
		raw = []byte("[]")
	}
	cs := C.CString(string(raw))
	defer C.free(unsafe.Pointer(cs))
	return codeToErr(C.lt_torrent_replace_trackers(t.id, cs))
}

// ForceReannounce re-announces to all trackers immediately (ignoring the min
// interval). ForceDhtAnnounce does the same for the DHT. Used at playback start
// to find peers fast for a lazily-added torrent.
func (t *Torrent) ForceReannounce() error  { return codeToErr(C.lt_torrent_force_reannounce(t.id)) }
func (t *Torrent) ForceDhtAnnounce() error { return codeToErr(C.lt_torrent_force_dht_announce(t.id)) }

// SetMaxConnections caps how many peer connections this torrent may use.
// n <= 0 means unlimited. The BTsets "connections limit" is per-torrent
// (anacrolix legacy), unlike settings_pack's session-wide connections_limit.
func (t *Torrent) SetMaxConnections(n int) error {
	return codeToErr(C.lt_torrent_set_max_connections(t.id, C.int(n)))
}

// HaveMetadata reports whether libtorrent has the .torrent's info dict yet.
func (t *Torrent) HaveMetadata() (bool, error) {
	rc := C.lt_torrent_have_metadata(t.id)
	if rc < 0 {
		return false, codeToErr(rc)
	}
	return rc != 0, nil
}

// SetMetadata verifies metainfo against all known magnet identities and keeps
// the existing native handle, peers, tracker tiers and streaming ownership.
// It returns false when metadata was already available before installation.
func (t *Torrent) SetMetadata(data []byte) (bool, error) {
	if t == nil || len(data) == 0 || len(data) > 64<<20 {
		return false, ErrInvalid
	}
	rc := C.lt_torrent_set_metadata(t.id, (*C.uint8_t)(unsafe.Pointer(&data[0])), C.size_t(len(data)))
	if rc < 0 {
		return false, codeToErr(rc)
	}
	return rc == 1, nil
}

// Metadata returns the raw info-dict bytes once metadata has been received.
func (t *Torrent) Metadata() ([]byte, error) {
	return cAlloc(func(n *C.size_t) *C.char {
		return C.lt_torrent_metadata_alloc(t.id, n)
	})
}

// File describes a single entry inside the torrent.
type File struct {
	Index  int
	Path   string
	Size   int64
	Offset int64
}

// Files returns the full file list once metadata is available.
func (t *Torrent) Files() ([]File, error) {
	n := int(C.lt_torrent_num_files(t.id))
	if n <= 0 {
		return nil, nil
	}
	out := make([]File, 0, n)
	for i := 0; i < n; i++ {
		idx := C.int(i)
		pad := C.lt_torrent_file_is_pad(t.id, idx)
		if pad < 0 {
			return nil, lastError()
		}
		if pad == 1 {
			continue
		} // preserve native indices; virtual alignment files cannot be played
		path := cStringBuf(func(buf *C.char, cap C.size_t) C.size_t {
			return C.lt_torrent_file_path(t.id, idx, buf, cap)
		}, 256)
		size := int64(C.lt_torrent_file_size(t.id, idx))
		off := int64(C.lt_torrent_file_offset(t.id, idx))
		if size < 0 || off < 0 {
			return out, lastError()
		}
		out = append(out, File{Index: i, Path: path, Size: size, Offset: off})
	}
	return out, nil
}

// NumPieces returns the total piece count (0 before metadata).
func (t *Torrent) NumPieces() int { return int(C.lt_torrent_num_pieces(t.id)) }

// HasPiece reports whether libtorrent's picker considers the piece downloaded
// and verified. Used to detect a have-bitfield vs cache desync.
func (t *Torrent) HasPiece(piece int) bool {
	return C.lt_torrent_have_piece(t.id, C.int(piece)) == 1
}

// CacheReconciliationSupported reports the static build's native cache API.
// Shared distro builds may omit the required internal symbols.
func CacheReconciliationSupported() bool { return C.lt_cache_reconciliation_supported() == 1 }

// PieceLength returns the piece length in bytes (0 before metadata).
func (t *Torrent) PieceLength() int64 { return int64(C.lt_torrent_piece_length(t.id)) }

// TotalSize returns the sum of file sizes (0 before metadata).
func (t *Torrent) TotalSize() int64 { return int64(C.lt_torrent_total_size(t.id)) }

// DisplayName returns the torrent name (set on the torrent or magnet's dn=).
func (t *Torrent) DisplayName() string {
	return cStringBuf(func(buf *C.char, cap C.size_t) C.size_t {
		return C.lt_torrent_display_name(t.id, buf, cap)
	}, 128)
}

// InfoHash returns the v1 SHA-1 info hash as a 40-char lowercase hex string.
func (t *Torrent) InfoHash() string {
	return cStringBuf(func(buf *C.char, cap C.size_t) C.size_t {
		return C.lt_torrent_info_hash_hex(t.id, buf, cap)
	}, 65)
}

// TryReusePiece submits authenticated actual file bytes for independent native
// hashing. Acceptance is asynchronous; callers must wait for piece_finished.
func (t *Torrent) TryReusePiece(piece int, data []byte) (bool, error) {
	if t == nil || piece < 0 || len(data) == 0 || len(data) > 8<<20 {
		return false, ErrInvalid
	}
	rc := C.lt_torrent_reuse_piece(t.id, C.int(piece), (*C.uint8_t)(unsafe.Pointer(&data[0])), C.size_t(len(data)))
	if rc < 0 {
		return false, codeToErr(rc)
	}
	return rc == 1, nil
}

// SetPiecePriority sets the per-piece download priority (0..7).
func (t *Torrent) SetPiecePriority(piece, prio int) error {
	return codeToErr(C.lt_torrent_set_piece_priority(t.id, C.int(piece), C.int(prio)))
}

// SetAllPiecesPriority sets every piece to prio in one call. Used to switch a
// torrent to lazy/streaming mode (prio 0 = download nothing until a Reader or
// Preload bumps the pieces it actually needs).
func (t *Torrent) SetAllPiecesPriority(prio int) error {
	return codeToErr(C.lt_torrent_set_all_pieces_priority(t.id, C.int(prio)))
}

// PrioritizePieces sets the WHOLE piece-priority vector in one call: prios[i] is
// piece i's priority (0..7, clamped), and len(prios) must equal NumPieces. The
// streaming cache drives priorities with this — rebuilding the entire vector each
// tick (window graded, pins/preload raised, everything else 0) — so no piece is
// ever left at a stale priority>0 that would keep downloading past the window. A
// no-op for an empty slice.
func (t *Torrent) PrioritizePieces(prios []int) error {
	if len(prios) == 0 {
		return nil
	}
	cprios := make([]C.int, len(prios))
	for i, p := range prios {
		cprios[i] = C.int(p)
	}
	return codeToErr(C.lt_torrent_prioritize_pieces(t.id, &cprios[0], C.int(len(cprios))))
}

// WeDontHave tells libtorrent's piece_picker to forget that it has the given
// piece, so the picker will re-request it from peers — needed when the streaming
// cache has evicted a piece libtorrent still records as "have" (the picker skips
// pieces it believes it owns, so without this a reader could block on it
// forever). prio is the download priority to leave the piece at after clearing
// the have bit, applied atomically with the un-have on the network thread; pass
// a top priority (7) to re-download it now, 0 to leave it lazy.
func (t *Torrent) WeDontHave(piece, prio int) error {
	return codeToErr(C.lt_torrent_we_dont_have(t.id, C.int(piece), C.int(prio)))
}

// WeDontHaveBatch clears libtorrent's have bits and restores download
// priorities for all pieces in a single network-thread pass, rebuilding file
// progress and refreshing peer interest once per batch.
func (t *Torrent) WeDontHaveBatch(pieces, prios []int) error {
	if len(pieces) != len(prios) {
		return ErrInvalid
	}
	if len(pieces) == 0 {
		return nil
	}
	cpieces := make([]C.int32_t, len(pieces))
	cprios := make([]C.uint8_t, len(prios))
	for i, piece := range pieces {
		if prios[i] < 0 || prios[i] > 7 {
			return ErrInvalid
		}
		cpieces[i] = C.int32_t(piece)
		cprios[i] = C.uint8_t(prios[i])
	}
	return codeToErr(C.lt_torrent_we_dont_have_batch(t.id, &cpieces[0], &cprios[0], C.int(len(cpieces))))
}

// PrunePartial schedules pruning after native write/hash work has settled.
func (t *Torrent) PrunePartial(piece int) error {
	return codeToErr(C.lt_torrent_prune_partial(t.id, C.int(piece)))
}

// EvictPiece removes complete cache data only after native write/hash ownership
// settles. Never call while holding a cache lock or from a storage callback.
func (t *Torrent) EvictPiece(piece int) bool {
	return C.lt_torrent_evict_complete(t.id, C.int(piece)) == 1
}

// SetPieceDeadline sets a soft deadline (in ms) for a piece, optionally
// asking for an alert when the piece is ready.
func (t *Torrent) SetPieceDeadline(piece, deadlineMs int, alertWhenReady bool) error {
	a := C.int(0)
	if alertWhenReady {
		a = 1
	}
	return codeToErr(C.lt_torrent_set_piece_deadline(t.id, C.int(piece), C.int(deadlineMs), a))
}

// SetPieceDeadlines applies soft deadlines for multiple pieces in order inside
// a single network-thread post.
func (t *Torrent) SetPieceDeadlines(pieces, deadlinesMs []int, alertWhenReady bool) error {
	if len(pieces) != len(deadlinesMs) {
		return ErrInvalid
	}
	if len(pieces) == 0 {
		return nil
	}
	a := C.int(0)
	if alertWhenReady {
		a = 1
	}
	cpieces := make([]C.int32_t, len(pieces))
	cdeadlines := make([]C.int32_t, len(deadlinesMs))
	for i, piece := range pieces {
		cpieces[i] = C.int32_t(piece)
		cdeadlines[i] = C.int32_t(deadlinesMs[i])
	}
	return codeToErr(C.lt_torrent_set_piece_deadlines_batch(t.id, &cpieces[0], &cdeadlines[0], C.int(len(cpieces)), a))
}

// ResetPieceDeadline removes a single piece from the time-critical (deadline)
// list. Dropping a piece's priority to 0 does NOT clear its deadline — a
// deadlined piece stays time-critical and is re-requested with top urgency
// regardless of priority — so the streaming reader calls this when a piece
// scrolls out of its window, otherwise libtorrent keeps pulling the abandoned
// region after a seek (download-then-evict-then-redownload churn).
func (t *Torrent) ResetPieceDeadline(piece int) error {
	return codeToErr(C.lt_torrent_reset_piece_deadline(t.id, C.int(piece)))
}

// ResetPieceDeadlines removes multiple pieces from the time-critical list in a
// single network-thread post.
func (t *Torrent) ResetPieceDeadlines(pieces []int) error {
	if len(pieces) == 0 {
		return nil
	}
	cpieces := make([]C.int32_t, len(pieces))
	for i, piece := range pieces {
		cpieces[i] = C.int32_t(piece)
	}
	return codeToErr(C.lt_torrent_reset_piece_deadlines_batch(t.id, &cpieces[0], C.int(len(cpieces))))
}

// ClearPieceDeadlines drops all streaming deadlines on this torrent.
func (t *Torrent) ClearPieceDeadlines() error {
	return codeToErr(C.lt_torrent_clear_piece_deadlines(t.id))
}

// SetSequentialDownload makes the piece picker prefer the lowest-indexed wanted
// piece. Only the reader's streaming window carries priority>0 (the torrent is
// lazy at priority 0), so this orders the far readahead in playback order while
// per-piece deadlines still drive the near window first.
func (t *Torrent) SetSequentialDownload(enable bool) error {
	e := C.int(0)
	if enable {
		e = 1
	}
	return codeToErr(C.lt_torrent_set_sequential_download(t.id, e))
}

// SetFilePriority sets the priority for a file (0..7).
func (t *Torrent) SetFilePriority(file, prio int) error {
	return codeToErr(C.lt_torrent_set_file_priority(t.id, C.int(file), C.int(prio)))
}

// Status is a snapshot of a torrent's runtime state, as exposed by the
// shim's JSON encoding.
type Status struct {
	Name                 string  `json:"name"`
	InfoHash             string  `json:"info_hash"`
	InfoHashV1           string  `json:"info_hash_v1,omitempty"`
	InfoHashV2           string  `json:"info_hash_v2,omitempty"`
	State                string  `json:"state"`
	IsFinished           bool    `json:"is_finished"`
	Progress             float64 `json:"progress"`
	TotalDone            int64   `json:"total_done"`
	TotalWanted          int64   `json:"total_wanted"`
	DownloadRate         int     `json:"download_rate"`
	UploadRate           int     `json:"upload_rate"`
	NumPeers             int     `json:"num_peers"`
	NumSeeds             int     `json:"num_seeds"`
	ListPeers            int     `json:"list_peers"`
	ListSeeds            int     `json:"list_seeds"`
	ConnectCandidates    int     `json:"connect_candidates"`
	TotalPayloadDownload int64   `json:"total_payload_download"`
	TotalPayloadUpload   int64   `json:"total_payload_upload"`
	TotalDownload        int64   `json:"total_download"`
	TotalUpload          int64   `json:"total_upload"`
	NumPieces            int     `json:"num_pieces"`
	PieceLength          int64   `json:"piece_length"`
	TotalSize            int64   `json:"total_size"`
	HasMetadata          bool    `json:"has_metadata"`
	Private              bool    `json:"private"`
}

// Status returns the current torrent_status, decoded from the shim's JSON.
func (t *Torrent) Status() (*Status, error) {
	raw := cStringBuf(func(buf *C.char, cap C.size_t) C.size_t {
		return C.lt_torrent_status_json(t.id, buf, cap)
	}, 1024)
	if raw == "" {
		return nil, lastError()
	}
	var st Status
	if err := json.Unmarshal([]byte(raw), &st); err != nil {
		return nil, fmt.Errorf("%w: status decode: %v", ErrInternal, err)
	}
	return &st, nil
}

// ----- alerts -----

// Alert is one entry produced by the shim's alert pump.
type Alert struct {
	Port             int    `json:"port,omitempty"`
	Transport        string `json:"transport,omitempty"`
	IPv6             bool   `json:"ipv6,omitempty"`
	Type             string `json:"type"`
	Category         uint32 `json:"category"`
	ErrorCode        int    `json:"error_code,omitempty"`
	ErrorCategory    string `json:"error_category,omitempty"`
	AddressFamily    string `json:"address_family,omitempty"`
	FailureCount     int    `json:"failure_count,omitempty"`
	Operation        int    `json:"operation,omitempty"`
	DisconnectReason string `json:"disconnect_reason,omitempty"`
	Message          string `json:"message"`
	Torrent          int64  `json:"torrent,omitempty"`
	TorrentHash      string `json:"torrent_hash,omitempty"`
	Piece                int    `json:"piece,omitempty"`
	Block                int    `json:"block,omitempty"`
	PieceFinishedDropped bool   `json:"piece_finished_dropped,omitempty"`
	URL              string `json:"url,omitempty"`
	Peers            int    `json:"peers,omitempty"`
	Error            string `json:"error,omitempty"`
	// Counters is only set on session_stats alerts: metric name → value,
	// as serialized by the shim from lt::session_stats_metrics().
	Counters map[string]int64 `json:"counters,omitempty"`
	Raw      json.RawMessage  `json:"-"`
}

// WaitAlert blocks until at least one alert is available, or timeout elapses.
// Returns true if at least one alert is ready.
func (s *Session) WaitAlert(timeout time.Duration) (bool, error) {
	ms := C.int(timeout / time.Millisecond)
	if ms < 0 {
		ms = -1
	}
	rc := C.lt_session_wait_alert(s.id, ms)
	if rc < 0 {
		return false, codeToErr(rc)
	}
	return rc > 0, nil
}

// PopAlerts drains the alert queue.
func (s *Session) PopAlerts() ([]Alert, error) {
	raw, err := cAlloc(func(n *C.size_t) *C.char {
		return C.lt_session_pop_alerts_json_alloc(s.id, n)
	})
	if err != nil {
		return nil, err
	}
	if len(raw) == 0 || string(raw) == "[]" {
		return nil, nil
	}
	var arr []Alert
	if err := json.Unmarshal(raw, &arr); err != nil {
		return nil, fmt.Errorf("%w: alert decode: %v", ErrInternal, err)
	}
	// Re-attach raw payload per alert for callers that need fields outside
	// the typed struct.
	var rawArr []json.RawMessage
	if jsonErr := json.Unmarshal(raw, &rawArr); jsonErr == nil && len(rawArr) == len(arr) {
		for i := range arr {
			arr[i].Raw = rawArr[i]
		}
	}
	return arr, nil
}

// RequestSessionStats fires off a session_stats request — the actual values
// arrive asynchronously through the alert pump.
func (s *Session) RequestSessionStats() error {
	_, err := cAlloc(func(n *C.size_t) *C.char {
		return C.lt_session_stats_json_alloc(s.id, n)
	})
	return err
}

// ----- parsers -----

// ParsedTorrent is the decoded form of a magnet URI or .torrent file as
// emitted by the shim's parsers.
type ParsedTorrent struct {
	V2Files      []flow.V2File `json:"v2_files,omitempty"`
	WebSeeds     []string      `json:"web_seeds"`
	PieceHashes  string        `json:"piece_hashes,omitempty"`
	InfoHash     string        `json:"info_hash"`
	InfoHashV1   string        `json:"info_hash_v1,omitempty"`
	InfoHashV2   string        `json:"info_hash_v2,omitempty"`
	DisplayName  string        `json:"display_name"`
	Trackers     []string      `json:"trackers"`
	TrackerTiers [][]string    `json:"tracker_tiers"`
	Private      bool          `json:"private"`
	HasMetadata  bool          `json:"has_metadata"`
	MetadataSize int           `json:"metadata_size"`
	NumPieces    int           `json:"num_pieces,omitempty"`
	PieceLength  int64         `json:"piece_length,omitempty"`
	TotalSize    int64         `json:"total_size,omitempty"`
}

func (p *ParsedTorrent) CompletePieceLayers() bool {
	if p == nil {
		return false
	}
	if p.InfoHashV2 == "" {
		return true
	}
	if p.PieceLength <= 0 || len(p.V2Files) == 0 {
		return false
	}
	for _, file := range p.V2Files {
		if file.Size > p.PieceLength && int64(len(file.PieceLayer)) != ((file.Size-1)/p.PieceLength+1)*64 {
			return false
		}
	}
	return true
}

func (t *Torrent) SetURLSeed(url string, remove, allowLocal bool) error {
	// A source update may race cleanup after activating a database-only torrent.
	// Treat the detached snapshot as unavailable rather than dereferencing it.
	if t == nil {
		return ErrInvalid
	}
	value := C.CString(url)
	defer C.free(unsafe.Pointer(value))
	var removed, local C.int
	if remove {
		removed = 1
	}
	if allowLocal {
		local = 1
	}
	return codeToErr(C.lt_torrent_url_seed(t.id, value, removed, local))
}

// SparseSnapshot contains aggregates only. Availability covers at most 256
// requested pieces across eight windows and at most 512 connected peers.
type SparseWindow struct {
	FirstPiece        int   `json:"first_piece"`
	Availability      []int `json:"availability"`
	UnchokedSuppliers int   `json:"unchoked_suppliers"`
}

type SparseSnapshot struct {
	Stream                 *flow.StreamEvidence `json:"stream,omitempty"`
	Urgent                 []UrgentPiece        `json:"urgent"`
	UrgentTruncated        bool                 `json:"urgent_truncated"`
	RequestAgeTruncated    bool                 `json:"request_age_truncated"`
	RequestTimeouts        uint64               `json:"request_timeouts"`
	RequestsDropped        uint64               `json:"requests_dropped"`
	Private                bool                 `json:"private"`
	Known                  bool                 `json:"known"`
	SampledAtMs            int64                `json:"sampled_at_ms"`
	SampledPeers           int                  `json:"sampled_peers"`
	Truncated              bool                 `json:"truncated"`
	UsefulPeers            int                  `json:"useful_peers"`
	UsefulDownloadingPeers int                  `json:"useful_downloading_peers"`
	ChokedPeers            int                  `json:"choked_peers"`
	SnubbedPeers           int                  `json:"snubbed_peers"`
	PendingConnections     int                  `json:"pending_connections"`
	TrackerPeers           int                  `json:"tracker_peers"`
	DHTPeers               int                  `json:"dht_peers"`
	PEXPeers               int                  `json:"pex_peers"`
	IncomingPeers          int                  `json:"incoming_peers"`
	OutstandingBytes       int64                `json:"outstanding_bytes"`
	QueuedBlocks           int64                `json:"queued_blocks"`
	MaxQueueMs             int64                `json:"max_queue_ms"`
	FailedBytes            int64                `json:"failed_bytes"`
	RedundantBytes         int64                `json:"redundant_bytes"`
	Windows                []SparseWindow       `json:"windows"`
}

// UrgentPiece is a copied native frontier. Finished blocks may still await hash
// verification; receiving blocks are a subset of requested blocks, not additive.
// Request age uses the native send-buffer handoff; -1 means unavailable.
type UrgentPiece struct {
	OldestRequestAgeMs int64 `json:"oldest_request_age_ms"`
	Piece              int   `json:"piece"`
	Priority           int   `json:"priority"`
	Blocks             int   `json:"blocks"`
	Unrequested        int   `json:"unrequested"`
	Requested          int   `json:"requested"`
	Writing            int   `json:"writing"`
	Finished           int   `json:"finished"`
	DuplicateRequests  int   `json:"duplicate_requests"`
	Verified           bool  `json:"verified"`
	ReceivingBlocks    int   `json:"receiving_blocks"`
	ReceivingBytes     int   `json:"receiving_bytes"`
}

// SampleSparse schedules asynchronous work; it never waits for the native
// network thread. Only the torrent watcher calls it, never an HTTP handler.
func (t *Torrent) SampleSparse(ranges [][2]int) (SparseSnapshot, error) {
	encoded, err := json.Marshal(ranges)
	if err != nil {
		return SparseSnapshot{}, err
	}
	if ranges == nil {
		encoded = []byte("[]")
	}
	cs := C.CString(string(encoded))
	defer C.free(unsafe.Pointer(cs))
	raw, err := cAlloc(func(n *C.size_t) *C.char {
		return C.lt_torrent_sparse_json_alloc(t.id, cs, n)
	})
	if err != nil {
		return SparseSnapshot{}, err
	}
	var snapshot SparseSnapshot
	err = json.Unmarshal(raw, &snapshot)
	return snapshot, err
}

// ParseMagnet parses a magnet URI and returns its info hash, display name and
// trackers (no metadata fetching is performed).
func ParseMagnet(uri string) (*ParsedTorrent, error) {
	cs := C.CString(uri)
	defer C.free(unsafe.Pointer(cs))
	raw, err := cAlloc(func(n *C.size_t) *C.char {
		return C.lt_parse_magnet_alloc(cs, n)
	})
	if err != nil {
		return nil, err
	}
	return decodeParsed(raw)
}

// ParseTorrentBytes parses an in-memory .torrent payload.
func ParseTorrentBytes(buf []byte) (*ParsedTorrent, error) {
	if len(buf) == 0 {
		return nil, ErrInvalid
	}
	raw, err := cAlloc(func(n *C.size_t) *C.char {
		return C.lt_parse_torrent_bytes_alloc(
			(*C.uint8_t)(unsafe.Pointer(&buf[0])), C.size_t(len(buf)), n)
	})
	if err != nil {
		return nil, err
	}
	return decodeParsed(raw)
}

// ParseTorrentFile parses a .torrent file from disk.
func ParseTorrentFile(path string) (*ParsedTorrent, error) {
	cs := C.CString(path)
	defer C.free(unsafe.Pointer(cs))
	raw, err := cAlloc(func(n *C.size_t) *C.char {
		return C.lt_parse_torrent_file_alloc(cs, n)
	})
	if err != nil {
		return nil, err
	}
	return decodeParsed(raw)
}

func decodeParsed(raw []byte) (*ParsedTorrent, error) {
	if len(raw) == 0 {
		return nil, lastError()
	}
	var pt ParsedTorrent
	if err := json.Unmarshal(raw, &pt); err != nil {
		return nil, fmt.Errorf("%w: parsed decode: %v", ErrInternal, err)
	}
	return &pt, nil
}

// ----- storage callbacks (custom disk_io) -----

// StorageCallbacks holds Go-side handlers that, once registered, libtorrent
// calls from its disk thread pool. Etap 4.1 ships an in-memory backing
// store implementation; Etap 4.2 adds on-disk pieces and resume.
//
// All handlers must be safe to call from any goroutine and may execute on
// libtorrent's disk-io threads. Returning an error from Read/Write surfaces
// as a storage_error on the libtorrent side.
type StorageCallbacks struct {
	// Open is fired when libtorrent creates a new storage for a torrent.
	Open     func(storage int64, infoHash [20]byte, numPieces int, pieceLength int64)
	OpenFull func(storage int64, infoHash flow.InfoHash, numPieces int, pieceLength int64)
	Ready    func(storage int64)
	// Close is fired when libtorrent destroys a storage.
	Close func(storage int64)
	// Deleted is fired when libtorrent requests deletion of the on-disk
	// files for a storage (e.g. RemTorrent with delete=true).
	Deleted func(storage int64)
	// Read populates dst with `len(dst)` bytes from the (piece, offset)
	// range; returns the bytes actually copied (must equal len(dst) on
	// success).
	Read func(storage int64, piece int, offset int64, dst []byte) (int, error)
	// Write persists src bytes into the (piece, offset) range; returns
	// the bytes actually persisted.
	Write func(storage int64, piece int, offset int64, src []byte) (int, error)
	// Have reports whether the piece is locally complete (used in Etap 4.2
	// resume scan).
	Have func(storage int64, piece int) bool
	// Prune removes an old, unprotected partial on the native network thread.
	// It must not call back into libtorrent.
	Prune func(storage int64, piece int) bool
	// Evict removes an unprotected complete LRU entry on the network thread.
	// Size records the exact torrent length at storage creation.
	Evict      func(storage int64, piece int) bool
	Size       func(storage int64, totalSize int64)
	ClearPiece func(storage int64, piece int)
	Geometry   func(storage int64, sizes []PieceSize)
}

type PieceSize struct {
	Piece int
	Size  int64
}

var (
	storageMu sync.RWMutex
	storage   StorageCallbacks
)

func storageSnapshot() StorageCallbacks {
	storageMu.RLock()
	defer storageMu.RUnlock()
	return storage
}

// RegisterStorageCallbacks installs the Go-side handlers for the custom
// piece storage. Pass a zero StorageCallbacks{} to uninstall — the next
// NewSession will then fall back to libtorrent's default disk_io.
//
// IMPORTANT: storage_callback installation is process-global; the next
// call to NewSession picks up the current setting. Already-running
// sessions keep whichever disk_io they were started with.
func RegisterStorageCallbacks(cb StorageCallbacks) error {
	empty := cb.Open == nil && cb.OpenFull == nil && cb.Close == nil && cb.Deleted == nil &&
		cb.Read == nil && cb.Write == nil && cb.Have == nil && cb.Prune == nil && cb.Evict == nil && cb.Size == nil && cb.Ready == nil && cb.Geometry == nil && cb.ClearPiece == nil
	storageMu.Lock()
	storage = cb
	storageMu.Unlock()
	if empty {
		return codeToErr(C.tsl_uninstall_go_storage_callbacks())
	}
	return codeToErr(C.tsl_install_go_storage_callbacks())
}

// ----- //export trampolines invoked by lt_disk_io_trampolines.c -----
//
// Signatures match the `extern` decls in the trampoline file (`long long`
// is int64_t on every supported Linux platform; cgo emits the matching C
// type when we use C.longlong / C.int / C.uchar). Each one looks up the
// current Go-side StorageCallbacks under a read lock; if the relevant
// handler is nil the call is treated as "absent" (error / false).

//export tsl_storage_open_go
func tsl_storage_open_go(storage C.longlong, infoHash *C.uchar, numPieces C.int, pieceLength C.longlong) {
	cb := storageSnapshot()
	if cb.Open == nil {
		return
	}
	var h [20]byte
	src := unsafe.Slice((*byte)(unsafe.Pointer(infoHash)), 20)
	copy(h[:], src)
	cb.Open(int64(storage), h, int(numPieces), int64(pieceLength))
}

//export tsl_storage_open_full_go
func tsl_storage_open_full_go(storage C.longlong, identity *C.uchar, numPieces C.int, pieceLength C.longlong) {
	cb := storageSnapshot()
	if identity == nil {
		return
	}
	var h flow.InfoHash
	copy(h[:], unsafe.Slice((*byte)(unsafe.Pointer(identity)), len(h)))
	if h[32] != 0 && h[32] != 2 {
		return
	}
	if cb.OpenFull != nil {
		cb.OpenFull(int64(storage), h, int(numPieces), int64(pieceLength))
		return
	}
	// Legacy callback consumers cannot identify v2 and must not see a truncated digest.
	if cb.Open != nil && !h.IsV2() {
		var v1 [20]byte
		copy(v1[:], h[:20])
		cb.Open(int64(storage), v1, int(numPieces), int64(pieceLength))
	}
}

//export tsl_storage_close_go
func tsl_storage_close_go(storage C.longlong) {
	cb := storageSnapshot()
	if cb.Close != nil {
		cb.Close(int64(storage))
	}
}

//export tsl_storage_ready_go
func tsl_storage_ready_go(storage C.longlong) {
	if cb := storageSnapshot(); cb.Ready != nil {
		cb.Ready(int64(storage))
	}
}

//export tsl_storage_deleted_go
func tsl_storage_deleted_go(storage C.longlong) {
	cb := storageSnapshot()
	if cb.Deleted != nil {
		cb.Deleted(int64(storage))
	}
}

//export tsl_storage_read_go
func tsl_storage_read_go(storage C.longlong, piece C.int, offset C.longlong, buf *C.uchar, length C.int) C.int {
	if length <= 0 {
		return 0
	}
	cb := storageSnapshot()
	if cb.Read == nil {
		return -1
	}
	dst := unsafe.Slice((*byte)(unsafe.Pointer(buf)), int(length))
	n, err := cb.Read(int64(storage), int(piece), int64(offset), dst)
	if err != nil {
		return -1
	}
	return C.int(n)
}

//export tsl_storage_write_go
func tsl_storage_write_go(storage C.longlong, piece C.int, offset C.longlong, buf *C.uchar, length C.int) C.int {
	if length <= 0 {
		return 0
	}
	cb := storageSnapshot()
	if cb.Write == nil {
		return -1
	}
	src := unsafe.Slice((*byte)(unsafe.Pointer(buf)), int(length))
	n, err := cb.Write(int64(storage), int(piece), int64(offset), src)
	if err != nil {
		return -1
	}
	return C.int(n)
}

//export tsl_storage_have_go
func tsl_storage_have_go(storage C.longlong, piece C.int) C.int {
	cb := storageSnapshot()
	if cb.Have == nil {
		return 0
	}
	if cb.Have(int64(storage), int(piece)) {
		return 1
	}
	return 0
}

//export tsl_storage_prune_go
func tsl_storage_prune_go(storage C.longlong, piece C.int) C.int {
	cb := storageSnapshot()
	if cb.Prune != nil && cb.Prune(int64(storage), int(piece)) {
		return 1
	}
	return 0
}

//export tsl_storage_evict_go
func tsl_storage_evict_go(storage C.longlong, piece C.int) C.int {
	cb := storageSnapshot()
	if cb.Evict != nil && cb.Evict(int64(storage), int(piece)) {
		return 1
	}
	return 0
}

//export tsl_storage_size_go
func tsl_storage_size_go(storage C.longlong, totalSize C.longlong) {
	cb := storageSnapshot()
	if cb.Size != nil {
		cb.Size(int64(storage), int64(totalSize))
	}
}

//export tsl_storage_clear_piece_go
func tsl_storage_clear_piece_go(storage C.longlong, piece C.int) {
	if cb := storageSnapshot(); cb.ClearPiece != nil {
		cb.ClearPiece(int64(storage), int(piece))
	}
}

//export tsl_storage_geometry_go
func tsl_storage_geometry_go(storage C.longlong, pairs *C.longlong, count C.int) {
	cb := storageSnapshot()
	if cb.Geometry == nil || count <= 0 || count > 1<<20 || pairs == nil {
		return
	}
	raw := unsafe.Slice(pairs, int(count)*2)
	sizes := make([]PieceSize, int(count))
	for i := range sizes {
		sizes[i] = PieceSize{Piece: int(raw[i*2]), Size: int64(raw[i*2+1])}
	}
	cb.Geometry(int64(storage), sizes)
}
