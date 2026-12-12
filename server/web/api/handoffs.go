package api

import (
	"context"
	"errors"
	"github.com/gin-gonic/gin"
	"net/http"
	"server/flow"
	"sort"
	"sync"
	"time"
)

type handoff struct {
	ID        string     `json:"id"`
	Name      string     `json:"name"`
	Kind      string     `json:"kind"`
	Created   time.Time  `json:"created"`
	Expires   time.Time  `json:"expires"`
	Requested *time.Time `json:"requested,omitempty"`
	Delivered *time.Time `json:"delivered,omitempty"`
	Revoked   bool       `json:"revoked"`
}
type grantState struct {
	handoff
	owner    string
	lifetime context.Context
	cancel   context.CancelFunc
}
type handoffRegistry struct {
	sync.Mutex
	items map[string]*grantState
}

var links = handoffRegistry{items: map[string]*grantState{}}

func (r *handoffRegistry) prune(now time.Time) {
	for key, g := range r.items {
		if !g.Expires.After(now) {
			g.cancel()
			delete(r.items, key)
		}
	}
}
func (r *handoffRegistry) issue(owner string, item handoff) error {
	r.Lock()
	defer r.Unlock()
	r.prune(time.Now())
	if owner == "" || len(r.items) >= 4096 || r.items[item.ID] != nil {
		return errors.New("link limit reached")
	}
	ctx, cancel := context.WithDeadline(context.Background(), item.Expires)
	r.items[item.ID] = &grantState{item, owner, ctx, cancel}
	return nil
}
func (r *handoffRegistry) list(owner string) []handoff {
	r.Lock()
	defer r.Unlock()
	r.prune(time.Now())
	out := []handoff{}
	for _, g := range r.items {
		if g.owner == owner {
			out = append(out, g.handoff)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Created.After(out[j].Created) })
	return out
}
func (r *handoffRegistry) revoke(owner, id string) bool {
	r.Lock()
	defer r.Unlock()
	g := r.items[id]
	if g == nil || g.owner != owner {
		return false
	}
	g.Revoked = true
	g.cancel()
	return true
}
func (r *handoffRegistry) use(claim flow.PlaybackClaim, mark bool) (context.Context, bool) {
	r.Lock()
	defer r.Unlock()
	g := r.items[claim.Grant]
	if g == nil || g.owner != claim.Viewer || g.Revoked || g.lifetime.Err() != nil || !g.Expires.After(time.Now()) {
		return nil, false
	}
	if mark {
		now := time.Now().UTC()
		g.Requested = &now
	}
	return g.lifetime, true
}
func (r *handoffRegistry) delivered(id string, at time.Time) {
	if id == "" {
		return
	}
	r.Lock()
	defer r.Unlock()
	if g := r.items[id]; g != nil && !g.Revoked {
		g.Delivered = &at
	}
}
func handoffs(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	owner := viewerID(c)
	if owner == "" {
		c.AbortWithStatus(401)
		return
	}
	if c.Request.Method == http.MethodPost {
		if !links.revoke(owner, c.Param("id")) {
			c.AbortWithStatus(404)
			return
		}
		c.JSON(200, gin.H{"revoked": true})
		return
	}
	c.JSON(200, gin.H{"items": links.list(owner)})
}
