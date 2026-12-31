package api

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"net"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"server/continuity"
	"server/flow"
	sets "server/settings"
	"server/torr"
	"server/web/auth"
)

type device struct {
	public            []byte
	CanRemember       bool       `json:"can_remember,omitempty"`
	Trusted           bool       `json:"trusted,omitempty"`
	RememberUntil     *time.Time `json:"remember_until,omitempty"`
	Transfer          bool       `json:"transfer,omitempty"`
	Control           bool       `json:"control,omitempty"`
	ID                string     `json:"id"`
	Name              string     `json:"name"`
	AddMedia          bool       `json:"add_media,omitempty"`
	Offline           bool       `json:"offline,omitempty"`
	lifetime          context.Context
	cancel            context.CancelFunc
	EditLibrary       bool      `json:"edit_library,omitempty"`
	State             string    `json:"state"`
	Expires           time.Time `json:"expires"`
	Last              time.Time `json:"last"`
	owner, user, code string
	secret, account   [32]byte
	lock              sync.RWMutex
	revoked           bool
}

var devices = struct {
	sync.Mutex
	all      map[string]*device
	attempts map[string]int
	minute   int64
}{all: make(map[string]*device)}
var instance = rand.Text()

func removeDevice(d *device) {
	delete(devices.all, d.ID)
	if d.cancel != nil {
		d.cancel()
	}
	d.lock.Lock()
	defer d.lock.Unlock()
	d.revoked = true
	dropScreen(d.ID)
	if s, ok := journals.Load(d.owner + ".continuity"); ok {
		s.(*continuity.Store).Revoke(d.ID)
	}
	links.Lock()
	defer links.Unlock()
	for _, g := range links.items {
		if g.client == d.ID {
			g.Revoked = true
			g.timer.Stop()
			g.cancel()
		}
	}
}
func expireDevices() {
	now := time.Now()
	for _, d := range devices.all {
		if !d.Expires.After(now) {
			removeDevice(d)
		}
	}
}

