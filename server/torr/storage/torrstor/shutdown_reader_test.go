package torrstor

import (
	"context"
	"server/flow"
	"testing"
	"time"
)

func TestClosedCacheRejectsLateReadersAndUnparks(t *testing.T) {
	s := NewStorage()
	var hash flow.InfoHash
	hash[0] = 57
	s.callbackOpen(1, hash, 2, 16384)
	old := s.CacheByHash(hash)
	done := make(chan bool, 2)
	go func() { done <- old.WaitForPiece(context.Background(), 1) }()
	go func() { done <- old.WaitForBytes(context.Background(), 0, 0) }()
	deadline := time.Now().Add(time.Second)
	for {
		old.waitMu.Lock()
		n := len(old.waiters)
		old.waitMu.Unlock()
		if n == 2 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("waiters did not park")
		}
		time.Sleep(time.Millisecond)
	}
	s.callbackClose(1)
	for i := 0; i < 2; i++ {
		select {
		case ok := <-done:
			if ok {
				t.Fatal("closed cache reported available")
			}
		case <-time.After(time.Second):
			t.Fatal("waiter stranded")
		}
	}
	if NewReader(old, nil, FileInfo{}) != nil {
		t.Fatal("accepted stale reader")
	}
	if _, err := old.writePiece(0, 0, []byte{1}); err == nil {
		t.Fatal("write survived close")
	}
	s.callbackOpen(2, hash, 2, 16384)
	defer s.callbackClose(2)
	fresh := s.CacheByHash(hash)
	r := NewReader(fresh, nil, FileInfo{}, ProbeReaderGroup)
	if r == nil || fresh == old {
		t.Fatal("did not reopen")
	}
	r.Close()
	if !fresh.BeginPreparationCleanup() || NewReader(fresh, nil, FileInfo{}) != nil {
		t.Fatal("cleanup fence")
	}
}

func TestOfflineReaderWaitsForHashVerification(t *testing.T) {
	s := NewStorage()
	var hash flow.InfoHash
	hash[0] = 33
	s.callbackOpen(1, hash, 2, 16384)
	defer s.callbackClose(1)
	cache := s.CacheByHash(hash)
	cache.totalSize.Store(32768)
	data := make([]byte, 16384)
	if _, e := cache.writePiece(0, 0, data); e != nil {
		t.Fatal(e)
	}
	r := NewReader(cache, nil, FileInfo{Length: 16384}, ProbeReaderGroup)
	defer r.Close()
	r.RequireVerified()
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()
	r.SetContext(ctx)
	if n, e := r.Read(make([]byte, 1)); n != 0 || e == nil {
		t.Fatal("read before verification")
	}
	cache.SignalPieceComplete(0)
	r.SetContext(context.Background())
	if n, e := r.Read(make([]byte, 1)); n != 1 || e != nil {
		t.Fatalf("verified read %d %v", n, e)
	}
}
