package continuity

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"os"
	"strconv"
	"sync"
	"time"

	"server/diagnostics"
)

type File struct {
	Hash  string `json:"hash"`
	Index int    `json:"index"`
}

func (f File) Key() string { return f.Hash + ":" + strconv.Itoa(f.Index) }

type Bookmark struct {
	Revision int64 `json:"revision"`
	Position int64 `json:"position_ms"`
	Duration int64 `json:"duration_ms"`
	Watched  bool  `json:"watched"`
}
type Entry struct {
	File
	Bookmark
	At int64 `json:"at_ms"`
}
type record struct {
	Entry
	Manual int64
	Last   Event
	Undo   *Bookmark
}
type ledger struct {
	Records  map[string]record
	History  []Entry
	Imported bool
}
type Session struct {
	ID              string   `json:"session_id"`
	Expires         int64    `json:"expires_at_ms"`
	Progress        Bookmark `json:"progress"`
	file            File
	device          string
	issued, forward int64
	tick            time.Time
	closed          bool
}

// Each Store is permanently bound to one server state directory and identity.
// Sessions are deliberately process-local. A restart requires a new reservation.
type Store struct {
	mu    sync.Mutex
	path  string
	live  map[string]Session
	now   func() time.Time
	write func(string, []byte) error
}

func New(path string) *Store {
	return &Store{path: path, live: map[string]Session{}, now: time.Now, write: diagnostics.AtomicPrivateFile}
}

const Expired Decision = "expired"

func (s *Store) load() (ledger, error) {
	d := ledger{Records: map[string]record{}}
	data, err := os.ReadFile(s.path)
	if errors.Is(err, os.ErrNotExist) {
		return d, nil
	}
	if err != nil {
		return d, err
	}
	if json.Unmarshal(data, &d) != nil || d.Records == nil {
		return d, errors.New("invalid progress state")
	}
	return d, nil
}
func (s *Store) save(d ledger) error {
	b, e := json.Marshal(d)
	if e != nil {
		return e
	}
	return s.write(s.path, b)
}
func (s *Store) Snapshot() (map[string]Entry, []Entry, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	d, e := s.load()
	if e != nil {
		return nil, nil, e
	}
	out := make(map[string]Entry, len(d.Records))
	for k, r := range d.Records {
		out[k] = r.Entry
	}
	return out, d.History, nil
}
func (s *Store) Open(f File, device string) (Session, Decision) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := s.now()
	for id, v := range s.live {
		if v.Expires <= now.UnixMilli() {
			delete(s.live, id)
		}
	}
	if len(s.live) >= 512 {
		return Session{}, Unavailable
	}
	d, e := s.load()
	if e != nil {
		return Session{}, Unavailable
	}
	b := d.Records[f.Key()].Bookmark
	v := Session{ID: rand.Text(), Expires: now.Add(30 * time.Minute).UnixMilli(), Progress: b, file: f, device: device, issued: b.Revision}
	s.live[v.ID] = v
	return v, Apply
}
func (s *Store) Manage(id, device string, closeSession bool) (Session, Decision) {
	s.mu.Lock()
	defer s.mu.Unlock()
	v, ok := s.live[id]
	if !ok || v.device != device || s.now().UnixMilli() >= v.Expires {
		return Session{}, Expired
	}
	if closeSession {
		v.closed = true
		v.Expires = min(v.Expires, s.now().Add(time.Minute).UnixMilli())
	} else if v.closed {
		return Session{}, Expired
	} else {
		d, e := s.load()
		if e != nil {
			return Session{}, Unavailable
		}
		r := d.Records[v.file.Key()]
		if r.Revision != v.Progress.Revision {
			return Session{}, Stale
		}
		v.Expires = s.now().Add(30 * time.Minute).UnixMilli()
	}
	s.live[id] = v
	return v, Apply
}
func (s *Store) Revoke(device string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for id, v := range s.live {
		if v.device == device {
			delete(s.live, id)
		}
	}
}
func (d *ledger) put(r record, history bool) {
	d.Records[r.File.Key()] = r
	if !history {
		return
	}
	d.History = append(d.History, r.Entry)
	if len(d.History) > 5000 {
		d.History = d.History[len(d.History)-5000:]
	}
}
func (s *Store) Report(device string, event Event, tracking, history bool) (Bookmark, Decision) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !tracking {
		return Bookmark{}, Disabled
	}
	now := s.now()
	v, ok := s.live[event.SessionID]
	if !ok || v.device != device || v.closed || now.UnixMilli() >= v.Expires {
		return Bookmark{}, Expired
	}
	d, e := s.load()
	if e != nil {
		return Bookmark{}, Unavailable
	}
	r := d.Records[v.file.Key()]
	decision := Decide(State{Tracking: true, Revision: r.Revision, Writer: r.Last.SessionID, Last: r.Last, ManualRevision: r.Manual, IssuedAtRevision: v.issued}, event)
	if decision != Apply {
		return r.Bookmark, decision
	}
	if event.DurationMS == 0 && r.Duration > 0 && event.PositionMS > r.Duration {
		return r.Bookmark, Invalid
	}
	// Authoritative time is elapsed time, bounded by forward media motion.
	// Never credit a seek, a suspended device or an unexplained position jump.
	elapsed := now.Sub(v.tick).Milliseconds()
	delta := event.PositionMS - r.Position
	if r.Last.SessionID == event.SessionID && (r.Last.Kind == "playing" || r.Last.Kind == "checkpoint") && event.Kind == "checkpoint" && elapsed > 0 && elapsed <= 22000 && delta > 0 && delta <= 3*elapsed+1000 {
		v.forward += min(delta, elapsed)
	} else {
		v.forward = 0
	}
	r.File = v.file
	r.Position = event.PositionMS
	if event.DurationMS > 0 {
		r.Duration = event.DurationMS
	}
	// A transport EOF is also reported as "ended" by some clients.
	// Keep the bookmark on a truncated response with a known runtime.
	ended := event.Kind == "ended" && r.Duration > 0 && r.Position <= r.Duration && r.Duration-r.Position <= min(int64(2000), r.Duration/20)
	completed := ended || InCompletionWindow(r.Position, r.Duration, v.forward)
	changed := !r.Watched && completed
	r.Watched = r.Watched || completed
	r.Last = event
	r.Revision++
	r.At = now.UnixMilli()
	r.Undo = nil
	d.put(r, history && (changed || event.Kind == "pause" || event.Kind == "ended" || event.Kind == "exit"))
	if s.save(d) != nil {
		return Bookmark{}, Unavailable
	}
	v.tick = now
	v.Progress = r.Bookmark
	s.live[v.ID] = v
	return r.Bookmark, Apply
}

