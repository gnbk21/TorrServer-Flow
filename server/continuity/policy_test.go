package continuity

import (
	"encoding/json"
	"os"
	"testing"
)

func TestPauseRewindContract(t *testing.T) {
	data, err := os.ReadFile("../../docs/development/continuity/pause-rewind.json")
	if err != nil {
		t.Fatal(err)
	}
	type bookmark struct {
		Revision int64
		Position int64 `json:"position_ms"`
		Duration int64 `json:"duration_ms"`
		Watched  bool
	}
	var fixture struct {
		Steps []struct {
			Name     string
			Request  Event
			Response struct {
				Status   Decision
				Progress bookmark
			}
		}
	}
	if err = json.Unmarshal(data, &fixture); err != nil {
		t.Fatal(err)
	}
	if len(fixture.Steps) == 0 {
		t.Fatal("missing steps")
	}
	state := State{Tracking: true}
	issued := map[string]int64{}
	var saved bookmark
	for _, step := range fixture.Steps {
		e := step.Request
		if _, exists := issued[e.SessionID]; !exists {
			issued[e.SessionID] = state.Revision
		}
		state.IssuedAtRevision = issued[e.SessionID]
		got := Decide(state, e)
		if got != step.Response.Status {
			t.Fatalf("%s: got %s, want %s", step.Name, got, step.Response.Status)
		}
		if got == Apply {
			state.Revision++
			state.Writer, state.Last = e.SessionID, e
			saved = bookmark{state.Revision, e.PositionMS, e.DurationMS, false}
		}
		if saved != step.Response.Progress {
			t.Fatalf("%s: got %+v, want %+v", step.Name, saved, step.Response.Progress)
		}
	}
}

func TestGuards(t *testing.T) {
	s := State{Tracking: true, Revision: 3, IssuedAtRevision: 3}
	e := Event{SessionID: "phone-session-0000000001", Sequence: 1, ExpectedRevision: 3, Kind: "playing"}
	check := func(state State, event Event, want Decision) {
		t.Helper()
		if got := Decide(state, event); got != want {
			t.Fatalf("%+v %+v: got %s, want %s", state, event, got, want)
		}
	}
	check(State{}, e, Disabled)
	for _, kind := range []string{"requested", "buffering", "seek_failed", "bytes", "estimate"} {
		invalid := e
		invalid.Kind = kind
		check(s, invalid, Invalid)
	}
	for _, kind := range []string{"checkpoint", "seeked", "pause", "ended", "exit"} {
		early := e
		early.Kind = kind
		check(s, early, Stale)
	}
	bad := e
	bad.PositionMS, bad.DurationMS = 60001, 60000
	check(s, bad, Invalid)
	bad.PositionMS, bad.DurationMS = -1, 0
	check(s, bad, Invalid)
	bad.PositionMS, bad.Sequence = 0, 0
	check(s, bad, Invalid)
	s.IssuedAtRevision = 2
	check(s, e, Stale)
	s.ManualRevision = 3
	check(s, e, Overridden)
	s.IssuedAtRevision = 3
	check(s, e, Apply)
	s.Revision, s.IssuedAtRevision, e.ExpectedRevision = maxSafeInteger, maxSafeInteger, maxSafeInteger
	check(s, e, Unavailable)
}

func TestCompletion(t *testing.T) {
	for _, c := range []struct {
		position, duration, forward int64
		want                        bool
	}{
		{119999, 119999, 20000, false},
		{113999, 120000, 10000, false},
		{114000, 120000, 10000, true},
		{10679999, 10800000, 10000, false},
		{10680000, 10800000, 10000, true},
		{10799000, 10800000, 9999, false},
		{10800001, 10800000, 10000, false},
		{200000, 0, 10000, false},
	} {
		if got := InCompletionWindow(c.position, c.duration, c.forward); got != c.want {
			t.Errorf("%+v: got %v", c, got)
		}
	}
}
