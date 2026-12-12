package api

import (
	"errors"
	"math"
	"net/http"
	"server/flow"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"

	"server/remux"
	sets "server/settings"
	"server/torr"
)

type remuxStatusResponse struct {
	Available bool `json:"available"`
}

func remuxStatus(c *gin.Context) {
	if c.Query("start") == "" {
		c.JSON(http.StatusOK, remuxStatusResponse{Available: remux.Available()})
		return
	}
	target, err := strconv.ParseFloat(c.Query("start"), 64)
	hash, ok := flow.NormalizeLookupInfoHash(c.Query("hash"))
	index, e := strconv.Atoi(c.Query("index"))
	if !ok || e != nil || index < 1 || err != nil || math.IsNaN(target) || target <= 0 || target > 86400 {
		c.AbortWithStatus(400)
		return
	}
	tor := torr.GetTorrent(hash)
	if tor == nil || tor.SubtitleVideoPath(index) == "" {
		c.AbortWithStatus(404)
		return
	}
	input := torr.InternalMediaURL(sets.LoopbackBaseURL()+"/play/"+tor.Hash().HexString()+"/"+strconv.Itoa(index), false)
	origin, err := remux.SeekOrigin(c.Request.Context(), input, target)
	if err != nil {
		abortWithErrorCode(c, 503, "REMUX_SEEK_UNAVAILABLE", err)
		return
	}
	c.JSON(200, gin.H{"available": remux.Available(), "origin": origin})
}

func wantsAudioRemux(c *gin.Context) bool {
	return strings.EqualFold(strings.TrimSpace(c.Query("remux")), "audio")
}

func serveAudioRemux(c *gin.Context, tor *torr.Torrent, fileID int) {
	if !remux.Available() {
		abortWithJSONError(c, http.StatusNotFound, errors.New("ffmpeg binary unavailable for audio remux"))
		return
	}
	audioTrack := 0
	if raw := strings.TrimSpace(c.Query("audio")); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < -1 || parsed > 31 {
			abortWithJSONError(c, http.StatusBadRequest, errors.New("invalid audio track index"))
			return
		}
		audioTrack = parsed
	}
	var startSeconds float64
	if raw := strings.TrimSpace(c.Query("start")); raw != "" {
		parsed, err := strconv.ParseFloat(raw, 64)
		if err != nil || math.IsNaN(parsed) || parsed < 0 || parsed > 86400 {
			abortWithJSONError(c, http.StatusBadRequest, errors.New("invalid start offset"))
			return
		}
		startSeconds = parsed
	}
	link := sets.LoopbackBaseURL() + "/play/" + tor.Hash().HexString() + "/" + strconv.Itoa(fileID)
	if ss := strings.TrimSpace(c.Query("ss")); ss != "" && isSafeSessionToken(ss) {
		link += "?ss=" + ss
	}
	inputURL := torr.InternalMediaURL(link, false)
	if c.Request.Method == http.MethodHead {
		c.Header("Content-Type", "video/mp4")
		c.Header("Cache-Control", "private, no-store")
		c.Header("X-Content-Type-Options", "nosniff")
		c.Status(http.StatusOK)
		return
	}
	if err := remux.StreamAudioRemux(c.Request.Context(), c.Writer, inputURL, audioTrack, startSeconds); err != nil {
		if errors.Is(err, remux.ErrBusy) {
			c.Header("Retry-After", "2")
			abortWithJSONError(c, http.StatusServiceUnavailable, err)
			return
		}
		if !c.Writer.Written() && c.Request.Context().Err() == nil {
			abortWithJSONError(c, http.StatusBadGateway, err)
		}
	}
}

func isSafeSessionToken(v string) bool {
	if len(v) == 0 || len(v) > 64 {
		return false
	}
	for i := 0; i < len(v); i++ {
		ch := v[i]
		isAlphaNum := (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9')
		if !isAlphaNum && ch != '-' && ch != '_' {
			return false
		}
	}
	return true
}
