package api

import (
	"bytes"
	"encoding/json"
	"github.com/gin-gonic/gin"
	"net/http/httptest"
	sets "server/settings"
	"strings"
	"testing"
)

func TestCaptionChoiceIsolationAndRevision(t *testing.T) {
	oldPath, auth, ro := sets.Path, sets.HttpAuth, sets.ReadOnly
	defer func() { sets.Path, sets.HttpAuth, sets.ReadOnly = oldPath, auth, ro }()
	sets.Path, sets.HttpAuth, sets.ReadOnly = t.TempDir(), true, false
	hash := strings.Repeat("a", 40)
	call := func(user, query string, body any, want int) string {
		t.Helper()
		method := "GET"
		if body != nil {
			method = "POST"
		}
		b, _ := json.Marshal(body)
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Set(gin.AuthUserKey, user)
		c.Request = httptest.NewRequest(method, "/flow/v1/captions/choice?hash="+hash+"&index="+query, bytes.NewReader(b))
		c.Request.Header.Set("Content-Type", "application/json")
		captionChoice(c)
		if w.Code != want || w.Header().Get("Cache-Control") != "private, no-store" && want == 200 {
			t.Fatalf("got %d wanted %d: %s", w.Code, want, w.Body.String())
		}
		return w.Body.String()
	}
	text := "WEBVTT\n\n00:00:01.000 --> 00:00:04.000\nWelcome home.\n"
	in := gin.H{"revision": 0, "name": "English", "text": text}
	var got userProfile
	raw := call("alice", "7", in, 200)
	if json.Unmarshal([]byte(raw), &got) != nil || got.Revision != 1 || strings.Contains(raw, "Welcome") {
		t.Fatal(raw)
	}
	id := got.CaptionChoices[hash+":7"].ID
	if id == "" || call("alice", "7&id="+id, nil, 200) != text {
		t.Fatal("saved choice lost")
	}
	call("bob", "7&id="+id, nil, 404)
	call("alice", "8&id="+id, nil, 404)
	call("alice", "7", in, 409)
	call("alice", "7", gin.H{"revision": 1, "text": "not cues"}, 422)
	sets.ReadOnly = true
	call("alice", "7", gin.H{"revision": 1, "clear": true}, 403)
	sets.ReadOnly = false
	call("alice", "7", gin.H{"revision": 1, "clear": true}, 200)
	call("alice", "7&id="+id, nil, 404)
}
