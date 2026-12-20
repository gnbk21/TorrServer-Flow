package api

import (
	"context"
	"errors"
	"sync/atomic"
	"testing"
	"time"
)

func TestCaptionCacheScopesAndCancellation(t *testing.T) {
	cache := captionCache{calls: make(map[[32]byte]*captionCall)}
	q := captionRequest{Provider: "subdl", ID: "1"}
	key := captionCacheKey("one", "download", []byte("a"), q)
	if key == captionCacheKey("two", "download", []byte("a"), q) || key == captionCacheKey("one", "download", []byte("b"), q) {
		t.Fatal("scope collision")
	}
	var count atomic.Int32
	ready, done := make(chan struct{}), make(chan struct{})
	fetch := func(ctx context.Context) ([]byte, error) {
		if count.Add(1) == 1 {
			close(ready)
		}
		select {
		case <-done:
			return []byte("hello"), nil
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	first := make(chan error, 1)
	go func() { _, err := cache.get(ctx, key, fetch); first <- err }()
	<-ready
	second := make(chan string, 1)
	go func() { b, _ := cache.get(t.Context(), key, fetch); second <- string(b) }()
	deadline := time.Now().Add(3 * time.Second)
	for {
		cache.mu.Lock()
		joined := cache.calls[key] != nil && cache.calls[key].readers == 2
		cache.mu.Unlock()
		if joined {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("no shared request")
		}
		time.Sleep(time.Millisecond)
	}
	cancel()
	if !errors.Is(<-first, context.Canceled) {
		t.Fatal("first not canceled")
	}
	close(done)
	if <-second != "hello" {
		t.Fatal("shared call was canceled")
	}
	if b, err := cache.get(t.Context(), key, fetch); err != nil || string(b) != "hello" || count.Load() != 1 {
		t.Fatal("unexpected duplicate")
	}
}
func TestCaptionCacheRetriesFailedProvider(t *testing.T) {
	cache := captionCache{calls: make(map[[32]byte]*captionCall)}
	key := [32]byte{}
	for range 2 {
		_, err := cache.get(t.Context(), key, func(context.Context) ([]byte, error) { return nil, errors.New("offline") })
		if err == nil || len(cache.calls) != 0 {
			t.Fatal("provider failure was cached")
		}
	}
}
