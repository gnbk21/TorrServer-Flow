package api

import (
	"encoding/json"
	"github.com/gin-gonic/gin"
	"net/http/httptest"
	ct "server/continuity"
	"testing"
)

func TestCompanionMembership(t *testing.T) {
	p := &userProfile{Library: json.RawMessage(`{"language":"en","future":{"xyz":3}}`)}
	yes, no := true, false
	rev := uint64(0)
	q := shelfMutation{ct.File{Hash: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", Index: 4}, &rev, "queue", &yes}
	if mergeCompanion(p, q, "Episode") != 200 || p.Revision != 1 {
		t.Fatal("insert")
	}
	if mergeCompanion(p, q, "Episode") != 409 {
		t.Fatal("stale write")
	}
	rev = 1
	if mergeCompanion(p, q, "Episode") != 200 || p.Revision != 1 {
		t.Fatal("duplicate")
	}
	q.Field = "favorites"
	if mergeCompanion(p, q, "") != 200 {
		t.Fatal("favorite")
	}
	rev = 2
	q.Field = "queue"
	q.Enabled = &no
	if mergeCompanion(p, q, "") != 200 {
		t.Fatal("remove")
	}
	v, e := readCompanion(p.Library)
	var raw map[string]json.RawMessage
	if e != nil || len(v.Queue) != 0 || len(v.Favorites) != 1 || json.Unmarshal(p.Library, &raw) != nil || string(raw["future"]) != `{"xyz":3}` {
		t.Fatal("unrelated data changed")
	}
	rev = 3
	q.Field = "credentials"
	if mergeCompanion(p, q, "") != 400 {
		t.Fatal("privileged write")
	}
}
func TestCompanionDefaultReadOnly(t *testing.T) {
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest("POST", "/flow/v1/device/shelf", nil)
	c.Set("deviceID", "device")
	companionShelf(c)
	if w.Code != 403 {
		t.Fatal(w.Code)
	}
}
