package api

import (
	"encoding/json"
	"fmt"
	"github.com/gin-gonic/gin"
	"os"
	ct "server/continuity"
	sets "server/settings"
	"strconv"
)

type cueOffset struct {
	At    float64 `json:"at"`
	Delay float64 `json:"delay"`
	Score float64 `json:"score"`
}

// Match captionTiming.ts, including JavaScript's charCodeAt(0) for a non-BMP scalar.
func savedTimingKey(file, id string, text []byte) string {
	a, b := uint32(0x811c9dc5), uint32(5381)
	for _, ch := range id + string(text) {
		n := uint32(ch)
		if n >= 0x10000 {
			n = 0xd800 + ((n - 0x10000) >> 10)
		}
		a = (a ^ n) * 16777619
		b = b*33 ^ n
	}
	return fmt.Sprintf("%s:online:%x:%x", file, a, b)
}
func deviceTiming(c *gin.Context) {
	write := c.Request.Method == "POST"
	if c.GetString("deviceID") == "" || (write && (!c.GetBool("editLibrary") || sets.ReadOnly)) {
		failure(c, 403, "forbidden")
		return
	}
	var q struct {
		ct.File
		Revision *uint64 `json:"revision"`
		Key      string  `json:"key"`
		From     int64   `json:"from_ms"`
		Delay    int64   `json:"delay_ms"`
	}
	if write {
		if !strict(c, &q) {
			return
		}
		if q.Revision == nil || q.From < 0 || q.From > 86400000 || q.Delay < -12000 || q.Delay > 12000 {
			failure(c, 400, "invalid_request")
			return
		}
	} else {
		q.File = queryFile(c)
	}
	f, ok := canonicalFile(c, q.File)
	if !ok {
		return
	}
	withProfile(c, false, func(p *userProfile) bool {
		var shelf map[string]json.RawMessage
		var tracks map[string]int
		offsets := map[string]cueOffset{}
		if json.Unmarshal(p.Library, &shelf) != nil || shelf == nil {
			failure(c, 500, "unavailable")
			return false
		}
		if raw := shelf["timing"]; raw != nil && (json.Unmarshal(raw, &offsets) != nil || offsets == nil) {
			failure(c, 500, "unavailable")
			return false
		}
		if raw := shelf["subtitles"]; raw != nil && json.Unmarshal(raw, &tracks) != nil {
			failure(c, 500, "unavailable")
			return false
		}
		file := f.Key()
		key := file + ":embedded"
		if track, exists := tracks[file]; exists {
			if track > 0 {
				key = file + ":" + strconv.Itoa(track) + ":0"
			}
		} else if saved, exists := p.CaptionChoices[file]; exists && choiceID.MatchString(saved.ID) {
			data, err := os.ReadFile(profilePath(c) + ".caption-" + saved.ID)
			if err != nil || len(data) != saved.Size || len(data) > 4<<20 {
				failure(c, 410, "unavailable")
				return false
			}
			key = savedTimingKey(file, saved.ID, data)
		}
		if write {
			if *q.Revision != p.Revision || q.Key != key {
				failure(c, 409, "conflict")
				return false
			}
			if q.Delay == 0 {
				delete(offsets, key)
			} else {
				offsets[key] = cueOffset{float64(q.From) / 1000, float64(q.Delay) / 1000, 0}
			}
			shelf["timing"], _ = json.Marshal(offsets)
			p.Library, _ = json.Marshal(shelf)
			if !validShelf(p.Library) {
				failure(c, 409, "conflict")
				return false
			}
			p.Revision++
			if saveProfile(c, p) != nil {
				failure(c, 503, "unavailable")
				return false
			}
		}
		value := offsets[key]
		if value.Score != 0 {
			value.At = 0
		}
		c.JSON(200, gin.H{"key": key, "revision": p.Revision, "from_ms": int64(value.At*1000 + .5), "delay_ms": int64(value.Delay * 1000)})
		return false
	})
}
