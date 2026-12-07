package api

import (
	"bufio"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	sets "server/settings"
	"server/web/auth"
)

func TestFlowEventsSSEStreamAndCancellation(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.GET("/flow/events", auth.CheckAuth(), flowEvents)

	oldAuth := sets.HttpAuth
	sets.HttpAuth = true
	t.Cleanup(func() { sets.HttpAuth = oldAuth })

	unauthReq := httptest.NewRequest(http.MethodGet, "/flow/events", nil)
	unauthRec := httptest.NewRecorder()
	router.ServeHTTP(unauthRec, unauthReq)
	if unauthRec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 when auth required, got %d", unauthRec.Code)
	}

	sets.HttpAuth = false
	server := httptest.NewServer(router)
	t.Cleanup(server.Close)

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, server.URL+"/flow/events?hashes=0123456789abcdef0123456789abcdef01234567,invalid", nil)
	if err != nil {
		t.Fatal(err)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d", resp.StatusCode)
	}
	if ct := resp.Header.Get("Content-Type"); !strings.HasPrefix(ct, "text/event-stream") {
		t.Fatalf("unexpected Content-Type %q", ct)
	}
	if resp.Header.Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("missing nosniff header")
	}

	reader := bufio.NewReader(resp.Body)
	var eventName, dataLine string
	for i := 0; i < 4; i++ {
		line, err := reader.ReadString('\n')
		if err != nil {
			t.Fatalf("reading SSE frame: %v", err)
		}
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "event:") {
			eventName = strings.TrimSpace(strings.TrimPrefix(line, "event:"))
		} else if strings.HasPrefix(line, "data:") {
			dataLine = strings.TrimSpace(strings.TrimPrefix(line, "data:"))
			break
		}
	}
	if eventName != "snapshot" || dataLine == "" {
		t.Fatalf("expected snapshot event frame, got event=%q data=%q", eventName, dataLine)
	}
	var payload flowEventSnapshot
	if err := json.Unmarshal([]byte(dataLine), &payload); err != nil {
		t.Fatalf("unmarshal snapshot: %v", err)
	}
	if payload.SampledAt == "" || payload.Tray.ServerState == "" {
		t.Fatalf("incomplete snapshot payload: %+v", payload)
	}
	cancel()
}
