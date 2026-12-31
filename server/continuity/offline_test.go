package continuity

import (
	"path/filepath"
	"testing"
)

func TestReconcileIndependentCopy(t *testing.T) {
	path := filepath.Join(t.TempDir(), "history")
	s := New(path)
	file := File{"movie", 1}
	apply := func(id string, base, pos int64, ended bool) Decision {
		_, d := s.Reconcile(file, id, base, pos, 600000, ended, true)
		return d
	}
	if apply("first", 0, 200000, false) != Apply {
		t.Fatal("first")
	}
	s = New(path)
	if apply("first", 0, 200000, false) != Duplicate || apply("first", 0, 210000, false) != Stale {
		t.Fatal("receipt")
	}
	if apply("old", 0, 180000, false) != Stale || apply("rewind", 1, 170000, false) != Apply {
		t.Fatal("rewind")
	}
	if apply("broken", 2, 180000, true) != Invalid {
		t.Fatal("premature EOF")
	}
	live, _ := s.Open(file, "online")
	if apply("third", 2, 600000, true) != Stale {
		t.Fatal("active viewer")
	}
	s.Manage(live.ID, "online", true)
	if apply("third", 2, 600000, true) != Apply {
		t.Fatal("end")
	}
	m, h, _ := s.Snapshot()
	if !m[file.Key()].Watched || len(h) != 3 {
		t.Fatal(m, h)
	}
	if _, d := s.Edit([]File{file}, "unwatched", 3, false); d != Apply || apply("third", 2, 600000, true) != Stale {
		t.Fatal("manual edit")
	}
}
