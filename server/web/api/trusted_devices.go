package api

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/x509"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"time"

	"github.com/gin-gonic/gin"
	"server/diagnostics"
	sets "server/settings"
)

// The durable record contains only the public device key. Runtime tokens and
// challenges die with this process. All operations run under devices.Lock.
type pairedKey struct {
	ID, Name, User                        string
	Public                                []byte
	Expires                               time.Time
	AccountsModified                      int64
	Edit, Offline, Add, Transfer, Control bool
}
type trustedRegistry struct {
	Identity string
	Keys     map[string]pairedKey
}
type proof struct {
	text    string
	expires time.Time
}

var challenges = map[string]proof{}

func trustedFile() string { return filepath.Join(sets.Path, "paired-keys.json") }
func loadTrusted() (trustedRegistry, error) {
	var db trustedRegistry
	b, err := os.ReadFile(trustedFile())
	if errors.Is(err, os.ErrNotExist) {
		return trustedRegistry{rand.Text(), make(map[string]pairedKey)}, nil
	}
	if err != nil || json.Unmarshal(b, &db) != nil || db.Keys == nil || db.Identity == "" {
		return db, errors.New("device registry unavailable")
	}
	return db, nil
}
func accountsStamp() int64 {
	info, err := os.Stat(filepath.Join(sets.Path, "accs.db"))
	if err != nil {
		return 0
	}
	return info.ModTime().UnixNano()
}
func (db trustedRegistry) save() error {
	if sets.ReadOnly {
		return errors.New("read only")
	}
	data, err := json.Marshal(db)
	if err != nil {
		return err
	}
	return diagnostics.AtomicPrivateFile(trustedFile(), data)
}
func checkPublic(data []byte) *ecdsa.PublicKey {
	if len(data) > 128 {
		return nil
	}
	raw, err := x509.ParsePKIXPublicKey(data)
	p, ok := raw.(*ecdsa.PublicKey)
	if err != nil || !ok || p.Curve != elliptic.P256() {
		return nil
	}
	return p
}
func (db trustedRegistry) clean() {
	stamp := accountsStamp()
	for id, r := range db.Keys {
		if !r.Expires.After(time.Now()) || stamp == 0 || stamp != r.AccountsModified {
			delete(db.Keys, id)
			delete(challenges, id)
		}
	}
}
func signedInDevice(c *gin.Context) bool {
	return c.Request.TLS != nil && sets.HttpAuth && !sets.ReadOnly
}
func rememberDevice(c *gin.Context, d *device) bool {
	if !signedInDevice(c) || checkPublic(d.public) == nil {
		return false
	}
	db, err := loadTrusted()
	if err != nil {
		return false
	}
	db.clean()
	stamp := accountsStamp()
	if len(db.Keys) >= 500 || stamp == 0 || deviceProfile(d) != d.owner {
		return false
	}
	until := time.Now().Add(30 * 24 * time.Hour)
	db.Keys[d.ID] = pairedKey{d.ID, d.Name, d.user, d.public, until, stamp, d.EditLibrary, d.Offline, d.AddMedia, d.Transfer, d.Control}
	if db.save() != nil {
		return false
	}
	d.Trusted = true
	d.RememberUntil = &until
	return true
}
func identity(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	out := gin.H{"instance": instance}
	if signedInDevice(c) {
		devices.Lock()
		db, err := loadTrusted()
		if err == nil {
			if _, e := os.Stat(trustedFile()); errors.Is(e, os.ErrNotExist) {
				err = db.save()
			}
			if err == nil {
				out["server_id"] = db.Identity
			}
		}
		devices.Unlock()
	}
	c.JSON(200, out)
}
func reconnect(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	if !signedInDevice(c) {
		failure(c, 403, "forbidden")
		return
	}
	var q struct {
		ID        string
		Signature []byte
	}
	if !strict(c, &q) {
		return
	}
	devices.Lock()
	defer devices.Unlock()
	expireDevices()
	db, err := loadTrusted()
	if err != nil {
		failure(c, 503, "unavailable")
		return
	}
	db.clean()
	r, ok := db.Keys[q.ID]
	if !ok {
		failure(c, 401, "unauthorized")
		return
	}
	if len(q.Signature) == 0 {
		text := "Flow reconnect v1/" + db.Identity + "/" + instance + "/" + q.ID + "/" + rand.Text()
		challenges[q.ID] = proof{text, time.Now().Add(time.Minute)}
		c.JSON(200, gin.H{"challenge": text, "server_id": db.Identity, "instance": instance})
		return
	}
	p := challenges[q.ID]
	delete(challenges, q.ID)
	digest := sha256.Sum256([]byte(p.text))
	key := checkPublic(r.Public)
	account, valid := deviceAccount(r.User)
	if !valid || key == nil || !p.expires.After(time.Now()) || !ecdsa.VerifyASN1(key, digest[:], q.Signature) {
		failure(c, 401, "unauthorized")
		return
	}
	if old := devices.all[q.ID]; old != nil {
		removeDevice(old)
	}
	if len(devices.all) >= 1000 {
		failure(c, 429, "rate_limited")
		return
	}
	token := rand.Text() + rand.Text()
	d := &device{ID: q.ID, Name: r.Name, user: r.User, State: "approved", Last: time.Now(),
		Expires: time.Now().Add(8 * time.Hour), Trusted: true, RememberUntil: &r.Expires, account: account,
		secret: sha256.Sum256([]byte(token)), EditLibrary: r.Edit, Offline: r.Offline, AddMedia: r.Add, Transfer: r.Transfer, Control: r.Control}
	if d.Expires.After(r.Expires) {
		d.Expires = r.Expires
	}
	d.owner = deviceProfile(d)
	d.lifetime, d.cancel = context.WithCancel(context.Background())
	devices.all[d.ID] = d
	time.AfterFunc(time.Until(d.Expires), func() {
		devices.Lock()
		defer devices.Unlock()
		if devices.all[d.ID] == d {
			removeDevice(d)
		}
	})
	c.JSON(200, gin.H{"id": d.ID, "token": token, "instance": instance, "server_id": db.Identity})
}
