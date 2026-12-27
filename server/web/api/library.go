package api

import (
	"encoding/json"
	"github.com/gin-gonic/gin"
	"net/http"
	sets "server/settings"
	"server/torr"
	"server/torr/state"
	"slices"
	"strconv"
	"strings"
	"time"
)

func flowLibrary(c *gin.Context) {
	page, limit := 1, 50
	for key, target := range map[string]*int{"page": &page, "limit": &limit} {
		if raw, exists := c.GetQuery(key); exists {
			value, err := strconv.Atoi(raw)
			if err != nil || value < 1 || (key == "limit" && value > 100) {
				c.JSON(http.StatusBadRequest, gin.H{"error": "invalid pagination"})
				return
			}
			*target = value
		}
	}
	query, category, order := c.Query("q"), c.Query("category"), c.DefaultQuery("sort", "recent")
	if len(query) > 1024 || len(category) > 1024 || (category != "" && category != "uncategorized" && (len(category) < 9 || category[:9] != "category:")) || (order != "recent" && order != "title" && order != "size") {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid library filter"})
		return
	}
	scope := c.Query("scope")
	var prefs struct {
		Favorites   []string
		Collections map[string][]string
	}
	var marks []*sets.Viewed
	if scope != "" && scope != "active" && scope != "added" {
		profileMu.Lock()
		p, err := loadProfile(c)
		profileMu.Unlock()
		if err != nil || json.Unmarshal(p.Library, &prefs) != nil {
			c.AbortWithStatus(500)
			return
		}
		marks, err = personalViews(c, p.Viewed)
		if err != nil {
			failure(c, 503, "unavailable")
			return
		}
	}
	term := strings.ToLower(strings.TrimSpace(query))
	extension, resolution := c.Query("extension"), c.Query("resolution")
	rows := []state.TorrentStatus{}
	weekAgo := time.Now().Add(-7 * 24 * time.Hour).Unix()
	for _, torrent := range torr.LibraryTorrents() {
		if c.Request.Context().Err() != nil {
			return
		}
		row := torrent.LibrarySummary()
		switch scope {
		case "added":
			if row.Timestamp < weekAgo {
				continue
			}
		case "favorites":
			if !slices.Contains(prefs.Favorites, row.Hash) {
				continue
			}
		case "active":
			if row.ActiveReaders < 1 {
				continue
			}
		case "completed", "progress", "unwatched":
			watched, progress := false, false
			for _, v := range marks {
				if v.Hash == row.Hash {
					if (v.Completed != nil && *v.Completed) || (v.Completed == nil && v.TimeCode == 0) {
						watched = true
					} else if v.TimeCode > 0 {
						progress = true
					}
				}
			}
			if scope == "completed" && !watched || scope == "progress" && !progress || scope == "unwatched" && (watched || progress) {
				continue
			}
		case "":
		default:
			if !slices.Contains(prefs.Collections[strings.TrimPrefix(scope, "collection:")], row.Hash) {
				continue
			}
		}
		fileTerm := term
		if strings.Contains(strings.ToLower(row.Title+" "+row.Name), term) {
			fileTerm = ""
		}
		if (fileTerm != "" || extension != "" || resolution != "") && !torrent.MatchesLibraryFile(fileTerm, extension, resolution) {
			continue
		}
		rows = append(rows, row)
	}
	out := projectLibrary(rows, "", category, order, page, limit)
	out.SampledAt = time.Now().UTC().Format(time.RFC3339Nano)
	c.JSON(http.StatusOK, out)
}

type activeTorrent struct {
	Torrent state.TorrentStatus `json:"torrent"`
	Status  compactFlowStatus   `json:"status"`
}
type compactFlowStatus struct {
	Hash     string                   `json:"hash"`
	Startup  torr.FlowStartupStatus   `json:"startup"`
	Sessions []torr.FlowSessionStatus `json:"sessions"`
}

func flowActive(c *gin.Context) {
	items := []activeTorrent{}
	for _, torrent := range torr.ActiveTorrents() {
		if c.Request.Context().Err() != nil {
			return
		}
		row := torrent.LibrarySummary()
		if row.ActiveReaders == 0 && !row.WarmIdle && row.Stat != state.TorrentGettingInfo && row.Stat != state.TorrentPreload {
			continue
		}
		sessions := torrent.FlowStatusWithTraces(false)
		seen := map[int]bool{}
		for _, session := range sessions {
			if seen[session.FileIndex] || (session.ActiveReaders == 0 && session.State != "WARM_IDLE") {
				continue
			}
			seen[session.FileIndex] = true
			if file := torrent.PlaybackFileSummary(session.FileIndex); file != nil {
				row.FileStats = append(row.FileStats, file)
			}
		}
		items = append(items, activeTorrent{row, compactFlowStatus{row.Hash, torrent.FlowStartup(), sessions}})
	}
	c.JSON(http.StatusOK, gin.H{"items": items, "sampled_at": time.Now().UTC().Format(time.RFC3339Nano)})
}
