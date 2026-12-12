package api

import (
	"github.com/gin-gonic/gin"
	"net/http"
	"server/flow"
	"server/remux"
	sets "server/settings"
	"server/torr"
	"strconv"
)

func synchronizeCaptions(c *gin.Context) {
	var in struct {
		Hash                string
		Index, Audio, Start int
		Cues                [][2]float64
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 64<<10)
	if c.ShouldBindJSON(&in) != nil || len(in.Cues) > 600 || in.Audio < 0 || in.Audio > 31 || in.Start < 0 || in.Start > 86400 || in.Index < 1 {
		c.AbortWithStatus(400)
		return
	}
	hash, ok := flow.NormalizeLookupInfoHash(in.Hash)
	if !ok {
		c.AbortWithStatus(400)
		return
	}
	tor := torr.GetTorrent(hash)
	if tor == nil || tor.SubtitleVideoPath(in.Index) == "" {
		c.AbortWithStatus(404)
		return
	}
	input := torr.InternalMediaURL(sets.LoopbackBaseURL()+"/play/"+tor.Hash().HexString()+"/"+strconv.Itoa(in.Index), false)
	delay, ok, score, err := remux.AnalyzeAlignment(c.Request.Context(), input, in.Audio, in.Start, in.Cues)
	if err != nil {
		c.AbortWithStatusJSON(503, gin.H{"error": "Audio sample unavailable"})
		return
	}
	c.JSON(200, gin.H{"matched": ok, "delay": delay, "correlation": score})
}
