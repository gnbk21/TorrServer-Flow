package continuity

// Reconcile commits one confirmed offline position, never a percentage inferred
// from downloaded bytes. A matching retry can be acknowledged after a restart.
func (s *Store) Reconcile(f File, tx string, base, position, duration int64, ended, history bool) (Bookmark, Decision) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if tx == "" || base < 0 || position < 0 || duration <= 0 || duration > maxMediaMS || position > duration ||
		(ended && duration-position > min(int64(2000), duration/20)) {
		return Bookmark{}, Invalid
	}
	d, err := s.load()
	if err != nil {
		return Bookmark{}, Unavailable
	}
	r := d.Records[f.Key()]
	event := Event{SessionID: "offline:" + tx, ExpectedRevision: base, PositionMS: position, DurationMS: duration, Kind: "checkpoint"}
	if ended {
		event.Kind = "ended"
	}
	if r.Last == event {
		return r.Bookmark, Duplicate
	}
	if base != r.Revision || (r.Duration > 0 && (duration > r.Duration+2000 || duration < r.Duration-2000)) {
		return r.Bookmark, Stale
	}
	now := s.now().UnixMilli()
	for _, v := range s.live {
		if v.file == f && !v.closed && v.Expires > now {
			return r.Bookmark, Stale
		}
	}
	previous := r.Bookmark
	r.File = f
	r.Revision++
	r.At = now
	r.Manual = r.Revision
	r.Position = position
	r.Duration = duration
	r.Watched = ended
	r.Last = event
	r.Undo = &previous
	d.put(r, history)
	if s.save(d) != nil {
		return Bookmark{}, Unavailable
	}
	return r.Bookmark, Apply
}
