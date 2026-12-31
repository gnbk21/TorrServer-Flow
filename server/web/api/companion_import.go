package api

import (
	"crypto/sha256"
	"encoding/json"
	"github.com/gin-gonic/gin"
	"io"
	"net/http"
	"regexp"
	sets "server/settings"
	"server/torr"
	"strings"
	"sync"
	"time"
)

type addReceipt struct {
	Hash        string `json:"hash"`
	Title       string `json:"title"`
	Duplicate   bool   `json:"duplicate"`
	Accepted    bool   `json:"accepted"`
	fingerprint [32]byte
	expires     time.Time
}

var addID = regexp.MustCompile(`^[a-zA-Z0-9_-]{16,64}$`)
var addReceipts = struct {
	sync.Mutex
	rows map[string]addReceipt
}{rows: make(map[string]addReceipt)}
var addSlots = make(chan struct{}, 2)

// Preview parses metadata only. A confirmation includes the same immutable
// payload and hash. Keep short-lived receipts, never the magnet or document.
func companionImport(c *gin.Context) {
	device := c.GetString("deviceID")
	if device == "" || !c.GetBool("addMedia") || sets.ReadOnly {
		failure(c, 403, "forbidden")
		return
	}
	select {
	case addSlots <- struct{}{}:
		defer func() { <-addSlots }()
	default:
		failure(c, 429, "busy")
		return
	}
	var q struct {
		ID       string `json:"id"`
		Magnet   string `json:"magnet"`
		Document []byte `json:"document"`
		Confirm  string `json:"confirm"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, 3<<20))
	dec.DisallowUnknownFields()
	if dec.Decode(&q) != nil || dec.Decode(&struct{}{}) != io.EOF || !addID.MatchString(q.ID) || (q.Magnet == "") == (len(q.Document) == 0) ||
		len(q.Document) > 2<<20 || len(q.Magnet) > 16384 || (q.Magnet != "" && !strings.HasPrefix(strings.ToLower(q.Magnet), "magnet:?")) {
		failure(c, 400, "invalid_request")
		return
	}
	var spec *torr.TorrentSpec
	var err error
	fingerprint := sha256.Sum256(q.Document)
	if q.Magnet != "" {
		spec, err = torr.ParseMagnetURI(q.Magnet)
		fingerprint = sha256.Sum256([]byte(q.Magnet))
	} else {
		spec, err = torr.ParseBytes(q.Document)
	}
	if err != nil || spec == nil || spec.InfoHash.IsZero() {
		failure(c, 422, "invalid_metadata")
		return
	}
	hash := spec.InfoHash.HexString()
	if q.Confirm != "" && q.Confirm != hash {
		failure(c, 409, "identity_changed")
		return
	}
	key := device + ":" + q.ID
	addReceipts.Lock()
	defer addReceipts.Unlock()
	now := time.Now()
	for id, v := range addReceipts.rows {
		if !now.Before(v.expires) {
			delete(addReceipts.rows, id)
		}
	}
	previous, found := addReceipts.rows[key]
	if found {
		if previous.fingerprint != fingerprint || previous.Hash != hash {
			failure(c, 409, "request_conflict")
			return
		}
		if previous.Accepted {
			c.JSON(200, previous)
			return
		}
	} else if q.Confirm != "" {
		failure(c, 410, "preview_expired")
		return
	}
	if !found && len(addReceipts.rows) >= 512 {
		failure(c, 429, "busy")
		return
	}
	name := spec.DisplayName
	if len(name) > 512 {
		name = ""
	}
	receipt := addReceipt{Hash: hash, Title: name, fingerprint: fingerprint, expires: now.Add(10 * time.Minute)}
	if existing := torr.GetTorrentInfo(hash); existing != nil {
		receipt.Duplicate = true
		receipt.Title = existing.LibrarySummary().Title
	}
	if q.Confirm != "" {
		if c.Request.Context().Err() != nil || torr.FlowIsPaused() {
			failure(c, 503, "unavailable")
			return
		}
		if !receipt.Duplicate {
			item, e := torr.AddTorrent(spec, name, "", "", "")
			if e != nil || item == nil {
				failure(c, 503, "unavailable")
				return
			}
			torr.SaveTorrentToDB(item)
		}
		receipt.Accepted = true
	}
	addReceipts.rows[key] = receipt
	c.JSON(200, receipt)
}