// Manual corrections never recycle an old revision, including undo and reset.
func (s *Store) Edit(files []File, kind string, expected int64, history bool) (Bookmark, Decision) {
	s.mu.Lock()
	defer s.mu.Unlock()
	d, e := s.load()
	if e != nil {
		return Bookmark{}, Unavailable
	}
	var result Bookmark
	if len(files) == 0 {
		return result, Invalid
	}
	for _, f := range files {
		r := d.Records[f.Key()]
		if expected >= 0 && expected != r.Revision {
			return r.Bookmark, Stale
		}
		previous := r.Bookmark
		switch kind {
		case "watched":
			r.Watched = true
		case "unwatched", "restart", "rewatch":
			r.Watched = false
			r.Position = 0
		case "clear":
			r.Position = 0
		case "undo":
			if r.Undo == nil {
				return r.Bookmark, Invalid
			}
			r.Bookmark = *r.Undo
		default:
			return r.Bookmark, Invalid
		}
		r.File = f
		r.Revision = previous.Revision + 1
		r.Manual = r.Revision
		r.Undo = &previous
		r.At = s.now().UnixMilli()
		r.Last = Event{}
		d.put(r, history)
		result = r.Bookmark
	}
	if s.save(d) != nil {
		return Bookmark{}, Unavailable
	}
	return result, Apply
}

// ForgetHistory never clears confirmed bookmarks or undo revisions.
func (s *Store) ForgetHistory(f File, all bool) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	d, e := s.load()
	if e != nil {
		return e
	}
	before := len(d.History)
	kept := d.History[:0]
	for _, row := range d.History {
		if !all && row.File != f {
			kept = append(kept, row)
		}
	}
	if len(kept) == before {
		return nil
	}
	d.History = kept
	return s.save(d)
}

func (s *Store) Import(items []Entry) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	d, e := s.load()
	if e != nil || d.Imported {
		return e
	}
	for _, item := range items {
		if _, ok := d.Records[item.File.Key()]; ok || item.Position < 0 || item.Duration < 0 || item.Duration > maxMediaMS || item.Position > maxMediaMS || (item.Duration > 0 && item.Position > item.Duration) {
			continue
		}
		item.Revision = 1
		d.put(record{Entry: item, Manual: 1}, false)
	}
	d.Imported = true
	return s.save(d)
}
