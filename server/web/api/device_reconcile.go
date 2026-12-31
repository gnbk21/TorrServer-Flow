package api

import (
	"crypto/rand"
	"errors"
	"github.com/gin-gonic/gin"
	"os"
	"regexp"
	ct "server/continuity"
	"server/diagnostics"
	sets "server/settings"
)

var syncOperation = regexp.MustCompile("^[a-f0-9]{32}$")

// A random profile namespace avoids exposing usernames. It carries no authority.
func copyScope(c *gin.Context) (string, error) {
	profileMu.Lock()
	defer profileMu.Unlock()
	path := profilePath(c) + ".copy-id"
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		data = []byte(rand.Text())
		err = diagnostics.AtomicPrivateFile(path, data)
	}
	if err != nil || len(data) < 16 || len(data) > 64 {
		return "", errors.New("invalid copy identity")
	}
	return string(data), nil
}

func deviceReconcile(c *gin.Context) {
	if c.GetString("deviceID") == "" || !c.GetBool("offline") || !c.GetBool("editLibrary") || !tracked() || sets.ReadOnly {
		failure(c, 403, "forbidden")
		return
	}
	scope, err := copyScope(c)
	if err != nil {
		failure(c, 503, "unavailable")
		return
	}
	if c.Request.Method == "GET" {
		c.JSON(200, gin.H{"scope": scope})
		return
	}
	var q struct {
		ct.File
		Scope    string `json:"scope"`
		ID       string `json:"operation"`
		Base     *int64 `json:"revision"`
		Position *int64 `json:"position_ms"`
		Duration int64  `json:"duration_ms"`
		Ended    bool   `json:"ended"`
	}
	if !strict(c, &q) {
		return
	}
	if q.Scope != scope {
		failure(c, 403, "profile_changed")
		return
	}
	if q.Base == nil || q.Position == nil || !syncOperation.MatchString(q.ID) {
		failure(c, 400, "invalid_request")
		return
	}
	f, ok := canonicalFile(c, q.File)
	if !ok {
		return
	}
	b, d := journal(c).Reconcile(f, q.ID, *q.Base, *q.Position, q.Duration, q.Ended, sets.CurrentFlow().RecentPlaybackHistory)
	switch d {
	case ct.Apply, ct.Duplicate:
		c.JSON(200, gin.H{"revision": b.Revision, "status": d})
	case ct.Stale:
		failure(c, 409, "conflict")
	case ct.Invalid:
		failure(c, 400, "invalid_request")
	default:
		failure(c, 503, "unavailable")
	}
}
