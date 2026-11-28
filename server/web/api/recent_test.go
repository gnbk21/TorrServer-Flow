package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	sets "server/settings"
	"server/torr"
)

func TestRecentEndpointBatchesViewedAndPreservesShape(t *testing.T) {
	sets.Path = t.TempDir()
	sets.InitSets(false, false, false)
	t.Cleanup(sets.CloseDB)

	btSets := sets.BTsets()
	btSets.TrackTimecode = true
	sets.StoreBTsets(btSets)

	seasonHash := strings.Repeat("aa", 20)
	missingHash := strings.Repeat("bb", 20)

	var filesJSON []string
	for ep := 1; ep <= 10; ep++ {
		filesJSON = append(filesJSON, fmt.Sprintf(`{"id":%d,"path":"Show.S01E%02d.mkv","length":1000}`, ep, ep))
	}
	torr.AddTorrentDB(&torr.Torrent{
		TorrentSpec: &torr.TorrentSpec{InfoHash: torr.NewHashFromHex(seasonHash)},
		Title:       "Season Show",
		Data:        `{"TorrServer":{"Files":[` + strings.Join(filesJSON, ",") + `]}}`,
	})

	now := time.Now().UTC()
	prefix := fmt.Sprintf("sess-%d", now.UnixNano())
	sets.RecordRecentOpen(seasonHash, 1, prefix+"-1", now.Add(-4*time.Minute))
	sets.RecordRecentOpen(missingHash, 1, prefix+"-missing", now.Add(-3*time.Minute))
	sets.RecordRecentOpen(seasonHash, 2, prefix+"-2", now.Add(-2*time.Minute))
	sets.RecordRecentOpen(seasonHash, 99, prefix+"-bad-index", now.Add(-1*time.Minute))

	completed := true
	sets.SetViewed(&sets.Viewed{
		Hash:           seasonHash,
		FileIndex:      2,
		TimeCode:       42.5,
		Completed:      &completed,
		PositionSource: "internal_player",
	})

	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.GET("/flow/recent", recent)

	req := httptest.NewRequest(http.MethodGet, "/flow/recent", nil)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("GET /flow/recent status = %d, body = %s", rec.Code, rec.Body.String())
	}
	if cc := rec.Header().Get("Cache-Control"); cc != "private, no-store" {
		t.Fatalf("Cache-Control = %q", cc)
	}

	var body struct {
		SchemaVersion int  `json:"schema_version"`
		Enabled       bool `json:"enabled"`
		ReadOnly      bool `json:"read_only"`
		Items         []struct {
			Hash      string       `json:"hash"`
			FileIndex int          `json:"file_index"`
			FilePath  string       `json:"file_path"`
			Title     string       `json:"title"`
			Viewed    *sets.Viewed `json:"viewed,omitempty"`
		} `json:"items"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode /flow/recent response: %v", err)
	}
	if body.SchemaVersion != 1 || !body.Enabled || body.ReadOnly {
		t.Fatalf("unexpected envelope: %+v", body)
	}
	if len(body.Items) != 2 {
		t.Fatalf("len(items) = %d, want 2 (missing torrent and missing file index skipped): %+v", len(body.Items), body.Items)
	}
	if body.Items[0].FileIndex != 2 || body.Items[0].FilePath != "Show.S01E02.mkv" || body.Items[0].Title != "Season Show" {
		t.Fatalf("first item mismatch: %+v", body.Items[0])
	}
	if body.Items[0].Viewed == nil || body.Items[0].Viewed.TimeCode != 42.5 ||
		body.Items[0].Viewed.PositionSource != "internal_player" ||
		body.Items[0].Viewed.Completed == nil || !*body.Items[0].Viewed.Completed {
		t.Fatalf("first item viewed mismatch: %+v", body.Items[0].Viewed)
	}
	if body.Items[1].FileIndex != 1 || body.Items[1].Viewed != nil {
		t.Fatalf("second item mismatch: %+v", body.Items[1])
	}
}
