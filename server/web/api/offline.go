package api

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"github.com/gin-gonic/gin"
	"net/http"
	"server/flow"
	sets "server/settings"
	"server/torr"
	"strconv"
)

var offlineSlots = make(chan struct{}, 2)

func companionOffline(c *gin.Context) {
	if !c.GetBool("offline") || c.GetString("deviceID") == "" || sets.ReadOnly {
		failure(c, 403, "forbidden")
		return
	}
	f, ok := canonicalFile(c, queryFile(c))
	if !ok {
		return
	}
	t := torr.GetTorrentInfo(f.Hash)
	if t == nil {
		failure(c, 404, "not_found")
		return
	}
	var length int64
	var name string
	for _, v := range t.LibraryFiles() {
		if v.ID == f.Index {
			length = v.Length
			name = v.Path
			break
		}
	}
	if length <= 0 || (sets.MaxSize > 0 && length > int64(sets.MaxSize)) {
		failure(c, 403, "unavailable")
		return
	}
	if !c.Request.URL.Query().Has("offset") {
		track, caption, timing := deviceCaptionSnapshot(c, f.Key())
		if c.IsAborted() {
			return
		}
		if track > 0 {
			candidate, ok := t.SelectedSubtitle(f.Index, track)
			if !ok || candidate.Embedded {
				track = 0
			}
		}
		if c.Query("caption") == "1" {
			if track > 0 {
				active := torr.GetTorrent(f.Hash)
				if active == nil {
					failure(c, 404, "not_found")
					return
				}
				data, candidate, err := active.SubtitleBytes(c.Request.Context(), f.Index, track)
				if err == nil {
					caption, err = flow.SubtitleWebVTTContext(c.Request.Context(), data, "."+candidate.Format)
				}
				if err != nil {
					failure(c, 503, "caption_unavailable")
					return
				}
			}
			if len(caption) == 0 || len(caption) > 4<<20 {
				failure(c, 404, "caption_unavailable")
				return
			}
			if c.Request.Context().Err() != nil {
				return
			}
			if timing.Score != 0 {
				timing.At = 0
			}
			c.Header("X-Flow-Caption-From-Ms", strconv.FormatInt(int64(timing.At*1000+.5), 10))
			c.Header("X-Flow-Caption-Delay-Ms", strconv.FormatInt(int64(timing.Delay*1000), 10))
			digest := sha256.Sum256(caption)
			c.Header("X-Flow-SHA256", hex.EncodeToString(digest[:]))
			c.Header("X-Flow-File", f.Key())
			c.Header("X-Content-Type-Options", "nosniff")
			c.Data(200, "text/vtt; charset=utf-8", caption)
			return
		}
		c.JSON(200, gin.H{"hash": f.Hash, "index": f.Index, "path": name, "length": length, "chunk": torr.OfflineChunk, "caption": len(caption) > 0 || track > 0})
		return
	}
	off, err := strconv.ParseInt(c.Query("offset"), 10, 64)
	if err != nil || off < 0 || off >= length || off%torr.OfflineChunk != 0 || c.Query("length") != strconv.FormatInt(length, 10) {
		failure(c, 416, "invalid_range")
		return
	}
	select {
	case offlineSlots <- struct{}{}:
		defer func() { <-offlineSlots }()
	default:
		failure(c, 429, "busy")
		return
	}
	ctx := c.Request.Context()
	data, err := torr.GetTorrent(f.Hash).OfflineRange(ctx, f.Index, off, length, "offline-"+c.GetString("deviceID"))
	if err != nil || ctx.Err() != nil {
		failure(c, 503, "unavailable")
		return
	}
	digest := sha256.Sum256(data)
	c.Header("X-Flow-SHA256", hex.EncodeToString(digest[:]))
	c.Header("X-Flow-File", f.Key())
	c.Header("Content-Range", fmt.Sprintf("bytes %d-%d/%d", off, off+int64(len(data))-1, length))
	c.Data(http.StatusPartialContent, "application/octet-stream", data)
}