func manageDevices(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	host, _, _ := net.SplitHostPort(c.Request.RemoteAddr)
	if !sets.HttpAuth && !net.ParseIP(host).IsLoopback() {
		failure(c, 403, "forbidden")
		return
	}
	owner := profilePath(c)
	var q struct {
		Action, ID                  string
		Remember, Transfer, Control bool
		EditLibrary                 bool `json:"edit_library"`
		Offline                     bool `json:"offline"`
		AddMedia                    bool `json:"add_media"`
	}
	if c.Request.Method == "POST" && !strict(c, &q) {
		return
	}
	devices.Lock()
	defer devices.Unlock()
	expireDevices()
	pending := 0
	list := []*device{}
	for _, d := range devices.all {
		if d.owner == owner {
			list = append(list, d)
			if d.State != "approved" {
				pending++
			}
		}
	}
	if c.Request.Method == "GET" {
		if sets.HttpAuth {
			db, err := loadTrusted()
			if err != nil {
				failure(c, 503, "unavailable")
				return
			}
			db.clean()
			for _, r := range db.Keys {
				if r.User == c.GetString(gin.AuthUserKey) && devices.all[r.ID] == nil {
					expiry := r.Expires
					list = append(list, &device{ID: r.ID, Name: r.Name, State: "approved", Trusted: true, RememberUntil: &expiry, Last: r.Expires.Add(-30 * 24 * time.Hour), Expires: r.Expires, Offline: r.Offline, EditLibrary: r.Edit, AddMedia: r.Add, Transfer: r.Transfer, Control: r.Control})
				}
			}
		}
		sort.Slice(list, func(i, j int) bool { return list[i].Last.After(list[j].Last) })
		c.JSON(200, gin.H{"items": list, "scopes": []string{"library", "playback", "progress"}})
		return
	}
	if sets.ReadOnly {
		failure(c, 403, "forbidden")
		return
	}
	if q.Action == "create" {
		if pending >= 3 || len(list) >= 50 || len(devices.all) >= 1000 {
			failure(c, 429, "rate_limited")
			return
		}
		now := time.Now()
		code := strings.ToUpper(rand.Text()[:8])
		for _, d := range devices.all {
			if d.code == code {
				failure(c, 503, "unavailable")
				return
			}
		}
		d := &device{ID: rand.Text(), State: "pending", Last: now, Expires: now.Add(10 * time.Minute), code: code, owner: owner, user: c.GetString(gin.AuthUserKey)}
		if sets.HttpAuth {
			fingerprint, ok := deviceAccount(d.user)
			if !ok {
				failure(c, 401, "unauthorized")
				return
			}
			d.account = fingerprint
		}
		devices.all[d.ID] = d
		c.JSON(201, gin.H{"id": d.ID, "code": code, "expires": d.Expires})
		return
	}
	d := devices.all[q.ID]
	if q.Action == "revoke" && sets.HttpAuth {
		db, err := loadTrusted()
		if err != nil {
			failure(c, 503, "unavailable")
			return
		}
		if r, ok := db.Keys[q.ID]; ok && r.User == c.GetString(gin.AuthUserKey) {
			delete(db.Keys, q.ID)
			delete(challenges, q.ID)
			if db.save() != nil {
				failure(c, 503, "unavailable")
				return
			}
			if d == nil {
				c.Status(204)
				return
			}
		}
	}
	if d == nil || d.owner != owner {
		failure(c, 404, "not_found")
		return
	}
	switch q.Action {
	case "approve":
		if d.State != "claimed" {
			failure(c, 409, "invalid_request")
			return
		}
		d.Transfer = q.Transfer
		d.Control = q.Control
		d.EditLibrary = q.EditLibrary && !sets.ReadOnly
		d.AddMedia = q.AddMedia && !sets.ReadOnly
		d.Offline = q.Offline && !sets.ReadOnly
		if q.Remember && (!d.CanRemember || !rememberDevice(c, d)) {
			d.Transfer = false
			d.Control = false
			d.EditLibrary = false
			d.AddMedia = false
			d.Offline = false
			failure(c, 403, "forbidden")
			return
		}
		d.State = "approved"
		d.lifetime, d.cancel = context.WithCancel(context.Background())
		d.Expires = time.Now().Add(8 * time.Hour)
		time.AfterFunc(time.Until(d.Expires), func() {
			devices.Lock()
			defer devices.Unlock()
			if devices.all[d.ID] == d {
				removeDevice(d)
			}
		})
	case "revoke":
		removeDevice(d)
	default:
		failure(c, 400, "invalid_request")
		return
	}
	c.Status(204)
}
func deviceClaim(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	var q struct {
		Code, Name string
		Public     []byte
	}
	if !strict(c, &q) {
		return
	}
	q.Name = strings.TrimSpace(q.Name)
	if len(q.Code) != 8 || len(q.Name) < 1 || len(q.Name) > 80 || strings.ContainsAny(q.Name, "\r\n") {
		failure(c, 400, "invalid_request")
		return
	}
	host, _, _ := net.SplitHostPort(c.Request.RemoteAddr)
	devices.Lock()
	defer devices.Unlock()
	expireDevices()
	bucket := time.Now().Unix() / 60
	if devices.minute != bucket {
		devices.minute = bucket
		devices.attempts = map[string]int{}
	}
	if len(devices.attempts) >= 2048 || devices.attempts[host] >= 8 {
		failure(c, 429, "rate_limited")
		return
	}
	devices.attempts[host]++
	for _, d := range devices.all {
		if d.State == "pending" && d.code == strings.ToUpper(q.Code) {
			token := rand.Text() + rand.Text()
			d.secret = sha256.Sum256([]byte(token))
			d.code = ""
			d.Name = q.Name
			if signedInDevice(c) && checkPublic(q.Public) != nil {
				d.public = q.Public
				d.CanRemember = true
			}
			d.State = "claimed"
			d.Last = time.Now()
			c.JSON(200, gin.H{"id": d.ID, "token": token, "instance": instance})
			return
		}
	}
	failure(c, 403, "forbidden")
}

