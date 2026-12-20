// Package continuity contains the decision rules for a single profile and file.
// The caller must authenticate and bind a live session, serialize decisions,
// and commit the event and bookmark together before acknowledging an update.
package continuity

const maxSafeInteger = 1<<53 - 1
const maxMediaMS = 7 * 24 * 60 * 60 * 1000

// Event positions are confirmed player samples on the original media timeline.
type Event struct {
	SessionID        string `json:"session_id"`
	Sequence         int64  `json:"sequence"`
	ExpectedRevision int64  `json:"expected_revision"`
	Kind             string `json:"event"`
	PositionMS       int64  `json:"position_ms"`
	DurationMS       int64  `json:"duration_ms"`
}

// State includes only trusted facts from the server. IssuedAtRevision belongs
// to the incoming session. A manual override also clears the active writer.
type State struct {
	Tracking         bool
	Revision         int64
	ManualRevision   int64
	IssuedAtRevision int64
	Writer           string
	Last             Event
}

type Decision string

const (
	Apply       Decision = "applied"
	Duplicate   Decision = "duplicate"
	Stale       Decision = "stale"
	Overridden  Decision = "manually_overridden"
	Disabled    Decision = "tracking_disabled"
	Invalid     Decision = "invalid_request"
	Unavailable Decision = "unavailable"
)

// Decide never changes state. Only Apply advances the revision. A session
// reserved before another write must refresh before it can take ownership.
func Decide(s State, e Event) Decision {
	if !s.Tracking {
		return Disabled
	}
	if e.SessionID == "" || e.Sequence < 1 || e.Sequence > maxSafeInteger ||
		e.ExpectedRevision < 0 || e.ExpectedRevision > maxSafeInteger ||
		e.PositionMS < 0 || e.PositionMS > maxMediaMS || e.DurationMS < 0 ||
		e.DurationMS > maxMediaMS || (e.DurationMS > 0 && e.PositionMS > e.DurationMS) {
		return Invalid
	}
	switch e.Kind {
	case "playing", "checkpoint", "seeked", "pause", "ended", "exit":
	default:
		return Invalid
	}
	if s.IssuedAtRevision < s.ManualRevision || e.ExpectedRevision < s.ManualRevision {
		return Overridden
	}
	if s.Writer == e.SessionID {
		if s.Last == e {
			return Duplicate
		}
		if e.Sequence <= s.Last.Sequence {
			return Stale
		}
	} else if e.Kind != "playing" || s.IssuedAtRevision != s.Revision {
		return Stale
	}
	if e.ExpectedRevision != s.Revision {
		return Stale
	}
	if s.Revision >= maxSafeInteger {
		return Unavailable
	}
	return Apply
}

// InCompletionWindow is the automatic completion rule. Supply confirmed,
// uninterrupted forward time since the most recent seek or interruption.
// Genuine end and explicit user actions are independent of this rule.
func InCompletionWindow(positionMS, durationMS, forwardMS int64) bool {
	if durationMS < 120000 || durationMS > maxMediaMS ||
		positionMS < 0 || positionMS > durationMS || forwardMS < 10000 {
		return false
	}
	return durationMS-positionMS <= min(durationMS/20, 120000)
}
