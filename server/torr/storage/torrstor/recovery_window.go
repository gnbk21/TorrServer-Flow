package torrstor

import (
	"server/flow"
	"sort"
	"time"
)

// Keep pressure local to the viewer. A cancellation, metadata request or one
// slow read alone must not consume a larger share of the urgent queue.
type recoveryWindow struct {
	last, boost, seek time.Time
	level             int
	delayMs           float64
}

func (r *recoveryWindow) wait(now time.Time, d time.Duration) {
	if d < 500*time.Millisecond {
		return
	}
	if !r.last.IsZero() && now.Sub(r.last) <= 15*time.Second {
		if now.Sub(r.boost) >= 3*time.Second {
			r.level = min(3, r.strength(now)+1)
			r.boost = now
		}
	} else {
		r.level = r.strength(now)
	}
	r.last = now
	r.delayMs = min(3000, max(float64(d.Milliseconds()), r.delayMs*.75))
}
func (r recoveryWindow) strength(now time.Time) int {
	if r.last.IsZero() || now.Before(r.last) {
		return 0
	}
	return max(0, r.level-int(now.Sub(r.last)/(15*time.Second)))
}
func (r recoveryWindow) extra(now time.Time) int {
	if !r.seek.IsZero() && now.Sub(r.seek) < 6*time.Second {
		return max(2, r.strength(now)*2)
	}
	return r.strength(now) * 2
}
func (c *Cache) recordSlowRead(group string, file int, d time.Duration) {
	c.flowMu.Lock()
	defer c.flowMu.Unlock()
	if g := c.flowGroups[group]; g != nil && g.fileIndex == file {
		g.recovery.wait(time.Now(), d)
	}
}
func (c *Cache) recoveryPressure() map[string]flow.CounterSnapshot {
	c.flowMu.Lock()
	defer c.flowMu.Unlock()
	now := time.Now()
	var out map[string]flow.CounterSnapshot
	for name, g := range c.flowGroups {
		if g.full || g.recovery.strength(now) == 0 || now.Sub(g.seen) > 30*time.Second {
			continue
		}
		if out == nil {
			out = make(map[string]flow.CounterSnapshot)
		}
		out[name] = flow.CounterSnapshot{RecentServerReadStalls: 2, RecentPieceWaitP95Ms: g.recovery.delayMs}
	}
	return out
}

// Consider only an imminent hole with verified data beyond it, two possible
// suppliers and a late request. Limit speculative frontiers to two per torrent.
func (c *Cache) recoveryCandidates(anchors map[string]int, rates map[string]float64, horizons map[string]int, ahead int, readers []*Reader) []int {
	c.flowMu.Lock()
	age := time.Since(c.flowScarceAt)
	if len(c.slowCandidates) == 0 || age < 0 || age > 2*time.Second || c.flowPaused || c.flowReconnect.Load() {
		c.flowMu.Unlock()
		return nil
	}
	candidates := c.slowCandidates // immutable until replaced by a new sample
	c.flowMu.Unlock()
	var out []int
	for _, r := range readers {
		ph, ok := anchors[r.group]
		rate := rates[r.group]
		if !ok || rate <= 0 || ph < int(r.file.Offset/c.PieceLength) || ph > r.fileLastPiece() {
			continue
		}
		end := min(ph+min(16, ahead), r.fileLastPiece(), c.NumPieces-1)
		if n, bounded := horizons[r.group]; bounded {
			end = min(end, ph+n-1)
		}
		for i := ph; i < end; i++ {
			if float64(i-ph)*float64(c.PieceLength) > rate*4 {
				break
			}
			if c.Have(i) {
				continue
			}
			if candidates[i] && c.Have(i+1) && (len(out) == 0 || out[0] != i) {
				out = append(out, i)
			}
			break
		}
		if len(out) == 2 {
			break
		}
	}
	sort.Ints(out)
	return out
}
