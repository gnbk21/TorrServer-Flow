package continuity

import (
	"errors"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestMigrationRetentionAndExpiry(t *testing.T) {
	s := New(filepath.Join(t.TempDir(), "state"))
	now := time.Now()
	s.now = func() time.Time { return now }
	a, b := File{"film", 1}, File{"film", 2}
	if e := s.Import([]Entry{{File: a, Bookmark: Bookmark{Position: 12345}}}); e != nil {
		t.Fatal(e)
	}
	if e := s.Import([]Entry{{File: b, Bookmark: Bookmark{Position: 555}}}); e != nil {
		t.Fatal(e)
	}
	rows, _, _ := s.Snapshot()
	if len(rows) != 1 || rows[a.Key()].Position != 12345 {
		t.Fatal(rows)
	}
	session, _ := s.Open(a, "d")
	now = now.Add(30 * time.Minute)
	if _, d := s.Manage(session.ID, "d", false); d != Expired {
		t.Fatal(d)
	}
	if _, d := s.Edit([]File{a, b}, "watched", -1, true); d != Apply {
		t.Fatal(d)
	}
	if e := s.ForgetHistory(a, false); e != nil {
		t.Fatal(e)
	}
	rows, h, _ := s.Snapshot()
	if len(h) != 1 || h[0].File != b || rows[a.Key()].Position != 12345 {
		t.Fatal(rows, h)
	}
	if e := s.ForgetHistory(File{}, true); e != nil {
		t.Fatal(e)
	}
	rows, h, _ = s.Snapshot()
	if len(h) != 0 || len(rows) != 2 {
		t.Fatal(rows, h)
	}
}

func TestDurableOwnership(t *testing.T) {
	path := filepath.Join(t.TempDir(), "state")
	s := New(path)
	f := File{"film", 1}
	a, _ := s.Open(f, "phone")
	e := Event{a.ID, 1, 0, "playing", 2521000, 7200000}
	if _, d := s.Report("other", e, true, true); d != Expired {
		t.Fatal(d)
	}
	if _, d := s.Report("phone", e, false, true); d != Disabled {
		t.Fatal(d)
	}
	if _, d := s.Report("phone", e, true, true); d != Apply {
		t.Fatal(d)
	}
	e = Event{a.ID, 2, 1, "pause", 2537000, 7200000}
	if _, d := s.Report("phone", e, true, true); d != Apply {
		t.Fatal(d)
	}
	if _, d := s.Report("phone", e, true, true); d != Duplicate {
		t.Fatal(d)
	}
	s = New(path)
	b, _ := s.Open(f, "pc")
	if b.Progress.Position != 2537000 {
		t.Fatal(b)
	}
	if _, d := s.Report("pc", Event{b.ID, 1, 2, "playing", 2537000, 7200000}, true, true); d != Apply {
		t.Fatal(d)
	}
	if _, d := s.Report("pc", Event{b.ID, 2, 3, "seeked", 2220000, 7200000}, true, true); d != Apply {
		t.Fatal(d)
	}
	if _, d := s.Report("phone", e, true, true); d != Expired {
		t.Fatal(d)
	}
	save := s.write
	s.write = func(string, []byte) error { return errors.New("full") }
	if _, d := s.Edit([]File{f}, "restart", 4, true); d != Unavailable {
		t.Fatal(d)
	}
	s.write = save
	if b, _ := s.Open(f, "pc"); b.Progress.Position != 2220000 {
		t.Fatal(b)
	}
	if _, d := s.Edit([]File{f}, "restart", 4, true); d != Apply {
		t.Fatal(d)
	}
	if _, d := s.Report("pc", Event{b.ID, 3, 4, "pause", 999, 7200000}, true, true); d != Overridden {
		t.Fatal(d)
	}
	if v, d := New(path).Edit([]File{f}, "undo", 5, true); d != Apply || v.Position != 2220000 || v.Revision != 6 {
		t.Fatal(v, d)
	}
}
func TestWritersRaceAndCompletion(t *testing.T) {
	s := New(filepath.Join(t.TempDir(), "state"))
	now := time.Now()
	s.now = func() time.Time { return now }
	var count atomic.Int32
	var group sync.WaitGroup
	var sessions []Session
	for range 12 {
		v, _ := s.Open(File{"a", 2}, "pc")
		sessions = append(sessions, v)
	}
	for _, v := range sessions {
		group.Go(func() {
			if _, d := s.Report("pc", Event{v.ID, 1, 0, "playing", 0, 123000}, true, false); d == Apply {
				count.Add(1)
			}
		})
	}
	group.Wait()
	if count.Load() != 1 {
		t.Fatal(count.Load())
	}
	v, _ := s.Open(File{"a", 1}, "pc")
	s.Report("pc", Event{v.ID, 1, 0, "playing", 110000, 125000}, true, false)
	now = now.Add(11 * time.Second)
	b, d := s.Report("pc", Event{v.ID, 2, 1, "checkpoint", 121000, 125000}, true, false)
	if d != Apply || !b.Watched {
		t.Fatal(b, d)
	}
	now = now.Add(time.Hour)
	if _, d := s.Manage(v.ID, "pc", false); d != Expired {
		t.Fatal(d)
	}
}

func TestPrematureEOFStaysResumable(t *testing.T) {
	s := New(filepath.Join(t.TempDir(), "state"))
	f := File{"movie", 1}
	session, _ := s.Open(f, "web")
	for i, step := range []struct {
		kind          string
		pos, duration int64
		watched       bool
	}{
		{"playing", 1000, 0, false},
		{"ended", 5000, 0, false},
		{"playing", 10000, 600000, false},
		{"ended", 55000, 0, false},
		{"playing", 55000, 600000, false},
		{"ended", 599500, 600000, true},
	} {
		b, d := s.Report("web", Event{session.ID, int64(i + 1), int64(i), step.kind, step.pos, step.duration}, true, true)
		if d != Apply || b.Watched != step.watched || b.Position != step.pos {
			t.Fatalf("step %d: %+v %s", i, b, d)
		}
	}
}
