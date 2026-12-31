package api

import (
	"bytes"
	"github.com/gin-gonic/gin"
	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp"
	"image"
	"image/jpeg"
	_ "image/png"
	"io"
	"net/http"
	"server/flow"
	"server/netpolicy"
	"server/torr"
	"strings"
	"sync"
	"time"
)

// Never proxy a URL supplied by the caller, or forward device credentials.
type thumbnail struct {
	data  []byte
	until time.Time
}

var posters = struct {
	sync.Mutex
	rows map[string]thumbnail
}{rows: map[string]thumbnail{}}
var artSlots = make(chan struct{}, 2)

func thumbnailJPEG(raw []byte) []byte {
	cfg, _, err := image.DecodeConfig(bytes.NewReader(raw))
	if err != nil || cfg.Width < 1 || cfg.Height < 1 || int64(cfg.Width) > 12000000/int64(cfg.Height) {
		return nil
	}
	img, _, err := image.Decode(bytes.NewReader(raw))
	if err != nil {
		return nil
	}
	w := min(cfg.Width, 192)
	h := min(288, max(1, w*cfg.Height/cfg.Width))
	w = min(w, max(1, h*cfg.Width/cfg.Height))
	dst := image.NewRGBA(image.Rect(0, 0, w, h))
	draw.ApproxBiLinear.Scale(dst, dst.Bounds(), img, img.Bounds(), draw.Src, nil)
	var out bytes.Buffer
	if jpeg.Encode(&out, dst, &jpeg.Options{Quality: 85}) != nil {
		return nil
	}
	return out.Bytes()
}
func getThumbnail(c *gin.Context, url string) []byte {
	client, err := netpolicy.FetchClient(url, false, 4*time.Second)
	if err != nil {
		return nil
	}
	defer client.CloseIdleConnections()
	req, err := http.NewRequestWithContext(c.Request.Context(), "GET", url, nil)
	if err != nil {
		return nil
	}
	res, err := client.Do(req)
	if err != nil {
		return nil
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, (3<<20)+1))
	if err != nil || len(data) > 3<<20 {
		return nil
	}
	return thumbnailJPEG(data)
}
func deviceArt(c *gin.Context) {
	hash, ok := flow.NormalizeLookupInfoHash(c.Query("hash"))
	if !ok {
		failure(c, 400, "invalid_request")
		return
	}
	t := torr.GetTorrentInfo(hash)
	if t == nil {
		c.Status(404)
		return
	}
	url := t.LibrarySummary().Poster
	if len(url) > 2048 || !strings.HasPrefix(url, "https://") {
		c.Status(404)
		return
	}
	posters.Lock()
	v, found := posters.rows[url]
	posters.Unlock()
	if !found || !time.Now().Before(v.until) {
		select {
		case artSlots <- struct{}{}:
			defer func() { <-artSlots }()
		default:
			c.Status(429)
			return
		}
		v.data = getThumbnail(c, url)
		if c.Request.Context().Err() != nil {
			return
		}
		life := 30 * time.Minute
		if len(v.data) == 0 {
			life = time.Minute
		}
		v.until = time.Now().Add(life)
		posters.Lock()
		if len(posters.rows) >= 192 {
			for key := range posters.rows {
				delete(posters.rows, key)
				break
			}
		}
		posters.rows[url] = v
		posters.Unlock()
	}
	if len(v.data) == 0 {
		c.Status(404)
		return
	}
	if c.Request.Context().Err() == nil {
		c.Data(200, "image/jpeg", v.data)
	}
}
