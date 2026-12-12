package msx

import (
	"context"
	"encoding/json"
	"github.com/gin-gonic/gin"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"server/settings"
	"strings"
	"sync"
	"testing"
	"time"
)

type trackedBody struct {
	io.Reader
	closed bool
}

func TestInvalidDirectoryPreservesExistingFilesEntry(t *testing.T) {
	gin.SetMode(gin.TestMode)
	previousPath, previousAuth := settings.Path, settings.HttpAuth
	settings.Path, settings.HttpAuth = t.TempDir(), false
	t.Cleanup(func() { settings.Path, settings.HttpAuth = previousPath, previousAuth })
	existing := filepath.Join(settings.Path, files)
	if err := os.WriteFile(existing, []byte("retained"), 0600); err != nil {
		t.Fatal(err)
	}
	router := gin.New()
	SetupRoute(router)
	for _, target := range []string{filepath.Join(settings.Path, "missing"), existing} {
		body, _ := json.Marshal(target)
		request := httptest.NewRequest(http.MethodPost, "/files", strings.NewReader(string(body)))
		request.Header.Set("Content-Type", "application/json")
		response := httptest.NewRecorder()
		router.ServeHTTP(response, request)
		if response.Code != http.StatusBadRequest {
			t.Fatalf("invalid target accepted: %d", response.Code)
		}
		if got, err := os.ReadFile(existing); err != nil || string(got) != "retained" {
			t.Fatalf("existing entry lost: %q %v", got, err)
		}
	}
}

func (b *trackedBody) Close() error { b.closed = true; return nil }

func TestResponseBodyClosesAfterForwarding(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ctx, _ := gin.CreateTestContext(httptest.NewRecorder())
	body := &trackedBody{Reader: strings.NewReader("response")}
	rsp(ctx, &http.Response{StatusCode: 200, Body: body, Header: http.Header{}, ContentLength: 8}, nil)
	if !body.closed {
		t.Fatal("upstream body leaked")
	}
}

func TestProxyCancellationAndRedirectGuard(t *testing.T) {
	previous := settings.BTsets()
	config := settings.NewDefaultConfig()
	config.Flow.MSXAllowLAN = true
	settings.StoreBTsets(config)
	t.Cleanup(func() { settings.StoreBTsets(previous) })
	started := make(chan struct{})
	cancelled := make(chan struct{})
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/redirect" {
			http.Redirect(w, r, "http://169.254.169.254/", 302)
			return
		}
		close(started)
		<-r.Context().Done()
		close(cancelled)
	}))
	defer upstream.Close()
	t.Setenv("FLOW_ALLOWED_LAN_ORIGINS", upstream.URL)
	ctx, _ := gin.CreateTestContext(httptest.NewRecorder())
	requestCtx, cancel := context.WithCancel(context.Background())
	ctx.Request = httptest.NewRequest(http.MethodGet, "/msx/proxy", nil).WithContext(requestCtx)
	done := make(chan error, 1)
	go func() {
		response, err := remote(ctx, http.MethodGet, upstream.URL, nil)
		if response != nil {
			response.Body.Close()
		}
		done <- err
	}()
	select {
	case <-started:
	case <-time.After(time.Second):
		t.Fatal("request never started")
	}
	cancel()
	select {
	case err := <-done:
		if err == nil {
			t.Fatal("cancelled request succeeded")
		}
	case <-time.After(time.Second):
		t.Fatal("request ignored cancellation")
	}
	select {
	case <-cancelled:
	case <-time.After(time.Second):
		t.Fatal("upstream connection remained open")
	}
	ctx.Request = httptest.NewRequest(http.MethodGet, "/msx/proxy", nil)
	response, err := remote(ctx, http.MethodGet, upstream.URL+"/redirect", nil)
	if response != nil {
		response.Body.Close()
	}
	if err == nil {
		t.Fatal("redirect bypassed destination policy")
	}
}

func TestLauncherConcurrentReadsAndWrites(t *testing.T) {
	gin.SetMode(gin.TestMode)
	previous := settings.HttpAuth
	settings.HttpAuth = false
	t.Cleanup(func() { settings.HttpAuth = previous })
	router := gin.New()
	SetupRoute(router)
	var workers sync.WaitGroup
	for i := 0; i < 40; i++ {
		workers.Add(1)
		go func() {
			defer workers.Done()
			for _, method := range []string{http.MethodPost, http.MethodGet} {
				request := httptest.NewRequest(method, "/msx/start.json", strings.NewReader(`"menu:test"`))
				request.Header.Set("Content-Type", "application/json")
				response := httptest.NewRecorder()
				router.ServeHTTP(response, request)
				if response.Code != http.StatusOK {
					t.Errorf("launcher status %d", response.Code)
				}
			}
		}()
	}
	workers.Wait()
}

func TestHostSelectedShareOnly(t *testing.T) {
	root := t.TempDir()
	t.Setenv("FLOW_MSX_MEDIA_ROOT", root)
	if err := os.WriteFile(filepath.Join(root, "sample.txt"), []byte("selected"), 0600); err != nil {
		t.Fatal(err)
	}
	previous := settings.HttpAuth
	settings.HttpAuth = false
	t.Cleanup(func() { settings.HttpAuth = previous })
	router := gin.New()
	SetupRoute(router)
	for _, method := range []string{"GET", "POST", "GET"} {
		path := "/files/sample.txt"
		if method == "POST" {
			path = "/files"
		}
		w := httptest.NewRecorder()
		router.ServeHTTP(w, httptest.NewRequest(method, path, strings.NewReader(`"another-folder"`)))
		if method == "POST" {
			if w.Code != 400 {
				t.Fatal(w.Code)
			}
		} else if w.Code != 200 || w.Body.String() != "selected" {
			t.Fatal(w.Code)
		}
	}
}