// This middleware is attached only to the enumerated device APIs. A bearer
// can never authorize dashboard operations, even if Basic auth is disabled.
func deviceAuth(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	raw := c.GetHeader("Authorization")
	if !strings.HasPrefix(raw, "Bearer ") {
		if c.GetHeader("X-Flow-Device") != "" || strings.HasPrefix(strings.ToLower(raw), "bearer") || strings.HasPrefix(c.Request.URL.Path, "/flow/v1/device/") {
			failure(c, 401, "unauthorized")
			return
		}
		auth.CheckAuth()(c)
		return
	}
	devices.Lock()
	expireDevices()
	d := devices.all[c.GetHeader("X-Flow-Device")]
	if d == nil || (d.Trusted && c.Request.TLS == nil) || d.secret != sha256.Sum256([]byte(strings.TrimPrefix(raw, "Bearer "))) || d.owner != deviceProfile(d) {
		devices.Unlock()
		failure(c, 401, "unauthorized")
		return
	}
	if d.State != "approved" {
		devices.Unlock()
		failure(c, 403, "forbidden")
		return
	}
	d.Last = time.Now()
	offline := d.Offline && !sets.ReadOnly
	c.Set("offline", offline)
	c.Set("trusted", d.Trusted)
	c.Set("transfer", d.Transfer)
	c.Set("control", d.Control)
	c.Set("deviceName", d.Name)
	c.Set("addMedia", d.AddMedia && !sets.ReadOnly)
	// Long reads must not hold the approval registry or prevent revocation.
	download := strings.HasSuffix(c.FullPath(), "/device/offline")
	if download || strings.HasSuffix(c.FullPath(), "/device/art") {
		if (download && !offline) || d.lifetime == nil {
			devices.Unlock()
			failure(c, 403, "forbidden")
			return
		}
		ctx, cancel := context.WithTimeout(c.Request.Context(), 60*time.Second)
		stop := context.AfterFunc(d.lifetime, cancel)
		devices.Unlock()
		defer cancel()
		defer stop()
		c.Request = c.Request.WithContext(ctx)
		c.Set(gin.AuthUserKey, d.user)
		c.Set("deviceID", d.ID)
		c.Next()
		return
	}
	d.lock.RLock()
	devices.Unlock()
	defer d.lock.RUnlock()
	c.Set(gin.AuthUserKey, d.user)
	c.Set("deviceID", d.ID)
	c.Set("editLibrary", d.EditLibrary && !sets.ReadOnly)
	c.Next()
}
func deviceAccount(user string) ([32]byte, bool) {
	raw, e := os.ReadFile(filepath.Join(sets.Path, "accs.db"))
	var accounts map[string]string
	if e != nil || json.Unmarshal(raw, &accounts) != nil || accounts[user] == "" {
		return [32]byte{}, false
	}
	return sha256.Sum256([]byte(accounts[user])), true
}
func deviceProfile(d *device) string {
	user := d.user
	if sets.HttpAuth {
		if current, ok := deviceAccount(user); !ok || current != d.account {
			return ""
		}
	}
	c := &gin.Context{}
	c.Set(gin.AuthUserKey, user)
	return profilePath(c)
}

func deviceFile(c *gin.Context) {
	var q struct{ Token string }
	if !strict(c, &q) {
		return
	}
	if playbackSignerError != nil {
		failure(c, 503, "unavailable")
		return
	}
	claim, e := playbackSigner.Verify(q.Token, time.Now())
	if e != nil || claim.Viewer != viewerID(c) {
		failure(c, 403, "forbidden")
		return
	}
	g, ok := links.status(claim.Viewer, claim.Grant)
	if !ok {
		failure(c, 410, "expired")
		return
	}
	// A signed URL opened on a paired phone may be someone else's guest invitation.
	// Never associate that invitation with this device's watch history or lease.
	paired := g.client != "" && g.client == c.GetString("deviceID")
	data := gin.H{"hash": claim.Hash, "index": claim.Index, "associated": paired, "tracking": paired && tracked()}
	if paired && g.Renewable {
		data["lease_id"] = g.ID
		data["lease_interval_ms"] = leaseInterval(g).Milliseconds()
	}
	c.JSON(200, data)
}

