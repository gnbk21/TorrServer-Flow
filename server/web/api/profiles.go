package api

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/gin-gonic/gin"
	"net/http"
	"os"
	"path/filepath"
	ct "server/continuity"
	"server/diagnostics"
	"server/flow"
	sets "server/settings"
	"server/torr"
	"sort"
	"sync"
	"time"
)

// Only the authenticated identity selects a profile. Never derive the path
// from request parameters. Progress and organizational edits merge separately.
type userProfile struct {
	CaptionChoices map[string]savedCaption `json:"captionChoices,omitempty"`
	Revision       uint64                  `json:"revision"`
	Library        json.RawMessage         `json:"library"`
	Viewed         []*sets.Viewed          `json:"viewed"`
	Recent         []sets.RecentItem       `json:"recent"`
}

var profileMu sync.Mutex

func profilePath(c *gin.Context) string {
	id := "local"
	if sets.HttpAuth {
		id = "user:" + c.GetString(gin.AuthUserKey)
	}
	return filepath.Join(sets.Path, fmt.Sprintf("profile-%x.json", sha256.Sum256([]byte(id))))
}

func primaryUser(c *gin.Context) bool {
	if !sets.HttpAuth {
		return true
	}
	accounts := map[string]string{}
	data, err := os.ReadFile(filepath.Join(sets.Path, "accs.db"))
	if err != nil || json.Unmarshal(data, &accounts) != nil {
		return false
	}
	names := make([]string, 0, len(accounts))
	for k := range accounts {
		names = append(names, k)
	}
	sort.Strings(names)
	if _, ok := accounts["flow"]; ok {
		return c.GetString(gin.AuthUserKey) == "flow"
	}
	return len(names) > 0 && names[0] == c.GetString(gin.AuthUserKey)
}

func saveProfile(c *gin.Context, p *userProfile) error {
	data, err := json.Marshal(p)
	if err != nil {
		return err
	}
	return diagnostics.AtomicPrivateFile(profilePath(c), data)
}

func loadProfile(c *gin.Context) (*userProfile, error) {
	p := &userProfile{Library: json.RawMessage("{}")}
	data, err := os.ReadFile(profilePath(c))
	if err == nil {
		err = json.Unmarshal(data, p)
		return p, err
	}
	if !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	if primaryUser(c) {
		p.Viewed = sets.ListViewed("")
		p.Recent, err = sets.ListRecent()
		if err != nil {
			return nil, err
		}
	}
	if !sets.ReadOnly {
		err = saveProfile(c, p)
	} else {
		err = nil
	}
	return p, err
}

func withProfile(c *gin.Context, mutate bool, fn func(*userProfile) bool) {
	c.Header("Cache-Control", "private, no-store")
	if mutate && sets.ReadOnly {
		c.AbortWithStatus(403)
		return
	}
	profileMu.Lock()
	defer profileMu.Unlock()
	p, err := loadProfile(c)
	if err != nil {
		c.AbortWithStatus(500)
		return
	}
	if !fn(p) {
		return
	}
	if mutate && saveProfile(c, p) != nil {
		c.AbortWithStatus(500)
		return
	}
	c.JSON(200, gin.H{"revision": p.Revision, "library": p.Library, "login": c.GetString(gin.AuthUserKey), "captionChoices": p.CaptionChoices})
}

func validShelf(raw json.RawMessage) bool {
	var shelf struct {
		Timing      map[string]struct{ At, Delay, Score float64 }
		Favorites   []string
		Collections map[string][]string
		Queue       []struct {
			Hash, Title string
			Index       int
		}
		Series map[string]struct {
			Audio, Captions, Group            string
			OpeningStart, OpeningEnd, Credits int
		}
		Filters                                map[string]map[string]string
		Subtitles                              map[string]int
		Language, Sort                         string
		AutoCaptionLanguage, AutoCaptionSource string
	}
	if len(raw) == 0 || raw[0] != '{' || json.Unmarshal(raw, &shelf) != nil {
		return false
	}
	if len(shelf.AutoCaptionLanguage) > 5 || (shelf.AutoCaptionSource != "" && shelf.AutoCaptionSource != "subdl" && shelf.AutoCaptionSource != "opensubtitles") {
		return false
	}
	if len(shelf.Language) > 12 || (shelf.Sort != "" && shelf.Sort != "recent" && shelf.Sort != "title" && shelf.Sort != "size") {
		return false
	}
	if len(shelf.Timing) > 500 {
		return false
	}
	for key, v := range shelf.Timing {
		if len(key) < 1 || len(key) > 130 || v.At < 0 || v.At > 86400 || v.Delay < -12 || v.Delay > 12 || v.Score < 0 || v.Score > 1 {
			return false
		}
	}
	for hash, tracks := range shelf.Series {
		if len(hash) == 0 || len(hash) > 128 || len(tracks.Audio) > 16 || len(tracks.Captions) > 16 || len(tracks.Group) > 240 || tracks.OpeningStart < 0 || tracks.OpeningEnd < tracks.OpeningStart || tracks.OpeningEnd > 86400 || tracks.Credits < 0 || tracks.Credits > 86400 {
			return false
		}
	}
	for _, row := range shelf.Queue {
		if row.Index < 1 || row.Hash == "" || len(row.Hash) > 128 || len(row.Title) > 4096 {
			return false
		}
	}
	for _, id := range shelf.Subtitles {
		if id < 0 {
			return false
		}
	}
	var fields map[string]json.RawMessage
	if json.Unmarshal(raw, &fields) != nil {
		return false
	}
	for _, field := range fields {
		if string(field) == "null" {
			return false
		}
	}
	return true
}

