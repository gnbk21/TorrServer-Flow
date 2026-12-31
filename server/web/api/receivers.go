package api

import (
	"crypto/rand"
	"github.com/gin-gonic/gin"
	ct "server/continuity"
	sets "server/settings"
	"sync"
	"time"
)

type receiver struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Control  bool   `json:"control"`
	owner    string
	deadline time.Time
}
type castOffer struct {
	ct.File
	ID                                  string `json:"id"`
	From                                string `json:"from"`
	SenderName                          string `json:"sender_name"`
	To                                  string `json:"to"`
	State                               string `json:"state"`
	Position                            int64  `json:"position_ms"`
	Play                                bool   `json:"play"`
	Control                             bool   `json:"control"`
	Command                             string `json:"command,omitempty"`
	Number                              int64  `json:"number"`
	Ack                                 int64  `json:"ack"`
	Seek                                int64  `json:"seek_ms"`
	owner, source, target               string
	revision                            int64
	deadline, commandDeadline, received time.Time
}

var screens = struct {
	sync.Mutex
	available map[string]receiver
	offers    map[string]*castOffer
}{available: map[string]receiver{}, offers: map[string]*castOffer{}}

func dropScreen(id string) {
	screens.Lock()
	defer screens.Unlock()
	delete(screens.available, id)
	for k, v := range screens.offers {
		if v.From == id || v.To == id {
			delete(screens.offers, k)
		}
	}
}

func receiverAction(c *gin.Context) {
	id := c.GetString("deviceID")
	if id == "" || !c.GetBool("transfer") || sets.ReadOnly || !tracked() {
		failure(c, 403, "forbidden")
		return
	}
	var q struct {
		ct.File
		Action, ID, To, Session, Command string
		Play, Control, Frame             bool
		Revision, Position, Number       int64
	}
	if !strict(c, &q) {
		return
	}
	if q.Action == "offer" || q.Action == "ready" {
		f, ok := canonicalFile(c, q.File)
		if !ok {
			return
		}
		q.File = f
	}
	owner := profilePath(c)
	now := time.Now()
	screens.Lock()
	defer screens.Unlock()
	for k, v := range screens.available {
		if !now.Before(v.deadline) {
			delete(screens.available, k)
		}
	}
	for k, v := range screens.offers {
		if !now.Before(v.deadline) {
			delete(screens.offers, k)
		} else if v.Command != "" && !now.Before(v.commandDeadline) {
			v.Command = ""
		}
	}
	reject := func() { failure(c, 409, "stale_transfer") }
	switch q.Action {
	case "list":
		out := []receiver{}
		for k, v := range screens.available {
			if k != id && v.owner == owner {
				out = append(out, v)
			}
		}
		c.JSON(200, gin.H{"items": out})
		return
	case "listen", "leave":
		delete(screens.available, id)
		if q.Action == "listen" {
			screens.available[id] = receiver{id, c.GetString("deviceName"), q.Control && c.GetBool("control"), owner, now.Add(12 * time.Second)}
		}
		for _, v := range screens.offers {
			if v.To == id && v.owner == owner && (v.State == "offered" || v.State == "ready") {
				if q.Action == "leave" {
					v.State = "cancelled"
				} else {
					c.JSON(200, v)
					return
				}
			}
		}
		c.JSON(200, gin.H{})
		return
	case "offer":
		target, ok := screens.available[q.To]
		if !ok || target.owner != owner || id == q.To || q.Position < 0 || q.Position > 604800000 || len(screens.offers) >= 512 {
			reject()
			return
		}
		for _, v := range screens.offers {
			if v.State != "offered" && v.State != "ready" {
				continue
			}
			if v.From == id && v.To == q.To && v.File == q.File && v.source == q.Session && v.revision == q.Revision && v.Play == q.Play && v.Position == q.Position {
				c.JSON(200, v)
				return
			}
			if v.From == id || v.To == q.To {
				reject()
				return
			}
		}
		if !journal(c).Transfer(q.File, q.Session, "", id, q.To, q.Revision, false) {
			reject()
			return
		}
		v := &castOffer{ID: rand.Text(), From: id, SenderName: c.GetString("deviceName"), To: q.To, File: q.File, State: "offered", owner: owner, source: q.Session,
			revision: q.Revision, Position: q.Position, Play: q.Play, deadline: now.Add(60 * time.Second), Control: target.Control && c.GetBool("control")}
		screens.offers[v.ID] = v
		c.JSON(200, v)
		return
	}
	v := screens.offers[q.ID]
	if v == nil || v.owner != owner || (id != v.To && id != v.From) {
		failure(c, 410, "expired")
		return
	}
	sender := id == v.From
	switch q.Action {
	case "status":
		if !sender {
			v.received = now
			if v.State == "committed" {
				v.deadline = now.Add(90 * time.Second)
			}
		}
	case "ready":
		if sender || v.State != "offered" || q.File != v.File || q.Session == "" || !q.Frame || q.Position < 0 || q.Position < v.Position-1500 || q.Position > v.Position+1500 ||
			!journal(c).Transfer(v.File, v.source, q.Session, v.From, v.To, v.revision, false) {
			reject()
			return
		}
		v.target = q.Session
		v.State = "ready"
		v.received = now
		delete(screens.available, id)
	case "commit":
		if !sender {
			reject()
			return
		}
		if v.State == "committed" {
			c.JSON(200, v)
			return
		}
		if v.State != "ready" || now.Sub(v.received) > 6*time.Second || !journal(c).Transfer(v.File, v.source, v.target, v.From, v.To, v.revision, true) {
			reject()
			return
		}
		v.State = "committed"
		v.deadline = now.Add(90 * time.Second)
	case "cancel":
		if v.State == "committed" {
			reject()
			return
		}
		v.State = "cancelled"
		v.deadline = now.Add(time.Minute)
	case "command":
		if !sender || !v.Control || v.State != "committed" || now.Sub(v.received) > 8*time.Second || q.Position < 0 || q.Position > 604800000 {
			reject()
			return
		}
		switch q.Command {
		case "pause", "play", "seek", "stop", "disconnect":
		default:
			failure(c, 400, "invalid_request")
			return
		}
		if q.Number == v.Number && v.Command == q.Command && q.Position == v.Seek {
			break
		}
		if q.Number != v.Number+1 || v.Command != "" {
			reject()
			return
		}
		v.Command = q.Command
		v.Seek = q.Position
		v.Number = q.Number
		v.commandDeadline = now.Add(6 * time.Second)
	case "ack":
		if sender || v.State != "committed" || v.target != q.Session || q.Number != v.Number || v.Command == "" {
			reject()
			return
		}
		if v.Command == "disconnect" || v.Command == "stop" {
			v.Control = false
		}
		v.Ack = v.Number
		v.Command = ""
	default:
		failure(c, 400, "invalid_request")
		return
	}
	c.JSON(200, v)
}
