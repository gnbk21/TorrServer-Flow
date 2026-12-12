package api

import (
	"context"
	"github.com/gin-gonic/gin"
	"net/http/httptest"
	"server/flow"
	sets "server/settings"
	"server/torr"
	"strings"
	"testing"
	"time"
)

func TestIndividualRevocation(t *testing.T) {
	r := handoffRegistry{items: map[string]*grantState{}}
	for _, id := range []string{"one", "two"} {
		if err := r.issue("a", handoff{ID: id, Expires: time.Now().Add(time.Hour)}); err != nil {
			t.Fatal(err)
		}
		defer r.revoke("a", id)
	}
	claim := flow.PlaybackClaim{Viewer: "a", Grant: "one"}
	ctx, ok := r.use(claim, true)
	if !ok || len(r.list("b")) != 0 || r.revoke("b", "one") {
		t.Fatal("incorrect ownership")
	}
	if !r.revoke("a", "one") || ctx.Err() == nil {
		t.Fatal("stream not cancelled")
	}
	if _, ok := r.use(claim, false); ok {
		t.Fatal("revoked grant accepted")
	}
	claim.Grant = "two"
	if _, ok := r.use(claim, false); !ok {
		t.Fatal("unrelated link revoked")
	}
}
func TestWebSourceAndHostControls(t *testing.T) {
	if _, err := torr.ParseWebSource(context.Background(), "file:///fixture.torrent"); err == nil || !strings.Contains(err.Error(), "upload") {
		t.Fatal("server path accepted")
	}
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest("POST", "/settings", nil)
	if localManager(c) {
		t.Fatal("external manager")
	}
	c.Request.RemoteAddr = "127.0.0.1:1234"
	if !localManager(c) {
		t.Fatal("local manager")
	}
	c.Request.Header.Set("X-Forwarded-For", "192.0.2.1")
	if localManager(c) {
		t.Fatal("forwarded manager")
	}
}

func TestSensitiveSettingsGuard(t *testing.T) {
	current := sets.NewDefaultConfig()
	next := sets.CloneSettings(current)
	if hostSettingsChanged(current, next) {
		t.Fatal("unchanged values rejected")
	}
	next.TorrentsSavePath = "fixture"
	if !hostSettingsChanged(current, next) {
		t.Fatal("change of host disk root accepted")
	}
	next = sets.CloneSettings(current)
	next.TMDBSettings.APIURL = "https://fixture.invalid"
	if !hostSettingsChanged(current, next) {
		t.Fatal("change of provider accepted")
	}
}
