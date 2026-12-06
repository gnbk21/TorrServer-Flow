//go:build gst

package gstreamer

import (
	"testing"
	"time"
)

const testSessionHash = "d9c69fc5a6d501c1022cad09df463e6083b3514d"

func TestTaskIDForSession(t *testing.T) {
	if got := taskIDFor(testSessionHash, ""); got != testSessionHash {
		t.Fatalf("no session: %q", got)
	}
	if got := taskIDFor(testSessionHash, "ab12"); got != testSessionHash+".ab12" {
		t.Fatalf("session: %q", got)
	}
	if HashOfTaskID(testSessionHash+".ab12") != testSessionHash || HashOfTaskID(testSessionHash) != testSessionHash {
		t.Fatal("HashOfTaskID")
	}
	for _, bad := range []string{"", "a.b", "a/b", "../x", "x y", string(make([]byte, 65))} {
		if validSession(bad) {
			t.Fatalf("session %q accepted", bad)
		}
	}
	if !validSession("Ab-9_z") {
		t.Fatal("valid session rejected")
	}
}

func TestSessionsAreIndependentTasks(t *testing.T) {
	now := time.Now().UTC()
	a, ra := newTrackedTask(testSessionHash+".a", now)
	b, rb := newTrackedTask(testSessionHash+".b", now)
	other, ro := newTrackedTask("0000000000000000000000000000000000000000.a", now)
	service := &Service{tasks: map[string]*Task{a.ID: a, b.ID: b, other.ID: other}}

	if !service.TryRemove(a.ID) || !ra.disposed.Load() {
		t.Fatal("own task not removed")
	}
	if service.tasks[b.ID] != b || rb.disposed.Load() {
		t.Fatal("other viewer's task was touched")
	}
	if !service.hasTasksForHash(testSessionHash) {
		t.Fatal("hasTasksForHash: viewer b still streams")
	}
	if service.TryRemove(testSessionHash) {
		t.Fatal("bare hash removed a viewer's task")
	}
	if service.GetAnyForHash(testSessionHash) != b {
		t.Fatal("GetAnyForHash")
	}
	if !service.RemoveTorrent(testSessionHash) || !rb.disposed.Load() || len(service.tasks) != 1 || ro.disposed.Load() {
		t.Fatal("RemoveTorrent")
	}
}