func deviceLibrary(c *gin.Context) {
	rich := c.Query("detail") == "1" && c.GetString("deviceID") != ""
	marks := map[string]continuity.Entry{}
	var shelf struct {
		Favorites   []string            `json:"favorites"`
		Collections map[string][]string `json:"collections"`
	}
	favorites := map[string]bool{}
	inGroup := map[string]bool{}
	groups := []string{}
	group := c.Query("group")
	filter := c.Query("filter")
	if rich {
		if tracked() {
			var err error
			marks, _, err = journal(c).Snapshot()
			if err != nil {
				failure(c, 503, "unavailable")
				return
			}
		}
		if c.Query("hash") == "" {
			withProfile(c, false, func(p *userProfile) bool {
				if json.Unmarshal(p.Library, &shelf) != nil {
					failure(c, 503, "unavailable")
				}
				return false
			})
			if c.IsAborted() {
				return
			}
			for _, h := range shelf.Favorites {
				favorites[h] = true
			}
			for name, hashes := range shelf.Collections {
				groups = append(groups, name)
				if group != "" && name == group {
					for _, h := range hashes {
						inGroup[h] = true
					}
				}
			}
			sort.Strings(groups)
		}
	}
	if c.Query("hash") != "" {
		hash, ok := flow.NormalizeLookupInfoHash(c.Query("hash"))
		if !ok {
			failure(c, 400, "invalid_request")
			return
		}
		t := torr.GetTorrentInfo(hash)
		if t == nil {
			failure(c, 404, "not_found")
			return
		}
		rows := []gin.H{}
		for _, f := range t.LibraryFiles() {
			if !playableFile(f.Path) {
				continue
			}
			if strings.Contains(strings.ToLower(f.Path), strings.ToLower(c.Query("q"))) {
				row := gin.H{"index": f.ID, "path": f.Path, "size": f.Length}
				if rich {
					m := marks[continuity.File{Hash: hash, Index: f.ID}.Key()]
					if filter == "unwatched" && m.Watched || filter == "completed" && !m.Watched ||
						filter == "started" && (m.Watched || m.Position <= 0) {
						continue
					}
					row["position_ms"] = m.Position
					row["duration_ms"] = m.Duration
					row["watched"] = m.Watched
				}
				rows = append(rows, row)
			}
		}
		paged(c, rows)
		return
	}
	query := strings.ToLower(strings.TrimSpace(c.Query("q")))
	rows := []gin.H{}
	for _, t := range torr.LibraryTorrents() {
		if c.Request.Context().Err() != nil {
			return
		}
		v := t.LibrarySummary()
		if query != "" && !strings.Contains(strings.ToLower(v.Title), query) && !t.MatchesLibraryFile(query, "", "") {
			continue
		}
		if rich && ((group != "" && !inGroup[v.Hash]) || (filter == "favorites" && !favorites[v.Hash])) {
			continue
		}
		row := gin.H{"title": v.Title, "hash": v.Hash, "files": v.FileCount, "art": strings.HasPrefix(v.Poster, "https://")}
		if rich {
			row["favorite"] = favorites[v.Hash]
			row["added"] = v.Timestamp
		}
		rows = append(rows, row)
	}
	sort.Slice(rows, func(i, j int) bool {
		if rich && c.Query("sort") == "recent" && rows[i]["added"] != rows[j]["added"] {
			return rows[i]["added"].(int64) > rows[j]["added"].(int64)
		}
		if rows[i]["title"] == rows[j]["title"] {
			return rows[i]["hash"].(string) < rows[j]["hash"].(string)
		}
		return rows[i]["title"].(string) < rows[j]["title"].(string)
	})
	if rich {
		start, end, ok := bounds(c, len(rows))
		if !ok {
			return
		}
		c.JSON(200, gin.H{"total": len(rows), "items": rows[start:end], "groups": groups})
		return
	}
	paged(c, rows)
}
func installContinuity(route gin.IRouter, authorized *gin.RouterGroup) {
	authorized.GET("/flow/v1/devices", manageDevices)
	authorized.POST("/flow/v1/devices", manageDevices)
	authorized.POST("/flow/v1/import", importPersonal)
	route.POST("/flow/v1/claim", deviceClaim)
	route.GET("/flow/v1/identity", identity)
	route.POST("/flow/v1/reconnect", reconnect)
	g := route.Group("/flow/v1", deviceAuth)
	g.GET("/capabilities", flowCapabilities)
	g.GET("/library", deviceLibrary)
	g.POST("/device/resolve", deviceFile)
	g.POST("/device/play", playbackLink)
	g.POST("/device/lease", companionLease)
	g.POST("/device/receiver", receiverAction)
	g.GET("/device/timing", deviceTiming)
	g.POST("/device/timing", deviceTiming)
	g.GET("/device/offline", companionOffline)
	g.POST("/device/import", companionImport)
	g.GET("/next", nextFile)
	g.GET("/queue", deviceQueue)
	g.GET("/device/shelf", companionShelf)
	g.POST("/device/shelf", companionShelf)
	g.GET("/device/health", companionHealth)
	g.GET("/device/art", deviceArt)
	g.GET("/device/reconcile", deviceReconcile)
	g.POST("/device/reconcile", deviceReconcile)
	progressRoutes(g)
}
