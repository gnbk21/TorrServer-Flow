package api

import (
	"fmt"
	"github.com/gin-gonic/gin"
	"math"
	"net/http"
	"server/remux"
	sets "server/settings"
	"server/torr"
	"strconv"
	"strings"
)

const segmentSeconds = 6

func adaptivePart(name string, duration float64) (playlist string, height, segment int, valid bool) {
	if !(duration > 0 && duration <= 86400) {
		return
	}
	if name == "master.m3u8" {
		return "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2100000\n480.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=4700000\n720.m3u8\n", 0, 0, true
	}
	count := int(math.Ceil(duration / segmentSeconds))
	for _, h := range []int{480, 720} {
		if name == strconv.Itoa(h)+".m3u8" {
			var b strings.Builder
			b.WriteString("#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:6\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXT-X-MEDIA-SEQUENCE:0\n")
			for n := 0; n < count; n++ {
				fmt.Fprintf(&b, "#EXTINF:%.6f,\n%d-%d.ts\n", min(6.0, duration-float64(n*segmentSeconds)), h, n)
			}
			return b.String() + "#EXT-X-ENDLIST\n", 0, 0, true
		}
		var n int
		if _, err := fmt.Sscanf(name, strconv.Itoa(h)+"-%d.ts", &n); err == nil && n >= 0 && n < count && name == fmt.Sprintf("%d-%d.ts", h, n) {
			return "", h, n, true
		}
	}
	return
}

// Authenticated dashboard only. Each segment is re-authorized. Never relay an
// arbitrary source or place a private loopback capability in a manifest.
func adaptiveVideo(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	c.Header("X-Content-Type-Options", "nosniff")
	if c.GetHeader("Sec-Fetch-Site") == "cross-site" {
		c.AbortWithStatus(403)
		return
	}
	hash, err := torr.ParseLookupHash(c.Param("hash"))
	index, e := strconv.Atoi(c.Param("index"))
	if err != nil || hash.IsZero() || e != nil || index < 1 || !remux.Available() {
		c.AbortWithStatus(404)
		return
	}
	tor := torr.GetTorrentInfo(hash.HexString())
	info, ok := tor.CachedMediaInfo(index)
	if !ok || info.Truncated {
		c.AbortWithStatus(409)
		return
	}
	video := false
	for _, tr := range info.Tracks {
		if tr.Type == "video" {
			if tr.HDR != "" || tr.BitDepth > 8 || tr.Width > 4096 || tr.Height > 2160 {
				c.AbortWithStatus(415)
				return
			}
			video = true
		}
	}
	list, height, segment, ok := adaptivePart(c.Param("part"), info.Duration)
	if !video || !ok {
		c.AbortWithStatus(404)
		return
	}
	if list != "" {
		c.Data(200, "application/vnd.apple.mpegurl", []byte(list))
		return
	}
	input := torr.InternalMediaURL(sets.LoopbackBaseURL()+"/play/"+hash.HexString()+"/"+strconv.Itoa(index), false)
	start := segment * segmentSeconds
	data, err := remux.AdaptiveSegment(c.Request.Context(), input, height, start, min(6.0, info.Duration-float64(start)))
	if err != nil {
		if err == remux.ErrBusy {
			c.Header("Retry-After", "2")
			c.AbortWithStatus(http.StatusServiceUnavailable)
		} else {
			c.AbortWithStatus(502)
		}
		return
	}
	c.Data(200, "video/mp2t", data)
}
