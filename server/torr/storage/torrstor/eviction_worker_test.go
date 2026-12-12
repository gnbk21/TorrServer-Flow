package torrstor

import (
	"bytes"
	"crypto/sha1"
	"fmt"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"server/flow"
	"server/lt"
	"server/settings"
)

func TestEvictionWorkerRechecksChangesAfterNoProgress(t *testing.T) {
	c := &Cache{}
	entered, release, done := make(chan struct{}), make(chan struct{}), make(chan struct{})
	var passes atomic.Int32
	pass := func() {
		if passes.Add(1) == 1 {
			close(entered)
			<-release // Old budget/protection snapshot cannot free any bytes.
		}
	}
	go func() { c.runEviction(pass); close(done) }()
	<-entered
	c.runEviction(pass) // Capacity/protection changed while the first pass ran.
	close(release)
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("eviction worker did not drain")
	}
	if passes.Load() != 2 || c.evicting.Load() || c.evictAgain.Load() {
		t.Fatalf("queued change was not drained exactly once: passes=%d", passes.Load())
	}
}

func TestEvictionWorkerCoalescesConcurrentRequests(t *testing.T) {
	c := &Cache{}
	entered, release, done := make(chan struct{}), make(chan struct{}), make(chan struct{})
	var passes, active, peak atomic.Int32
	pass := func() {
		current := active.Add(1)
		for previous := peak.Load(); current > previous; previous = peak.Load() {
			if peak.CompareAndSwap(previous, current) {
				break
			}
		}
		defer active.Add(-1)
		if passes.Add(1) == 1 {
			close(entered)
			<-release
		}
	}
	go func() { c.runEviction(pass); close(done) }()
	<-entered
	var callers sync.WaitGroup
	for range 64 {
		callers.Go(func() { c.runEviction(pass) })
	}
	callers.Wait()
	close(release)
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("coalesced eviction worker did not drain")
	}
	if passes.Load() != 2 || peak.Load() != 1 || c.evicting.Load() || c.evictAgain.Load() {
		t.Fatalf("requests were lost or ran concurrently: passes=%d peak=%d", passes.Load(), peak.Load())
	}
}

func TestEvictPassReconcilesDroppedPieceFinishedAlert(t *testing.T) {
	p0 := bytes.Repeat([]byte("A"), 16384)
	p1 := bytes.Repeat([]byte("B"), 16384)
	h0 := sha1.Sum(p0)
	h1 := sha1.Sum(p1)
	pieces := append(h0[:], h1[:]...)
	payload := []byte(fmt.Sprintf("d4:infod6:lengthi32768e4:name8:test.bin12:piece lengthi16384e6:pieces40:%seee", string(pieces)))
	meta, err := lt.ParseTorrentBytes(payload)
	if err != nil {
		t.Fatalf("ParseTorrentBytes: %v", err)
	}
	hash := flow.ParseInfoHash(meta.InfoHash)

	oldSets := settings.BTsets()
	settings.StoreBTsets(&settings.BTSets{CacheSize: 16384, ReaderReadAHead: 95})
	t.Cleanup(func() { settings.StoreBTsets(oldSets) })

	st := NewStorage()
	if err := st.Install(); err != nil {
		t.Fatalf("Storage.Install: %v", err)
	}
	t.Cleanup(func() { _ = st.Uninstall() })

	sess, err := lt.NewSession(lt.SessionConfig{
		"alert_mask":        0,
		"enable_dht":        false,
		"enable_lsd":        false,
		"enable_natpmp":     false,
		"enable_upnp":       false,
		"listen_interfaces": "127.0.0.1:0",
	})
	if err != nil {
		t.Fatalf("NewSession: %v", err)
	}
	t.Cleanup(func() { _ = sess.Close() })

	tor, err := sess.AddTorrent(lt.AddTorrentParams{
		InfoBytes:  payload,
		SavePath:   t.TempDir(),
		Paused:     true,
		HavePieces: []byte{0x03},
		PieceCount: 2,
	})
	if err != nil {
		t.Fatalf("AddTorrent: %v", err)
	}
	t.Cleanup(func() { _ = tor.Remove(false) })

	var cache *Cache
	for deadline := time.Now().Add(3 * time.Second); time.Now().Before(deadline); {
		if cache = st.CacheByHash(hash); cache != nil && tor.HasPiece(0) && tor.HasPiece(1) {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	if cache == nil {
		t.Fatal("cache was not opened for added torrent")
	}

	if !tor.HasPiece(0) || !tor.HasPiece(1) {
		t.Fatal("native pieces did not become available")
	}
	// writePiece schedules a trim after every block. evictPass requires its
	// caller to own the guard, including while arranging this over-budget
	// snapshot. Otherwise a queued trim can evict piece 0 before our pass.
	if !cache.evicting.CompareAndSwap(false, true) {
		t.Fatal("unexpected active eviction during fixture setup")
	}
	defer func() {
		cache.evicting.Store(false)
		if cache.evictAgain.Load() {
			cache.evictIfOverCapacity()
		}
	}()
	if _, err := cache.writePiece(0, 0, p0); err != nil {
		t.Fatalf("writePiece(0): %v", err)
	}
	if _, err := cache.writePiece(1, 0, p1); err != nil {
		t.Fatalf("writePiece(1): %v", err)
	}
	cache.mu.RLock()
	piece0 := cache.pieces[0]
	piece1 := cache.pieces[1]
	cache.mu.RUnlock()
	if piece0 == nil || piece1 == nil {
		t.Fatalf("expected pieces 0 and 1 in cache")
	}
	if piece0.Complete() || piece1.Complete() {
		t.Fatalf("expected incomplete Go piece state before alert reconciliation")
	}
	piece0.accessed.Store(time.Now().Add(-10 * time.Second).Unix())
	piece1.accessed.Store(time.Now().Unix())
	if filled := cache.Filled(); filled != 32768 {
		t.Fatalf("Filled() before evictPass = %d, want 32768", filled)
	}

	cache.handle.Store(tor)
	if !cache.evictPass() {
		t.Fatal("expected evictPass to reconcile completed piece and evict oldest over-capacity piece")
	}
	if filled := cache.Filled(); filled > 16384 {
		t.Fatalf("Filled() after evictPass = %d, want <= 16384", filled)
	}
	if cache.Have(0) {
		t.Fatal("expected oldest piece 0 to be evicted")
	}
	if !cache.Have(1) {
		t.Fatal("expected surviving piece 1 to be reconciled complete")
	}
}
