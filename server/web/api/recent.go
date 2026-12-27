package api

import (
	"errors"
	"github.com/gin-gonic/gin"
	"net/http"
	config "server/settings"
	"server/torr"
)

func recent(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	var rows []config.RecentItem
	var err error
	var personal *userProfile
	if c.GetHeader("X-Flow-Profile") == "1" {
		profileMu.Lock()
		personal, err = loadProfile(c)
		profileMu.Unlock()
		if err == nil {
			rows = personal.Recent
			personal.Viewed, err = personalViews(c, personal.Viewed)
		}
	} else {
		rows, err = config.ListRecent()
	}
	if err != nil {
		abortWithErrorCode(c, 500, "RECENT_HISTORY_UNAVAILABLE", err, 1)
		return
	}
	type recentCandidate struct {
		row    config.RecentItem
		file   string
		title  string
		poster string
	}
	candidates := make([]recentCandidate, 0, len(rows))
	hashes := make([]string, 0, len(rows))
	for _, row := range rows {
		torrent := torr.GetTorrentInfo(row.Hash)
		if torrent == nil {
			continue
		}
		file := torrent.SubtitleVideoPath(row.FileIndex)
		if file == "" {
			continue
		}
		summary := torrent.LibrarySummary()
		candidates = append(candidates, recentCandidate{
			row:   row,
			file:  file,
			title: summary.Title, poster: summary.Poster,
		})
		hashes = append(hashes, row.Hash)
	}
	type viewedLookupKey struct {
		hash  string
		index int
	}
	viewedByHash := map[string][]*config.Viewed{}
	if personal != nil {
		for _, v := range personal.Viewed {
			if v == nil {
				continue
			}
			viewedByHash[v.Hash] = append(viewedByHash[v.Hash], v)
		}
	} else {
		viewedByHash = config.ListViewedBatch(hashes)
	}
	viewedIndex := make(map[viewedLookupKey]*config.Viewed)
	for h, entries := range viewedByHash {
		for _, v := range entries {
			if v != nil {
				viewedIndex[viewedLookupKey{hash: h, index: v.FileIndex}] = v
			}
		}
	}
	items := make([]gin.H, 0, len(candidates))
	for _, cand := range candidates {
		item := gin.H{
			"hash":           cand.row.Hash,
			"file_index":     cand.row.FileIndex,
			"last_opened_at": cand.row.LastOpenedAt,
			"file_path":      cand.file,
			"title":          cand.title, "poster": cand.poster,
		}
		if viewed, ok := viewedIndex[viewedLookupKey{hash: cand.row.Hash, index: cand.row.FileIndex}]; ok {
			item["viewed"] = viewed
		}
		items = append(items, item)
	}
	c.JSON(200, gin.H{"schema_version": 1, "enabled": config.CurrentFlow().RecentPlaybackHistory, "read_only": config.ReadOnly, "items": items})
}
func recentControl(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4096)
	var request struct {
		Action string `json:"action"`
		Hash   string `json:"hash"`
		Index  int    `json:"file_index"`
	}
	if c.ShouldBindJSON(&request) != nil || request.Action != "clear" && request.Action != "remove" || request.Action == "remove" && (request.Hash == "" || request.Index < 1) {
		abortWithErrorCode(c, 400, "INVALID_RECENT_ACTION", errors.New("invalid history action"), 1)
		return
	}
	if config.ReadOnly {
		abortWithErrorCode(c, 403, "READ_ONLY", errors.New("database is read-only"), 1)
		return
	}
	if c.GetHeader("X-Flow-Profile") == "1" {
		profileHistory(c, request.Hash, request.Index, request.Action == "clear")
		return
	}
	if err := config.RemoveRecent(request.Hash, request.Index, request.Action == "clear"); err != nil {
		abortWithErrorCode(c, 500, "RECENT_HISTORY_UNAVAILABLE", err, 1)
		return
	}
	c.JSON(200, gin.H{"schema_version": 1, "ok": true})
}
