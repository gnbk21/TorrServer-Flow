package torrstor

import "time"

// Keep the decision local to this cache. A later clean torrent starts in
// responsive mode. Mirror and reuse verification requirements remain intact.
func (c *Cache) AfterHashFailure() { c.verifiedReads.Store(true) }

// A finished native piece can be waiting for its completion alert. Do not
// immediately discard it and download it again. The parked reader retains
// its existing bounded reconciliation tick for a genuinely stale have bit.
func (c *Cache) pendingVerification(index int) bool {
	c.mu.RLock()
	p := c.pieces[index]
	c.mu.RUnlock()
	if p == nil {
		return false
	}
	p.mu.RLock()
	defer p.mu.RUnlock()
	return p.complete || p.hashRecovery || p.size >= p.expectedSize()
}

const reconnectGrace = 30 * time.Second

// An open from a mobile decoder can be followed by several index requests.
// Let the original reserve overlap the new reader briefly. Neither repeated
// probes nor concurrent opens may extend this deadline.
func (c *Cache) BeginReconnect() {
	c.preloadMu.Lock()
	defer c.preloadMu.Unlock()
	if limit := time.Now().Add(reconnectGrace); c.warmUntil.After(limit) {
		c.warmUntil = limit
	}
}

// A single bounded range of resident pieces, including recent keyframes
// behind the last delivered byte. It starts no downloads and has no effect
// on which range an explicit seek requests.
func (c *Cache) RememberPlayback(base, length, offset, budget int64, ttl time.Duration, probe bool) {
	plen := c.PieceLength
	if plen <= 0 || budget < plen || ttl <= 0 || base < 0 || length <= 0 || offset < 0 || offset > length || length > int64(^uint64(0)>>1)-base {
		return
	}
	first, last := int(base/plen), int((base+length-1)/plen)
	if last >= c.NumPieces {
		return
	}
	pieces := int(min(int64(last-first+1), budget/plen))
	pivot := int((base + max(int64(0), offset-1)) / plen)
	lo := max(first, min(pivot-pieces/2, last-pieces+1))
	c.preloadMu.Lock()
	defer c.preloadMu.Unlock()
	now := time.Now()
	if probe && now.Before(c.warmUntil) {
		return
	}
	c.warmProtect = [2]int{lo, lo + pieces - 1}
	c.warmUntil = now.Add(ttl)
}
