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

func TestVideoGrantIntent(t *testing.T) {
	yes, no := true, false
	for _, kind := range []string{"phone", "player", "cast"} {
		if !renewableVideo(kind, nil) || !renewableVideo(kind, &yes) || renewableVideo(kind, &no) {
			t.Fatal(kind)
		}
	}
	for _, kind := range []string{"share", "", "other"} {
		if renewableVideo(kind, nil) || renewableVideo(kind, &yes) || renewableVideo(kind, &no) {
			t.Fatal(kind)
		}
	}
}

func TestLeaseBoundaries(t *testing.T) {
	r := handoffRegistry{items: map[string]*grantState{}}
	now := time.Now()
	for _, id := range []string{"rolling", "fixed"} {
		if err := r.issue("a", handoff{ID: id, Created: now, Renewable: id == "rolling", Expires: now.Add(time.Hour)}); err != nil {
			t.Fatal(err)
		}
		defer r.revoke("a", id)
	}
	if _, ok := r.extend("b", "rolling", now, false); ok {
		t.Fatal("foreign owner")
	}
	if _, ok := r.extend("a", "fixed", now.Add(time.Minute), true); ok {
		t.Fatal("fixed grant extended")
	}
	if _, ok := r.extend("a", "fixed", now.Add(time.Hour), false); ok {
		t.Fatal("revived expired grant")
	}
	if _, ok := r.extend("a", "fixed", now, false); !ok {
		t.Fatal("owner renewal rejected")
	}
	for m := 1; m <= 23*60; m += 15 {
		if _, ok := r.extend("a", "rolling", now.Add(time.Duration(m)*time.Minute), true); !ok {
			t.Fatal("interrupted", m)
		}
	}
	end, _ := r.extend("a", "rolling", now.Add(23*time.Hour), false)
	if !end.Equal(now.Add(24 * time.Hour)) {
		t.Fatal("absolute cap", end)
	}
	r.revoke("a", "rolling")
	if _, ok := r.extend("a", "rolling", now, false); ok {
		t.Fatal("revived revoked grant")
	}
}
func TestSeasonEditsAreScoped(t *testing.T) {
	p := userProfile{Viewed: []*sets.Viewed{{Hash: "other", FileIndex: 1, TimeCode: 5}, {Hash: "show", FileIndex: 1, TimeCode: 98}}}
	markSelection(&p, "show", []int{1, 2}, true, time.Now())
	markSelection(&p, "show", []int{2}, false, time.Now())
	if len(p.Viewed) != 3 || p.Viewed[0].Completed != nil || !*p.Viewed[1].Completed || p.Viewed[1].TimeCode != 98 || *p.Viewed[2].Completed {
		t.Fatal(p.Viewed)
	}
}

func TestTimingPreferencesAreBounded(t *testing.T) {
	if !validShelf([]byte(`{"timing":{"file":{"at":240,"delay":-1.2,"score":0.51}}}`)) {
		t.Fatal("timing rejected")
	}
	for _, s := range []string{`{"timing":{"file":{"delay":-13}}}`, `{"series":{"show":{"openingStart":90,"openingEnd":10}}}`} {
		if validShelf([]byte(s)) {
			t.Fatal("invalid marker accepted")
		}
	}
}