func profile(c *gin.Context) {
	var in struct {
		Revision uint64          `json:"revision"`
		Library  json.RawMessage `json:"library"`
	}
	update := c.Request.Method == "POST"
	if update {
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1<<20)
		if c.ShouldBindJSON(&in) != nil || !validShelf(in.Library) {
			c.AbortWithStatus(400)
			return
		}
	}
	withProfile(c, update, func(p *userProfile) bool {
		if update {
			if in.Revision != p.Revision {
				c.AbortWithStatus(409)
				return false
			}
			p.Library = in.Library
			p.Revision++
		}
		return true
	})
}

func profileViewed(c *gin.Context, req viewedReqJS) {
	if req.Action != "list" && (req.Hash == "" || len(req.Hash) > 128 || req.FileIndex < 1 || req.TimeCode < 0 || req.Duration < 0 || req.Duration > 604800 || (req.Duration > 0 && req.Duration < req.TimeCode) || (req.Action != "set" && req.Action != "rem")) {
		c.AbortWithStatus(400)
		return
	}
	withProfile(c, req.Action != "list", func(p *userProfile) bool {
		filtered := []*sets.Viewed{}
		for _, v := range p.Viewed {
			if req.Action == "list" {
				if req.Hash == "" || req.Hash == v.Hash {
					filtered = append(filtered, v)
				}
			} else if v.Hash != req.Hash || v.FileIndex != req.FileIndex {
				filtered = append(filtered, v)
			} else if req.Completed == nil {
				req.Completed = v.Completed
				if req.Duration == 0 && v.Duration >= req.TimeCode {
					req.Duration = v.Duration
				}
			} else {
				req.Duration = v.Duration
				req.TimeCode = v.TimeCode
				req.PositionSource = v.PositionSource
			}
		}
		if req.Action == "list" {
			merged, e := personalViews(c, filtered)
			if e != nil {
				failure(c, 503, "unavailable")
				return false
			}
			if req.Hash != "" {
				filtered = merged[:0]
				for _, v := range merged {
					if v.Hash == req.Hash {
						filtered = append(filtered, v)
					}
				}
			} else {
				filtered = merged
			}
			c.JSON(200, filtered)
			return false
		}
		if req.Action == "set" {
			now := time.Now().UTC()
			if !sets.BTsets().TrackTimecode {
				req.TimeCode = 0
				req.Duration = 0
			}
			req.PositionUpdatedAt = &now
			filtered = append(filtered, req.Viewed)
			if sets.CurrentFlow().RecentPlaybackHistory && req.PositionSource == "internal_player" {
				items := []sets.RecentItem{{Hash: req.Hash, FileIndex: req.FileIndex, LastOpenedAt: now}}
				for _, v := range p.Recent {
					if len(items) < 200 && (v.Hash != req.Hash || v.FileIndex != req.FileIndex) {
						items = append(items, v)
					}
				}
				p.Recent = items
			}
		}
		p.Viewed = filtered
		return true
	})
}

func profileHistory(c *gin.Context, hash string, index int, clear bool) {
	withProfile(c, true, func(p *userProfile) bool {
		if err := journal(c).ForgetHistory(ct.File{Hash: hash, Index: index}, clear); err != nil {
			failure(c, 503, "unavailable")
			return false
		}
		keep := p.Recent[:0]
		for _, v := range p.Recent {
			if !clear && (v.Hash != hash || v.FileIndex != index) {
				keep = append(keep, v)
			}
		}
		p.Recent = keep
		return true
	})
}

