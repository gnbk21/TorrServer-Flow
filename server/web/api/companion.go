package api

import (
	"encoding/json"
	"net/http"
	"slices"
	"time"

	"github.com/gin-gonic/gin"
	ct "server/continuity"
	sets "server/settings"
	"server/torr"
)

// Only return information about the selected media. LibrarySummary is passive:
// this endpoint must not wake a torrent, extend a session or expose peer addresses.
func companionHealth(c *gin.Context) {
	f, ok := canonicalFile(c, queryFile(c))
	if !ok {
		return
	}
	t := torr.GetTorrentInfo(f.Hash)
	if t == nil {
		failure(c, 404, "not_found")
		return
	}
	v := t.LibrarySummary()
	c.JSON(200, gin.H{"sampled_at": time.Now().UnixMilli(), "state": v.StatString, "bytes_per_second": v.DownloadSpeed,
		"peers": v.ActivePeers, "seeders": v.ConnectedSeeders, "preloaded_bytes": v.PreloadedBytes, "preload_bytes": v.PreloadSize})
}

type shelfMutation struct {
	ct.File
	Revision *uint64 `json:"revision"`
	Field    string  `json:"field"`
	Enabled  *bool   `json:"enabled"`
}

type companionView struct {
	Favorites []string     `json:"favorites"`
	Queue     []queueEntry `json:"queue"`
}

func readCompanion(raw json.RawMessage) (companionView, error) {
	p := companionView{}
	err := json.Unmarshal(raw, &p)
	if p.Favorites == nil {
		p.Favorites = []string{}
	}
	if p.Queue == nil {
		p.Queue = []queueEntry{}
	}
	return p, err
}

// Mutations express desired membership, never a toggle. Keep unknown fields
// intact across client upgrades. Never accept a client-provided queue title.
func mergeCompanion(p *userProfile, q shelfMutation, title string) int {
	if q.Revision == nil || q.Enabled == nil {
		return 400
	}
	if *q.Revision != p.Revision {
		return 409
	}
	var raw map[string]json.RawMessage
	v, err := readCompanion(p.Library)
	if err != nil || json.Unmarshal(p.Library, &raw) != nil || raw == nil {
		return 500
	}
	var updated any
	switch q.Field {
	case "favorites":
		i := slices.Index(v.Favorites, q.Hash)
		if (i >= 0) == *q.Enabled {
			return 200
		}
		if *q.Enabled {
			if len(v.Favorites) >= 5000 {
				return 409
			}
			v.Favorites = append(v.Favorites, q.Hash)
		} else {
			v.Favorites = slices.DeleteFunc(v.Favorites, func(h string) bool { return h == q.Hash })
		}
		updated = v.Favorites
	case "queue_up", "queue_down", "queue_first":
		i := slices.IndexFunc(v.Queue, func(e queueEntry) bool { return e.File == q.File })
		if i < 0 {
			return 409
		}
		j := 0
		if q.Field == "queue_up" {
			j = max(0, i-1)
		}
		if q.Field == "queue_down" {
			j = min(len(v.Queue)-1, i+1)
		}
		if i == j {
			return 200
		}
		item := v.Queue[i]
		v.Queue = slices.Delete(v.Queue, i, i+1)
		v.Queue = slices.Insert(v.Queue, j, item)
		q.Field = "queue"
		updated = v.Queue
	case "queue":
		match := func(e queueEntry) bool { return e.File == q.File }
		if slices.ContainsFunc(v.Queue, match) == *q.Enabled {
			return 200
		}
		if *q.Enabled {
			if len(v.Queue) >= 500 {
				return 409
			}
			v.Queue = append(v.Queue, queueEntry{q.File, title})
		} else {
			v.Queue = slices.DeleteFunc(v.Queue, match)
		}
		updated = v.Queue
	default:
		return 400
	}
	raw[q.Field], err = json.Marshal(updated)
	if err != nil {
		return 500
	}
	next, err := json.Marshal(raw)
	if err != nil || len(next) > 1024*1024 || !validShelf(next) {
		return 400
	}
	p.Library = next
	p.Revision++
	return 200
}

func companionShelf(c *gin.Context) {
	if c.GetString("deviceID") == "" {
		failure(c, 401, "unauthorized")
		return
	}
	edit := c.Request.Method == http.MethodPost
	var q shelfMutation
	var title string
	if edit {
		if !c.GetBool("editLibrary") || sets.ReadOnly {
			failure(c, 403, "forbidden")
			return
		}
		if !strict(c, &q) {
			return
		}
		var ok bool
		if q.File, ok = canonicalFile(c, q.File); !ok {
			return
		}
		t := torr.GetTorrentInfo(q.Hash)
		if t == nil {
			failure(c, 404, "not_found")
			return
		}
		title = t.SubtitleVideoPath(q.Index)
	}
	// Never serialize the full profile or login to a device.
	withProfile(c, false, func(p *userProfile) bool {
		if edit {
			rev := p.Revision
			switch mergeCompanion(p, q, title) {
			case 409:
				failure(c, 409, "revision_or_limit")
				return false
			case 400:
				failure(c, 400, "invalid_request")
				return false
			case 200:
			default:
				failure(c, 503, "unavailable")
				return false
			}
			if p.Revision != rev && saveProfile(c, p) != nil {
				failure(c, 503, "unavailable")
				return false
			}
		}
		view, err := readCompanion(p.Library)
		if err != nil {
			failure(c, 503, "unavailable")
			return false
		}
		// The existing queue endpoint handles titles and pagination.
		keys := make([]string, 0, len(view.Queue))
		for _, item := range view.Queue {
			keys = append(keys, item.Key())
		}
		c.JSON(200, gin.H{"revision": p.Revision, "favorites": view.Favorites, "queue": keys, "editable": c.GetBool("editLibrary") && !sets.ReadOnly})
		return false
	})
}

// Keep an active decoder alive when the player has already buffered many minutes
// of media. Only the issuing device can do this, without marking bytes delivered.
func leaseInterval(g handoff) time.Duration {
	return min(5*time.Minute, max(5*time.Second, time.Until(g.Expires)/3))
}

func companionLease(c *gin.Context) {
	var q struct {
		ID string `json:"id"`
	}
	if !strict(c, &q) {
		return
	}
	owner := viewerID(c)
	g, ok := links.status(owner, q.ID)
	if !ok || g.client == "" || g.client != c.GetString("deviceID") || !g.Renewable {
		failure(c, 410, "expired")
		return
	}
	// Activity mode extends from now and enforces the original absolute limit.
	// extend checks expiry and revocation again under the registry lock.
	if _, ok = links.extend(owner, q.ID, time.Now(), true); !ok {
		if _, ok = links.status(owner, q.ID); !ok {
			failure(c, 410, "expired")
			return
		}
	}
	c.Status(http.StatusNoContent)
}
