package api

import (
	"encoding/json"
	"github.com/gin-gonic/gin"
	"net/http"
	"os"
	"path"
	ct "server/continuity"
	"server/flow"
	"server/torr"
	"strconv"
	"strings"
)

func playableFile(file string) bool {
	switch strings.ToLower(path.Ext(file)) {
	case ".mp4", ".mkv", ".avi", ".webm", ".mov", ".m4v", ".wmv", ".flv", ".ts", ".m2ts", ".mpg", ".mpeg", ".vob", ".ogv", ".3gp", ".divx", ".m2t", ".mts", ".asf", ".rmvb":
		return true
	}
	return false
}

type queueEntry struct {
	ct.File
	Title string `json:"title"`
}

func deviceQueue(c *gin.Context) {
	withProfile(c, false, func(p *userProfile) bool {
		var shelf struct {
			Queue []queueEntry `json:"queue"`
		}
		if len(p.Library) > 0 && json.Unmarshal(p.Library, &shelf) != nil {
			failure(c, 503, "unavailable")
			return false
		}
		rows := []queueEntry{}
		for _, v := range shelf.Queue {
			if !captionFileKey.MatchString(v.Key()) {
				continue
			}
			rows = append(rows, v)
		}
		paged(c, rows)
		return false
	})
}
func nextFile(c *gin.Context) {
	f, ok := canonicalFile(c, queryFile(c))
	if !ok {
		return
	}
	t := torr.GetTorrentInfo(f.Hash)
	if t == nil {
		failure(c, 404, "not_found")
		return
	}
	next, ok := flow.ConfidentNextEpisode(t.LibraryFiles(), f.Index)
	if !ok {
		c.Status(http.StatusNoContent)
		return
	}
	row := gin.H{"hash": f.Hash, "index": next.ID, "path": next.Path}
	if tracked() {
		marks, _, e := journal(c).Snapshot()
		if e != nil {
			failure(c, 503, "unavailable")
			return
		}
		row["progress"] = marks[(ct.File{Hash: f.Hash, Index: next.ID}).Key()].Bookmark
	}
	c.JSON(200, row)
}

// Only the approved device playback route can inherit the owner's saved
// track. Public file links do not confer access to other profile choices.
func deviceCaption(c *gin.Context, key string) (int, []byte) {
	id, data, _ := deviceCaptionSnapshot(c, key)
	return id, data
}

// Read the selected track and its matching marker under the same profile lock.
func deviceCaptionSnapshot(c *gin.Context, key string) (int, []byte, cueOffset) {
	var timing cueOffset
	var id int
	var data []byte
	withProfile(c, false, func(p *userProfile) bool {
		var shelf struct {
			Subtitles map[string]int       `json:"subtitles"`
			Timing    map[string]cueOffset `json:"timing"`
		}
		if json.Unmarshal(p.Library, &shelf) == nil {
			if v, exists := shelf.Subtitles[key]; exists {
				id = max(0, v)
				timing = shelf.Timing[key+":"+strconv.Itoa(id)+":0"]
				return false
			}
		}
		if v, found := p.CaptionChoices[key]; found && choiceID.MatchString(v.ID) && v.Size > 0 && v.Size <= 4<<20 {
			if b, e := os.ReadFile(profilePath(c) + ".caption-" + v.ID); e == nil && len(b) == v.Size && flow.ValidateSubtitleContext(c.Request.Context(), b, ".vtt") == nil {
				data = b
				timing = shelf.Timing[savedTimingKey(key, v.ID, b)]
			}
		}
		return false
	})
	return id, data, timing
}
