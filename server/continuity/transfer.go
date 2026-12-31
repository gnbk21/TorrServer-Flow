package continuity

// Transfer checks the live writer and the prepared session under one lock.
// A receiver may open a speculative session but may not write until committed.
func (s *Store) Transfer(f File, from, to, sender, receiver string, revision int64, commit bool) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	source, ok := s.live[from]
	now := s.now().UnixMilli()
	if !ok || source.device != sender || source.closed || source.file != f || now >= source.Expires || sender == receiver {
		return false
	}
	d, err := s.load()
	if err != nil {
		return false
	}
	item := d.Records[f.Key()]
	if item.Last.SessionID != from || item.Revision != revision || source.Progress.Revision != revision {
		return false
	}
	if to != "" {
		target, ok := s.live[to]
		if !ok || target.device != receiver || target.closed || target.file != f || target.Progress.Revision != revision || now >= target.Expires {
			return false
		}
	} else if commit {
		return false
	}
	if commit {
		delete(s.live, from)
	}
	return true
}
