package api

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"os"
	"regexp"
	"strings"

	"github.com/gin-gonic/gin"
	"server/diagnostics"
	"server/flow"
	sets "server/settings"
)

// Keep large cue files out of the library JSON and private to one profile.
// The profile is the commit point. Never expose a path or accept a client filename.
type savedCaption struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Size int    `json:"size"`
}

var captionFileKey = regexp.MustCompile(`^(?:[0-9a-f]{40}|[0-9a-f]{64}):[1-9][0-9]{0,8}$`)
var choiceID = regexp.MustCompile(`^[0-9a-f]{32}$`)

func flowCapabilities(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	features := []string{"caption_choices", "file_handoff", "caption_attachment", "sessions", "progress", "library"}
	if c.GetString("deviceID") != "" {
		features = append(features, "device_shelf", "device_health", "device_lease", "device_timing", "device_art", "device_browse")
		if c.GetBool("transfer") && tracked() && !sets.ReadOnly {
			features = append(features, "device_transfer")
			if c.GetBool("control") {
				features = append(features, "device_control")
			}
		}
		if c.GetBool("trusted") {
			features = append(features, "device_reconnect")
		}
		if c.GetBool("addMedia") {
			features = append(features, "device_add")
		}
		if c.GetBool("offline") {
			features = append(features, "device_offline")
		}
		if c.GetBool("editLibrary") {
			features = append(features, "device_shelf_edit", "device_queue_order")
			if c.GetBool("offline") && tracked() {
				features = append(features, "device_reconcile")
			}
		}
	}
	c.JSON(200, gin.H{"version": 1, "features": features, "paired_devices": true})
}

func captionChoice(c *gin.Context) {
	key := strings.ToLower(c.Query("hash")) + ":" + c.Query("index")
	if !captionFileKey.MatchString(key) {
		c.AbortWithStatus(400)
		return
	}
	var in struct {
		Revision   *uint64
		Name, Text string
		Clear      bool
	}
	write := c.Request.Method == http.MethodPost
	if write {
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, captionLimit)
		if c.ShouldBindJSON(&in) != nil || in.Revision == nil || len(in.Name) > 512 || strings.ContainsAny(in.Name, "\r\n") {
			c.AbortWithStatus(400)
			return
		}
		if !in.Clear && (len(in.Text) > 4<<20 || !strings.HasPrefix(in.Text, "WEBVTT") || flow.ValidateSubtitleContext(c.Request.Context(), []byte(in.Text), ".vtt") != nil) {
			c.AbortWithStatus(422)
			return
		}
	}
	var oldPath, newPath string
	withProfile(c, write, func(p *userProfile) bool {
		base := profilePath(c) + ".caption-"
		old, found := p.CaptionChoices[key]
		if found && !choiceID.MatchString(old.ID) {
			c.AbortWithStatus(500)
			return false
		}
		if !write {
			if !found || c.Query("id") != old.ID {
				c.AbortWithStatus(404)
				return false
			}
			data, err := os.ReadFile(base + old.ID)
			if err != nil || len(data) != old.Size {
				c.AbortWithStatus(410)
				return false
			}
			c.Header("X-Content-Type-Options", "nosniff")
			c.Data(200, "text/vtt; charset=utf-8", data)
			return false
		}
		if *in.Revision != p.Revision {
			c.AbortWithStatus(409)
			return false
		}
		if found {
			oldPath = base + old.ID
		}
		if in.Clear {
			delete(p.CaptionChoices, key)
		} else {
			total := len(in.Text)
			for k, v := range p.CaptionChoices {
				if k != key {
					total += v.Size
				}
			}
			if total > 64<<20 || (!found && len(p.CaptionChoices) >= 500) {
				c.AbortWithStatus(507)
				return false
			}
			var id [16]byte
			if _, err := rand.Read(id[:]); err != nil {
				c.AbortWithStatus(503)
				return false
			}
			if p.CaptionChoices == nil {
				p.CaptionChoices = make(map[string]savedCaption)
			}
			item := savedCaption{ID: hex.EncodeToString(id[:]), Name: in.Name, Size: len(in.Text)}
			newPath = base + item.ID
			if diagnostics.AtomicPrivateFile(newPath, []byte(in.Text)) != nil {
				c.AbortWithStatus(500)
				return false
			}
			p.CaptionChoices[key] = item
		}
		// Replace an explicit "off" or sidecar selection for this file only.
		var shelf map[string]json.RawMessage
		var tracks map[string]int
		if !in.Clear && json.Unmarshal(p.Library, &shelf) == nil && json.Unmarshal(shelf["subtitles"], &tracks) == nil && tracks != nil {
			delete(tracks, key)
			shelf["subtitles"], _ = json.Marshal(tracks)
			p.Library, _ = json.Marshal(shelf)
		}
		p.Revision++
		return true
	})
	if c.Writer.Status() == 200 {
		if oldPath != "" {
			_ = os.Remove(oldPath)
		}
	} else if newPath != "" {
		_ = os.Remove(newPath)
	}
}
