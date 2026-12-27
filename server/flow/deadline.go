package flow

import "math"

// GapDeadline protects the first hole and a short ramp behind it when real
// server read stalls or volatile delivery threaten the verified runway.
// Account for up to one partially consumed anchor piece. Preserve the native
// urgent horizon and never issue additional duplicate requests ourselves.
func GapDeadline(normal, position, gap int, piece int64, rate float64, waits CounterSnapshot, variable bool) int {
	if position <= 0 || position < gap || position > gap+3 || piece <= 0 || !(rate > 0) || math.IsInf(rate, 0) || (!variable && waits.RecentServerReadStalls < 2) {
		return normal
	}
	runway := float64(max(0, gap-1)) * float64(piece) * 1000 / rate
	margin := math.Min(6000, math.Max(1500, 2*waits.RecentPieceWaitP95Ms))
	if runway > margin+2000 {
		return normal
	}
	return min(normal, max(50+50*(position-gap), normal-int(margin)))
}

// DemandDeadline estimates when bytes ahead will be consumed. It preserves an
// immediate blocked piece and leaves ordinary priority work queued. Native
// deadlines may hedge stalled blocks; this is not a completion-order promise.
// qualifiedRate must come from metadata or stable consumption observations.
func DemandDeadline(position int, pieceLength int64, qualifiedRate float64) (int, bool) {
	if position <= 0 {
		return 0, true
	}
	if pieceLength <= 0 || qualifiedRate <= 0 || math.IsNaN(qualifiedRate) || math.IsInf(qualifiedRate, 0) {
		return 0, false
	}
	// Account for the native scheduler's one-second polling horizon. Bound far
	// deadlines so a slow/large-piece torrent still has a finite forward pipeline.
	due := float64(position)*float64(pieceLength)/qualifiedRate*1000 - 1000
	return int(math.Max(50, math.Min(30000, due))), true
}

// ScarceDeadline advances one near-future demand by at most a second. It never
// competes with deadline zero, never adds work beyond an existing reader window,
// and is only an experiment until controlled comparisons establish a benefit.
func ScarceDeadline(position, normal int, sole, variable, fresh bool) int {
	if position < 1 || position > 4 || !sole || !variable || !fresh || normal <= 50 {
		return normal
	}
	return max(50, normal-1000)
}
