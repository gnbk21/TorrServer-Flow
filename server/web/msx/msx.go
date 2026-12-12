package msx

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"server/log"
	"server/netpolicy"
	"strconv"
	"strings"
	"sync"
	"time"

	"server/settings"
	"server/torr"
	"server/utils"
	"server/version"
	"server/web/auth"

	"github.com/gin-gonic/gin"
)

const base, files = "tsmsx.yourok.ru", "media"

var param = "menu:request:interaction:{SERVER}@{PREFIX}" + base + "/start.html"
var paramMu sync.RWMutex

func remote(c *gin.Context, method, target string, body io.Reader) (*http.Response, error) {
	allowLAN := settings.CurrentFlow().MSXAllowLAN && netpolicy.LANApproved(target)
	req, err := http.NewRequestWithContext(c.Request.Context(), method, target, body)
	if err != nil {
		return nil, errors.New("invalid remote request")
	}
	if err = netpolicy.ValidateDestination(req.URL, allowLAN); err != nil {
		return nil, err
	}
	var headers []string
	if c.Request.URL.Path == "/msx/proxy" {
		if method != http.MethodGet && method != http.MethodHead && method != http.MethodPost {
			return nil, errors.New("unsupported proxy method")
		}
		headers = c.QueryArray("header")
	}
	for _, header := range headers {
		pair := strings.SplitN(header, ":", 2)
		if len(pair) == 2 {
			switch http.CanonicalHeaderKey(pair[0]) {
			case "Accept", "Accept-Language", "Content-Type", "Range":
				req.Header.Add(pair[0], pair[1])
			default:
				return nil, errors.New("unsupported proxy header")
			}
		}
	}
	client, err := netpolicy.FetchClient(target, allowLAN, 20*time.Second)
	if err != nil {
		return nil, err
	}
	defer client.CloseIdleConnections()
	guard := client.CheckRedirect
	client.CheckRedirect = func(next *http.Request, via []*http.Request) error {
		if !strings.EqualFold(req.URL.Host, next.URL.Host) || req.URL.Scheme != next.URL.Scheme {
			return errors.New("cross-origin proxy redirect denied")
		}
		return guard(next, via)
	}
	response, err := client.Do(req)
	if err != nil {
		return nil, errors.New(log.RedactSecrets(err.Error()))
	}
	return response, nil
}

func trn(h string) (st, sc string) {
	if h := torr.GetTorrent(h); h != nil {
		if h := h.Status(); h != nil && h.Stat < 5 {
			switch h.Stat {
			case 4:
				sc = "msx-red"
			case 3:
				sc = "msx-green"
			default:
				sc = "msx-yellow"
			}
			st = "{ico:north} " + strconv.Itoa(h.ActivePeers) + " / " + strconv.Itoa(h.TotalPeers) + " {ico:south} " + strconv.Itoa(h.ConnectedSeeders)
		}
	}
	return
}

func rsp(c *gin.Context, r *http.Response, e error) {
	if e != nil {
		c.AbortWithError(http.StatusInternalServerError, e)
	} else {
		defer r.Body.Close()
		c.DataFromReader(r.StatusCode, r.ContentLength, r.Header.Get("Content-Type"), r.Body, nil)
	}
}

