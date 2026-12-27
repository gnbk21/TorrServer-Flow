package api

import (
	"context"
	"errors"
	"github.com/gin-gonic/gin"
	"net/http"
	"server/flow"
	"sort"
	"strings"
	"sync"
	"time"
)

// Older dashboards omitted false when launching a player. Renew only
// identified playback requests by default. A copied URL, unknown intent
// or explicit opt-out must retain the original fixed lifetime.
func renewableVideo(kind string, requested *bool) bool {
	switch kind {
	case "player", "phone", "cast":
		return requested == nil || *requested
	default:
		return false
	}
}

type handoff struct {
	client    string
	Device    string     `json:"device,omitempty"`
	ID        string     `json:"id"`
	Name      string     `json:"name"`
	Kind      string     `json:"kind"`
	Created   time.Time  `json:"created"`
	Expires   time.Time  `json:"expires"`
	Requested *time.Time `json:"requested,omitempty"`
	Delivered *time.Time `json:"delivered,omitempty"`
	Renewable bool       `json:"renewable,omitempty"`
	Revoked   bool       `json:"revoked"`
}
type grantState struct {
	handoff
	owner    string
	lifetime context.Context
	cancel   context.CancelFunc
	timer    *time.Timer
	ttl      time.Duration
	until    time.Time
}
type handoffRegistry struct {
	sync.Mutex
	items map[string]*grantState
}

var links = handoffRegistry{items: map[string]*grantState{}}

func (r *handoffRegistry) prune(now time.Time) {
	for key, g := range r.items {
		if !g.Expires.After(now) {
			g.timer.Stop()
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
	if item.Created.IsZero() {
		item.Created = time.Now()
	}
	if !item.Expires.After(item.Created) || item.Expires.After(item.Created.Add(24*time.Hour)) {
		return errors.New("invalid expiry")
	}
	ctx, cancel := context.WithCancel(context.Background())
	g := &grantState{handoff: item, owner: owner, lifetime: ctx, cancel: cancel, ttl: item.Expires.Sub(item.Created), until: item.Created.Add(24 * time.Hour)}
	r.items[item.ID] = g
	g.timer = time.AfterFunc(time.Until(g.Expires), func() {
		r.Lock()
		defer r.Unlock()
		if r.items[item.ID] != g || g.Revoked {
			return
		}
		// A tick racing with renewal must respect the new deadline.
		if left := time.Until(g.Expires); left > 0 {
			g.timer.Reset(left)
			return
		}
		g.cancel()
		delete(r.items, item.ID)
	})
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
	g.timer.Stop()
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

// extend never revives an expired or revoked grant. A bearer may sustain
// an opted-in session only through successful video delivery. Only the
// authenticated owner can explicitly add another period to the same URL.
func (r *handoffRegistry) extend(owner, id string, now time.Time, activity bool) (time.Time, bool) {
	r.Lock()
	defer r.Unlock()
	g := r.items[id]
	if g == nil || g.owner != owner || g.Revoked || !g.Expires.After(now) || g.lifetime.Err() != nil {
		return time.Time{}, false
	}
	next := g.Expires.Add(g.ttl)
	if activity {
		if !g.Renewable {
			return g.Expires, false
		}
		next = now.Add(g.ttl)
	}
	if next.After(g.until) {
		next = g.until
	}
	if !next.After(g.Expires) {
		return g.Expires, false
	}
	g.Expires = next
	g.timer.Reset(time.Until(next))
	return next, true
}
func (r *handoffRegistry) status(owner, id string) (handoff, bool) {
	r.Lock()
	defer r.Unlock()
	g := r.items[id]
	if g == nil || g.owner != owner || g.Revoked || !g.Expires.After(time.Now()) {
		return handoff{}, false
	}
	return g.handoff, true
}
func renewHandoff(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	expires, ok := links.extend(viewerID(c), c.Param("id"), time.Now(), false)
	if !ok {
		c.AbortWithStatus(http.StatusGone)
		return
	}
	c.JSON(200, gin.H{"expires": expires})
}

type leaseWriter struct {
	gin.ResponseWriter
	owner, id string
	next      time.Time
	period    time.Duration
}

func (w *leaseWriter) Write(p []byte) (int, error) {
	n, err := w.ResponseWriter.Write(p)
	if n > 0 && err == nil && (w.Status() == 200 || w.Status() == 206) {
		now := time.Now()
		if !now.Before(w.next) {
			links.extend(w.owner, w.id, now, true)
			w.next = now.Add(w.period)
		}
	}
	return n, err
}

// Retain only a coarse, reported platform. Do not store addresses, full
// user-agent strings or infer a unique device from these labels.
func (r *handoffRegistry) platform(id, agent string) {
	agent = strings.ToLower(agent)
	label := ""
	for _, os := range []string{"Chromecast", "Android TV", "Android", "iPhone", "iPad", "Windows", "Macintosh", "Linux"} {
		if strings.Contains(agent, strings.ToLower(os)) {
			label = os
			break
		}
	}
	r.Lock()
	defer r.Unlock()
	if g := r.items[id]; g != nil && !g.Revoked {
		g.Device = label
	}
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