// Use an opaque per-boot identifier in a signed grant. Neither credentials
// nor login names travel to the receiving phone or its media player.
var viewerIDs sync.Map
var viewerFiles sync.Map

func viewerID(c *gin.Context) string {
	if sets.HttpAuth && c.GetString(gin.AuthUserKey) == "" {
		return ""
	}
	path := profilePath(c)
	id, _ := viewerIDs.LoadOrStore(path, rand.Text())
	viewerFiles.Store(id, path)
	return id.(string)
}

func profileStream(c *gin.Context) *http.Request {
	id := c.GetString("flow.viewer")
	if id == "" {
		if c.GetString(gin.AuthUserKey) == "playback-capability" {
			return c.Request
		}
		id = viewerID(c)
	}
	file, ok := viewerFiles.Load(id)
	if !ok {
		return c.Request
	}
	path := file.(string)
	grant := c.GetString("flow.grant")
	return torr.WithDelivery(c.Request, func(hash string, index int, at time.Time) {
		links.delivered(grant, at)
		if sets.ReadOnly || !sets.CurrentFlow().RecentPlaybackHistory {
			return
		}
		profileMu.Lock()
		defer profileMu.Unlock()
		// Only update initialized profiles. Never overwrite a missing or invalid file.
		raw, err := os.ReadFile(path)
		var p userProfile
		if err != nil || json.Unmarshal(raw, &p) != nil {
			return
		}
		if len(p.Recent) > 0 && p.Recent[0].Hash == hash && p.Recent[0].FileIndex == index && at.Sub(p.Recent[0].LastOpenedAt) < time.Minute {
			return
		}
		items := []sets.RecentItem{{Hash: hash, FileIndex: index, LastOpenedAt: at}}
		for _, row := range p.Recent {
			if len(items) < 200 && (row.Hash != hash || row.FileIndex != index) && at.Sub(row.LastOpenedAt) < 30*24*time.Hour {
				items = append(items, row)
			}
		}
		p.Recent = items
		if out, e := json.Marshal(p); e == nil {
			_ = diagnostics.AtomicPrivateFile(path, out)
		}
	})
}

// Save an entire selection in one locked profile update, preserving positions
// and avoiding a burst of requests or partial commits on long seasons.
func profileCompletion(c *gin.Context) {
	var q struct {
		Hash      string
		Indices   []int
		Completed *bool
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 64<<10)
	if c.ShouldBindJSON(&q) != nil || q.Completed == nil || len(q.Indices) == 0 || len(q.Indices) > 4096 {
		c.AbortWithStatus(400)
		return
	}
	hash, ok := flow.NormalizeLookupInfoHash(q.Hash)
	if !ok {
		c.AbortWithStatus(400)
		return
	}
	info := torr.GetTorrentInfo(hash)
	if info == nil {
		c.AbortWithStatus(404)
		return
	}
	valid := map[int]bool{}
	for _, f := range info.Status().FileStats {
		valid[f.Id] = true
	}
	for _, i := range q.Indices {
		if i < 1 || !valid[i] {
			c.AbortWithStatus(400)
			return
		}
		delete(valid, i)
	}
	withProfile(c, true, func(p *userProfile) bool {
		if tracked() {
			files := make([]ct.File, 0, len(q.Indices))
			for _, id := range q.Indices {
				files = append(files, ct.File{Hash: hash, Index: id})
			}
			action := "unwatched"
			if *q.Completed {
				action = "watched"
			}
			if _, d := journal(c).Edit(files, action, -1, sets.CurrentFlow().RecentPlaybackHistory); d != ct.Apply {
				failure(c, 503, "unavailable")
				return false
			}
			c.Status(200)
			return false
		}
		markSelection(p, hash, q.Indices, *q.Completed, time.Now().UTC())
		return true
	})
}

func markSelection(p *userProfile, hash string, indices []int, completed bool, now time.Time) {
	rows := map[int]*sets.Viewed{}
	for _, v := range p.Viewed {
		if v.Hash == hash {
			rows[v.FileIndex] = v
		}
	}
	for _, i := range indices {
		v := rows[i]
		if v == nil {
			v = &sets.Viewed{Hash: hash, FileIndex: i}
			p.Viewed = append(p.Viewed, v)
		}
		v.Completed = &completed
		// A manual reset must not make an old timestamp the newest resume target.
		if completed {
			v.PositionUpdatedAt = &now
		} else {
			v.TimeCode = 0
			v.PositionSource = ""
			v.PositionUpdatedAt = nil
		}
	}
}
