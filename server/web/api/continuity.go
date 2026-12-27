package api

import (
	"encoding/json"
	"github.com/gin-gonic/gin"
	"io"
	"math"
	"net/http"
	"os"
	ct "server/continuity"
	"server/flow"
	sets "server/settings"
	"server/torr"
	"sort"
	"strconv"
	"sync"
	"time"
)

var journals sync.Map

func journal(c *gin.Context) *ct.Store {
	path := profilePath(c) + ".continuity"
	if s, ok := journals.Load(path); ok {
		return s.(*ct.Store)
	}
	s, _ := journals.LoadOrStore(path, ct.New(path))
	return s.(*ct.Store)
}
func failure(c *gin.Context, status int, code string) {
	c.AbortWithStatusJSON(status, gin.H{"status": code})
}
func strict(c *gin.Context, dst any) bool {
	dec := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, 4096))
	dec.DisallowUnknownFields()
	if dec.Decode(dst) != nil || dec.Decode(&struct{}{}) != io.EOF {
		failure(c, 400, "invalid_request")
		return false
	}
	return true
}
func queryFile(c *gin.Context) ct.File {
	i, _ := strconv.Atoi(c.Query("index"))
	return ct.File{Hash: c.Query("hash"), Index: i}
}
func canonicalFile(c *gin.Context, f ct.File) (ct.File, bool) {
	if !captionFileKey.MatchString(f.Key()) {
		failure(c, 400, "invalid_request")
		return f, false
	}
	t := torr.GetTorrentInfo(f.Hash)
	if t == nil || !playableFile(t.SubtitleVideoPath(f.Index)) {
		failure(c, 404, "not_found")
		return f, false
	}
	f.Hash = t.Hash().HexString()
	return f, true
}
func tracked() bool { return sets.BTsets() != nil && sets.BTsets().TrackTimecode }
func continuityGuard(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	if !tracked() {
		failure(c, 403, "tracking_disabled")
		return
	}
	if sets.ReadOnly && c.Request.Method != "GET" {
		failure(c, 403, "forbidden")
	}
}
func result(c *gin.Context, b ct.Bookmark, d ct.Decision) {
	switch d {
	case ct.Apply, ct.Duplicate:
		c.JSON(200, gin.H{"status": d, "progress": b})
	case ct.Stale, ct.Overridden:
		c.JSON(409, gin.H{"status": d, "progress": b})
	case ct.Expired:
		failure(c, 410, "expired")
	case ct.Disabled:
		failure(c, 403, string(d))
	case ct.Invalid:
		failure(c, 400, string(d))
	default:
		failure(c, 503, "unavailable")
	}
}
func progressRoutes(g *gin.RouterGroup) {
	p := g.Group("", continuityGuard)
	p.POST("/sessions", func(c *gin.Context) {
		var f ct.File
		if !strict(c, &f) {
			return
		}
		f, ok := canonicalFile(c, f)
		if !ok {
			return
		}
		v, d := journal(c).Open(f, c.GetString("deviceID"))
		if d != ct.Apply {
			result(c, v.Progress, d)
			return
		}
		c.JSON(201, v)
	})
	for _, op := range []string{"renew", "close"} {
		p.POST("/sessions/:id/"+op, func(c *gin.Context) {
			v, d := journal(c).Manage(c.Param("id"), c.GetString("deviceID"), op == "close")
			if d != ct.Apply {
				result(c, v.Progress, d)
				return
			}
			if op == "close" {
				c.Status(204)
				return
			}
			c.JSON(200, v)
		})
	}
	p.GET("/progress", func(c *gin.Context) {
		f, ok := canonicalFile(c, queryFile(c))
		if !ok {
			return
		}
		rows, _, err := journal(c).Snapshot()
		if err != nil {
			failure(c, 503, "unavailable")
			return
		}
		c.JSON(200, rows[f.Key()].Bookmark)
	})
	p.PUT("/progress", func(c *gin.Context) {
		// Distinguish omitted fields from a genuine rewind to millisecond zero.
		var in struct {
			ID       string `json:"session_id"`
			Sequence int64  `json:"sequence"`
			Expected *int64 `json:"expected_revision"`
			Kind     string `json:"event"`
			Position *int64 `json:"position_ms"`
			Duration *int64 `json:"duration_ms"`
		}
		if !strict(c, &in) {
			return
		}
		if in.ID == "" || in.Expected == nil || in.Position == nil || in.Duration == nil {
			failure(c, 400, "invalid_request")
			return
		}
		event := ct.Event{SessionID: in.ID, Sequence: in.Sequence, ExpectedRevision: *in.Expected, Kind: in.Kind, PositionMS: *in.Position, DurationMS: *in.Duration}
		b, d := journal(c).Report(c.GetString("deviceID"), event, tracked(), sets.CurrentFlow().RecentPlaybackHistory)
		result(c, b, d)
	})
	p.POST("/corrections", func(c *gin.Context) {
		var q struct {
			ct.File
			Kind     string `json:"action"`
			Expected *int64 `json:"expected_revision"`
		}
		if !strict(c, &q) {
			return
		}
		if q.Expected == nil || *q.Expected < 0 {
			failure(c, 400, "invalid_request")
			return
		}
		f, ok := canonicalFile(c, q.File)
		if !ok {
			return
		}
		b, d := journal(c).Edit([]ct.File{f}, q.Kind, *q.Expected, sets.CurrentFlow().RecentPlaybackHistory)
		result(c, b, d)
	})
	for _, op := range []string{"continue", "history"} {
		p.GET("/"+op, func(c *gin.Context) {
			rows, h, e := journal(c).Snapshot()
			if e != nil {
				failure(c, 503, "unavailable")
				return
			}
			items := []ct.Entry{}
			if op == "history" {
				if sets.CurrentFlow().RecentPlaybackHistory {
					items = append(items, h...)
				}
			} else {
				cutoff := time.Now().Add(-30 * 24 * time.Hour).UnixMilli()
				for _, v := range rows {
					if !v.Watched && v.Position > 0 && v.At >= cutoff {
						items = append(items, v)
					}
				}
			}
			sort.SliceStable(items, func(i, j int) bool {
				if items[i].At == items[j].At {
					return items[i].Key() < items[j].Key()
				}
				return items[i].At > items[j].At
			})
			// Resolve display names for this page only, without activating torrents.
			start, n, ok := bounds(c, len(items))
			if !ok {
				return
			}
			type item struct {
				ct.Entry
				Title string `json:"title"`
			}
			out := make([]item, 0, n-start)
			for _, v := range items[start:n] {
				title := ""
				if t := torr.GetTorrentInfo(v.Hash); t != nil {
					title = t.SubtitleVideoPath(v.Index)
				}
				out = append(out, item{v, title})
			}
			c.JSON(200, gin.H{"total": len(items), "items": out})
		})
	}
}
func paged[T any](c *gin.Context, rows []T) {
	start, end, ok := bounds(c, len(rows))
	if !ok {
		return
	}
	c.JSON(200, gin.H{"total": len(rows), "items": rows[start:end]})
}
func bounds(c *gin.Context, size int) (int, int, bool) {
	start, e := strconv.Atoi(c.DefaultQuery("offset", "0"))
	count, e2 := strconv.Atoi(c.DefaultQuery("limit", "50"))
	if e != nil || e2 != nil || start < 0 || count < 1 || count > 100 {
		failure(c, 400, "invalid_request")
		return 0, 0, false
	}
	start = min(start, size)
	return start, min(size, start+count), true
}
func importPersonal(c *gin.Context) {
	if sets.ReadOnly || !tracked() {
		failure(c, 403, "forbidden")
		return
	}
	var in struct {
		Consent bool `json:"consent"`
	}
	if !strict(c, &in) {
		return
	}
	if !in.Consent {
		failure(c, 400, "invalid_request")
		return
	}
	// Do not initialize this profile from a shared legacy database during import.
	profileMu.Lock()
	raw, e := os.ReadFile(profilePath(c))
	profileMu.Unlock()
	var p userProfile
	if e != nil || json.Unmarshal(raw, &p) != nil {
		failure(c, 404, "not_found")
		return
	}
	rows := []ct.Entry{}
	for _, v := range p.Viewed {
		if v == nil || v.PositionSource != "internal_player" || v.PositionUpdatedAt == nil {
			continue
		}
		hash, ok := flow.NormalizeLookupInfoHash(v.Hash)
		if !ok || v.FileIndex < 1 {
			continue
		}
		rows = append(rows, ct.Entry{File: ct.File{Hash: hash, Index: v.FileIndex}, At: v.PositionUpdatedAt.UnixMilli(), Bookmark: ct.Bookmark{Position: int64(math.Round(v.TimeCode * 1000)), Duration: int64(math.Round(v.Duration * 1000)), Watched: v.Completed != nil && *v.Completed}})
	}
	if journal(c).Import(rows) != nil {
		failure(c, 503, "unavailable")
		return
	}
	c.Status(204)
}

// Project v1 bookmarks onto legacy reads only. Never rewrite the separate
// organization JSON or use an old playback report as a revisioned correction.
func personalViews(c *gin.Context, legacy []*sets.Viewed) ([]*sets.Viewed, error) {
	if !tracked() {
		return legacy, nil
	}
	marks, _, e := journal(c).Snapshot()
	if e != nil {
		return nil, e
	}
	if len(marks) == 0 {
		return legacy, nil
	}
	out := make([]*sets.Viewed, 0, len(legacy)+len(marks))
	for _, v := range legacy {
		if v == nil {
			continue
		}
		f := ct.File{Hash: v.Hash, Index: v.FileIndex}
		if _, found := marks[f.Key()]; !found {
			out = append(out, v)
		}
	}
	for _, v := range marks {
		at := time.UnixMilli(v.At).UTC()
		watched := v.Watched
		out = append(out, &sets.Viewed{Hash: v.Hash, FileIndex: v.Index, TimeCode: float64(v.Position) / 1000, Duration: float64(v.Duration) / 1000, Completed: &watched, PositionUpdatedAt: &at, PositionSource: "internal_player"})
	}
	return out, nil
}
