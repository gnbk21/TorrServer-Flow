package api

import (
	"bytes"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"github.com/gin-gonic/gin"
	"net/http/httptest"
	"os"
	"path/filepath"
	sets "server/settings"
	"testing"
)

func TestTrustedDeviceRestartAndRevocation(t *testing.T) {
	old, auth, ro := sets.Path, sets.HttpAuth, sets.ReadOnly
	defer func() { sets.Path, sets.HttpAuth, sets.ReadOnly = old, auth, ro }()
	sets.Path = t.TempDir()
	sets.HttpAuth = true
	sets.ReadOnly = false
	if err := os.WriteFile(filepath.Join(sets.Path, "accs.db"), []byte(`{"alice":"fixture-only"}`), 0600); err != nil {
		t.Fatal(err)
	}
	request := func(handler gin.HandlerFunc, secure bool, body gin.H, status int) gin.H {
		raw, _ := json.Marshal(body)
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Request = httptest.NewRequest("POST", "/", bytes.NewReader(raw))
		if secure {
			c.Request.TLS = &tls.ConnectionState{}
		}
		c.Set(gin.AuthUserKey, "alice")
		handler(c)
		c.Writer.WriteHeaderNow()
		if rec.Code != status {
			t.Fatalf("expected %d, got %d", status, rec.Code)
		}
		var result gin.H
		_ = json.Unmarshal(rec.Body.Bytes(), &result)
		return result
	}
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	pub, _ := x509.MarshalPKIXPublicKey(&key.PublicKey)
	invite := request(manageDevices, true, gin.H{"action": "create"}, 201)
	claim := request(deviceClaim, true, gin.H{"code": invite["code"], "name": "Tablet", "public": pub}, 200)
	id := claim["id"].(string)
	request(manageDevices, true, gin.H{"action": "approve", "id": id, "remember": true, "offline": true}, 204)
	devices.Lock()
	removeDevice(devices.all[id])
	devices.Unlock()
	raw, err := os.ReadFile(trustedFile())
	if err != nil || bytes.Contains(raw, []byte(claim["token"].(string))) || bytes.Contains(raw, []byte("fixture-only")) {
		t.Fatal("unexpected durable record")
	}
	request(reconnect, false, gin.H{"id": id}, 403)
	challenge := request(reconnect, true, gin.H{"id": id}, 200)["challenge"].(string)
	hash := sha256.Sum256([]byte(challenge))
	proof, err := ecdsa.SignASN1(rand.Reader, key, hash[:])
	if err != nil {
		t.Fatal(err)
	}
	req := gin.H{"id": id, "signature": proof}
	session := request(reconnect, true, req, 200)
	if session["token"] == claim["token"] {
		t.Fatal("access token reused")
	}
	request(reconnect, true, req, 401)
	request(manageDevices, true, gin.H{"action": "revoke", "id": id}, 204)
	request(reconnect, true, gin.H{"id": id}, 401)
}
