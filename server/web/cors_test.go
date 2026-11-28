package web

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-contrib/cors"
	"github.com/gin-contrib/location/v2"
	"github.com/gin-gonic/gin"

	"server/settings"
	"server/web/api"
	"server/web/auth"
)

func headerContainsToken(headerVal, want string) bool {
	for _, part := range strings.Split(headerVal, ",") {
		if strings.EqualFold(strings.TrimSpace(part), want) {
			return true
		}
	}
	return false
}

func newTestBrowserPlaybackRouter() *gin.Engine {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(auth.PreserveRejectedBody(), gin.Recovery(), api.ManagementPolicy(), cors.New(corsConfig()), location.Default())
	auth.SetupAuth(r)
	r.Use(api.PlaybackPolicy())

	payload := []byte("0123456789")
	serveRange := func(c *gin.Context) {
		http.ServeContent(c.Writer, c.Request, "video.mp4", time.Unix(0, 0), bytes.NewReader(payload))
	}
	r.GET("/flow/play/:token/media.mp4", serveRange)
	r.GET("/play/:hash/:id", serveRange)
	r.POST("/settings", func(c *gin.Context) { c.Status(http.StatusOK) })
	return r
}

func TestBrowserRangePreflightAndProtectedPolicy(t *testing.T) {
	settings.Path = t.TempDir()
	settings.InitSets(false, false, false)
	t.Cleanup(settings.CloseDB)

	sets := settings.BTsets()
	sets.Flow.RequirePlaybackToken = true
	sets.Flow.ManagementOrigins = "http://localhost:8090"
	settings.StoreBTsets(sets)

	router := newTestBrowserPlaybackRouter()

	// 1. Cross-origin Range preflight must succeed with Range allowed and range headers exposed.
	for _, target := range []string{"/flow/play/cap-token/media.mp4", "/play/0123456789abcdef0123456789abcdef01234567/1"} {
		req := httptest.NewRequest(http.MethodOptions, "http://127.0.0.1:8090"+target, nil)
		req.Header.Set("Origin", "https://player.example")
		req.Header.Set("Access-Control-Request-Method", http.MethodGet)
		req.Header.Set("Access-Control-Request-Headers", "range")
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		if rec.Code != http.StatusNoContent && rec.Code != http.StatusOK {
			t.Fatalf("OPTIONS %s status = %d, body = %s", target, rec.Code, rec.Body.String())
		}
		if allowHeaders := rec.Header().Get("Access-Control-Allow-Headers"); !headerContainsToken(allowHeaders, "Range") {
			t.Fatalf("OPTIONS %s missing Range in Access-Control-Allow-Headers: %q", target, allowHeaders)
		}
	}

	// 2. Actual ranged GET on capability path returns 206 with exposed range headers.
	rangeReq := httptest.NewRequest(http.MethodGet, "http://127.0.0.1:8090/flow/play/cap-token/media.mp4", nil)
	rangeReq.Header.Set("Origin", "https://player.example")
	rangeReq.Header.Set("Range", "bytes=0-3")
	rangeRec := httptest.NewRecorder()
	router.ServeHTTP(rangeRec, rangeReq)

	if rangeRec.Code != http.StatusPartialContent {
		t.Fatalf("ranged GET status = %d, want 206; body = %s", rangeRec.Code, rangeRec.Body.String())
	}
	if got := rangeRec.Body.String(); got != "0123" {
		t.Fatalf("ranged GET body = %q, want %q", got, "0123")
	}
	if cr := rangeRec.Header().Get("Content-Range"); cr != "bytes 0-3/10" {
		t.Fatalf("Content-Range = %q, want bytes 0-3/10", cr)
	}
	if acao := rangeRec.Header().Get("Access-Control-Allow-Origin"); acao == "" {
		t.Fatal("missing Access-Control-Allow-Origin on 206 response")
	}
	if expose := rangeRec.Header().Get("Access-Control-Expose-Headers"); !headerContainsToken(expose, "Content-Range") ||
		!headerContainsToken(expose, "Accept-Ranges") ||
		!headerContainsToken(expose, "Content-Length") {
		t.Fatalf("206 GET missing range headers in Access-Control-Expose-Headers: %q", expose)
	}

	// 3. Unauthenticated legacy /play GET must still be blocked by PlaybackPolicy when RequirePlaybackToken=true.
	legacyReq := httptest.NewRequest(http.MethodGet, "http://127.0.0.1:8090/play/0123456789abcdef0123456789abcdef01234567/1", nil)
	legacyReq.Header.Set("Origin", "https://player.example")
	legacyReq.Header.Set("Range", "bytes=0-3")
	legacyRec := httptest.NewRecorder()
	router.ServeHTTP(legacyRec, legacyReq)

	if legacyRec.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated protected /play status = %d, want 401", legacyRec.Code)
	}

	// 4. Restricted management origin policy must reject unapproved Origin even on OPTIONS preflight.
	mgmtReq := httptest.NewRequest(http.MethodOptions, "http://127.0.0.1:8090/settings", nil)
	mgmtReq.Header.Set("Origin", "https://evil.example")
	mgmtReq.Header.Set("Access-Control-Request-Method", http.MethodPost)
	mgmtReq.Header.Set("Access-Control-Request-Headers", "range")
	mgmtRec := httptest.NewRecorder()
	router.ServeHTTP(mgmtRec, mgmtReq)

	if mgmtRec.Code != http.StatusForbidden {
		t.Fatalf("disallowed management OPTIONS status = %d, want 403", mgmtRec.Code)
	}
}
