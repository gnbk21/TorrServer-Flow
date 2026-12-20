package api

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"sync"
	"time"
)

// Keep successful provider replies briefly in memory only. Scope by profile
// and key generation. Identical file requests from a PC and a phone can share
// a quota-consuming call, even when one viewer closes their sheet.
type captionCall struct {
	ready   chan struct{}
	cancel  context.CancelFunc
	readers int
	data    []byte
	err     error
	expires time.Time
}
type captionCache struct {
	mu    sync.Mutex
	calls map[[32]byte]*captionCall
}

var providerReplies = captionCache{calls: make(map[[32]byte]*captionCall)}

func captionCacheKey(profile, action string, secret []byte, q captionRequest) [32]byte {
	parts, _ := json.Marshal([]any{profile, action, sha256.Sum256(secret), q.Provider, q.Title, q.Season, q.Episode, q.Language, q.ID})
	return sha256.Sum256(parts)
}

func (s *captionCache) get(ctx context.Context, key [32]byte, fetch func(context.Context) ([]byte, error)) ([]byte, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	s.mu.Lock()
	call := s.calls[key]
	if call == nil || (!call.expires.IsZero() && !time.Now().Before(call.expires)) {
		// Prefer discarding a completed result to delaying new playback.
		if len(s.calls) >= 32 {
			for k, old := range s.calls {
				if !old.expires.IsZero() {
					delete(s.calls, k)
					break
				}
			}
		}
		if len(s.calls) >= 32 {
			s.mu.Unlock()
			return nil, errors.New("caption providers busy")
		}
		shared, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		call = &captionCall{ready: make(chan struct{}), cancel: cancel}
		s.calls[key] = call
		go func() {
			defer cancel()
			data, err := fetch(shared)
			s.mu.Lock()
			defer s.mu.Unlock()
			call.data, call.err = data, err
			close(call.ready)
			if s.calls[key] != call {
				return
			}
			if err != nil || len(data) == 0 || len(data) > 512<<10 {
				delete(s.calls, key)
				return
			}
			call.expires = time.Now().Add(2 * time.Minute)
			time.AfterFunc(2*time.Minute, func() {
				s.mu.Lock()
				defer s.mu.Unlock()
				if s.calls[key] == call {
					delete(s.calls, key)
				}
			})
		}()
	}
	call.readers++
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		call.readers--
		if call.readers == 0 && call.expires.IsZero() && s.calls[key] == call {
			delete(s.calls, key)
			call.cancel()
		}
	}()
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case <-call.ready:
		return call.data, call.err
	}
}