func SetupRoute(r gin.IRouter) {
	authorized := r.Group("/", auth.CheckAuth())
	// MSX:
	authorized.GET("/msx/", func(c *gin.Context) {
		r, e := remote(c, http.MethodGet, "http://"+base, nil)
		rsp(c, r, e)
	})
	authorized.GET("/msx/start.json", func(c *gin.Context) {
		paramMu.RLock()
		parameter := param
		paramMu.RUnlock()
		c.JSON(http.StatusOK, map[string]any{
			"name":      "TorrServer",
			"version":   version.Version,
			"parameter": parameter,
			"launcher": map[string]any{
				"type":  "start",
				"image": utils.GetScheme(c) + "://" + c.Request.Host + "/logo.png",
			},
		})
	})
	authorized.POST("/msx/start.json", func(c *gin.Context) {
		var parameter string
		if e := c.ShouldBindJSON(&parameter); e != nil {
			c.AbortWithError(http.StatusBadRequest, e)
			return
		}
		if len(parameter) > 8192 {
			c.AbortWithStatus(http.StatusBadRequest)
			return
		}
		paramMu.Lock()
		param = parameter
		paramMu.Unlock()
	})
	authorized.GET("/msx/trn", func(c *gin.Context) {
		r := false
		if h := c.Query("hash"); h != "" {
			for _, t := range settings.ListTorrent() {
				if r = (t != nil && t.TorrentSpec != nil && t.TorrentSpec.InfoHash == h); r {
					break
				}
			}
		}
		c.JSON(http.StatusOK, r)
	})
	authorized.POST("/msx/trn", func(c *gin.Context) {
		var r struct {
			R struct {
				S int            `json:"status"`
				T string         `json:"text"`
				M string         `json:"message,omitempty"`
				D map[string]any `json:"data,omitempty"`
			} `json:"response"`
		}
		if j := struct{ Data string }{Data: c.Query("hash")}; j.Data != "" {
			st, sc := trn(j.Data)
			if sc != "" {
				sc = "{col:" + sc + "}"
			}
			r.R.S, r.R.D = http.StatusOK, map[string]any{"action": "player:label:position:{VALUE}{tb}{tb}" + sc + st}
		} else if e := c.BindJSON(&j); e != nil {
			r.R.S, r.R.M = http.StatusBadRequest, e.Error()
		} else if j.Data == "" {
			r.R.S, r.R.M = http.StatusBadRequest, "data is not set"
		} else {
			st, sc := trn(j.Data[strings.LastIndexByte(j.Data, ':')+1:])
			r.R.D = map[string]any{"stamp": st, "stampColor": sc}
			if sc != "" {
				r.R.D["live"] = map[string]any{
					"type": "airtime", "duration": 3000, "over": map[string]any{
						"action": "execute:" + utils.GetScheme(c) + "://" + c.Request.Host + c.Request.URL.Path, "data": j.Data,
					},
				}
			}
			r.R.S, r.R.D = http.StatusOK, map[string]any{"action": j.Data, "data": r.R.D}
		}
		r.R.T = http.StatusText(r.R.S)
		c.JSON(http.StatusOK, &r)
	})
	authorized.Any("/msx/proxy", func(c *gin.Context) {
		if u := c.Query("url"); u == "" {
			c.AbortWithStatus(http.StatusBadRequest)
		} else {
			r, e := remote(c, c.Request.Method, u, http.MaxBytesReader(c.Writer, c.Request.Body, 8<<20))
			rsp(c, r, e)
		}
	})
	authorized.GET("/msx/imdb/:id", func(c *gin.Context) {
		i, j := strings.TrimPrefix(c.Param("id"), "/"), false
		if j = strings.HasSuffix(i, ".json"); !j {
			i += ".json"
		}
		if r, e := remote(c, http.MethodGet, "https://v2.sg.media-imdb.com/suggestion/h/"+i, nil); e != nil || r.StatusCode != http.StatusOK || j {
			rsp(c, r, e)
		} else {
			defer r.Body.Close()
			var j struct {
				D []struct{ I struct{ ImageUrl string } }
			}
			if e = json.NewDecoder(io.LimitReader(r.Body, 2<<20)).Decode(&j); e != nil {
				c.AbortWithError(http.StatusInternalServerError, e)
			} else if len(j.D) == 0 || j.D[0].I.ImageUrl == "" {
				c.Status(http.StatusNotFound)
			} else {
				c.Redirect(http.StatusMovedPermanently, j.D[0].I.ImageUrl)
			}
		}
	})
	// Only the host chooses the media share. Keep the legacy URL without
	// accepting or replacing symlinks supplied by management clients.
	rootPath := os.Getenv("FLOW_MSX_MEDIA_ROOT")
	if !filepath.IsAbs(rootPath) || filepath.Dir(filepath.Clean(rootPath)) == filepath.Clean(rootPath) {
		rootPath = ""
	}
	authorized.GET("/files", func(c *gin.Context) { c.JSON(200, rootPath) })
	authorized.POST("/files", func(c *gin.Context) {
		c.AbortWithStatusJSON(400, gin.H{"error": "set FLOW_MSX_MEDIA_ROOT on the host and restart to share media"})
	})
	serve := func(c *gin.Context) {
		if rootPath == "" {
			c.AbortWithStatus(404)
			return
		}
		root, err := os.OpenRoot(rootPath)
		if err != nil {
			c.AbortWithStatus(404)
			return
		}
		defer root.Close()
		c.Header("X-Content-Type-Options", "nosniff")
		c.Header("Content-Security-Policy", "sandbox; default-src 'none'; media-src 'self'")
		http.StripPrefix("/files", http.FileServerFS(root.FS())).ServeHTTP(c.Writer, c.Request)
	}
	authorized.GET("/files/*path", serve)
	authorized.HEAD("/files/*path", serve)
}
