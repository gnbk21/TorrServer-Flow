package settings

import (
	"fmt"
	"strings"
	"sync"
	"testing"
)

func initTestBackend(t *testing.T, useBBolt bool) {
	t.Helper()
	Path = t.TempDir()
	globalBboltDB = nil
	globalJsonDB = nil
	InitSets(false, false, false)
	t.Cleanup(func() {
		CloseDB()
		globalBboltDB = nil
		globalJsonDB = nil
	})
	if !useBBolt {
		// Switch Viewed/FlowMetadata off bbolt onto JsonDB directly for backend parity checks.
		jdb := NewJsonDB()
		if jdb == nil {
			t.Fatal("NewJsonDB returned nil")
		}
		orig := tdb
		router := NewXPathDBRouter()
		if err := router.RegisterRoute(jdb, ""); err != nil {
			t.Fatal(err)
		}
		tdb = router
		t.Cleanup(func() {
			tdb = orig
		})
	}
}

func TestListViewedBatchParityAndConcurrency(t *testing.T) {
	for _, tc := range []struct {
		name   string
		bbolt  bool
	}{
		{name: "bbolt", bbolt: true},
		{name: "jsondb", bbolt: false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			initTestBackend(t, tc.bbolt)

			sets := BTsets()
			sets.TrackTimecode = true
			StoreBTsets(sets)

			seasonHash := strings.Repeat("a1", 20)
			movieHash := strings.Repeat("b2", 20)
			completedTrue := true

			// Seed a 200-episode season with mixed internal, client, completed, and legacy marks.
			for ep := 1; ep <= 200; ep++ {
				switch {
				case ep%5 == 0:
					SetViewed(&Viewed{Hash: seasonHash, FileIndex: ep, TimeCode: float64(ep * 10), Completed: &completedTrue, PositionSource: "internal_player"})
				case ep%2 == 0:
					SetViewed(&Viewed{Hash: seasonHash, FileIndex: ep, TimeCode: float64(ep * 5)})
				default:
					MarkViewed(seasonHash, ep)
				}
			}
			// Inject a legacy non-zero mark without metadata entry to preserve legacy_saved fallback.
			tdb.Set("Viewed", movieHash, []byte(`{"1":123.5}`))

			hashes := []string{"", seasonHash, movieHash, seasonHash, strings.Repeat("ff", 20)}
			batch := ListViewedBatch(hashes)

			if len(batch) != 3 {
				t.Fatalf("len(batch) = %d, want 3 distinct non-empty hashes", len(batch))
			}
			if len(batch[strings.Repeat("ff", 20)]) != 0 {
				t.Fatalf("missing hash returned %d entries, want 0", len(batch[strings.Repeat("ff", 20)]))
			}

			for _, hash := range []string{seasonHash, movieHash} {
				want := map[int]*Viewed{}
				for _, v := range ListViewed(hash) {
					want[v.FileIndex] = v
				}
				got := batch[hash]
				if len(got) != len(want) {
					t.Fatalf("%s batch len = %d, single len = %d", hash, len(got), len(want))
				}
				for _, v := range got {
					w, ok := want[v.FileIndex]
					if !ok {
						t.Fatalf("unexpected file_index %d", v.FileIndex)
					}
					if v.TimeCode != w.TimeCode || v.PositionSource != w.PositionSource {
						t.Fatalf("mismatch at %s[%d]: got %+v want %+v", hash, v.FileIndex, v, w)
					}
					if (v.Completed == nil) != (w.Completed == nil) || (v.Completed != nil && *v.Completed != *w.Completed) {
						t.Fatalf("Completed mismatch at %s[%d]: got %v want %v", hash, v.FileIndex, v.Completed, w.Completed)
					}
				}
			}

			// Verify concurrent SetViewed / MarkViewed writers alongside ListViewedBatch.
			var wg sync.WaitGroup
			wg.Add(3)
			go func() {
				defer wg.Done()
				for i := 1; i <= 30; i++ {
					SetViewed(&Viewed{Hash: seasonHash, FileIndex: i, TimeCode: float64(900 + i)})
				}
			}()
			go func() {
				defer wg.Done()
				for i := 1; i <= 30; i++ {
					MarkViewed(movieHash, i)
				}
			}()
			go func() {
				defer wg.Done()
				for i := 0; i < 30; i++ {
					res := ListViewedBatch([]string{seasonHash, movieHash})
					if len(res[seasonHash]) != 200 {
						t.Errorf("concurrent ListViewedBatch lost season entries: %d", len(res[seasonHash]))
						return
					}
				}
			}()
			wg.Wait()
		})
	}
}

func seedRecentViewedBenchmarkData(b *testing.B) []string {
	b.Helper()
	Path = b.TempDir()
	globalBboltDB = nil
	globalJsonDB = nil
	InitSets(false, false, false)
	b.Cleanup(func() {
		CloseDB()
		globalBboltDB = nil
		globalJsonDB = nil
	})

	sets := BTsets()
	sets.TrackTimecode = true
	StoreBTsets(sets)

	hashes := make([]string, 0, 200)
	h := fmt.Sprintf("%040x", 1)
	for ep := 1; ep <= 200; ep++ {
		SetViewed(&Viewed{Hash: h, FileIndex: ep, TimeCode: float64(ep * 15), PositionSource: "internal_player"})
		hashes = append(hashes, h)
	}
	return hashes
}

func BenchmarkRecentViewedPerRow200(b *testing.B) {
	hashes := seedRecentViewedBenchmarkData(b)
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		for idx, h := range hashes {
			ep := idx + 1
			for _, v := range ListViewed(h) {
				if v.FileIndex == ep {
					break
				}
			}
		}
	}
}

func BenchmarkRecentViewedBatch200(b *testing.B) {
	hashes := seedRecentViewedBenchmarkData(b)
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		byHash := ListViewedBatch(hashes)
		for idx, h := range hashes {
			ep := idx + 1
			for _, v := range byHash[h] {
				if v.FileIndex == ep {
					break
				}
			}
		}
	}
}
