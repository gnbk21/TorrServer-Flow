package torrstor

import (
	"server/flow"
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
