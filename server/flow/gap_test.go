package flow

import "testing"

func TestGapDeadline(t *testing.T) {
	for _, tc := range []struct {
		pos, gap, stalls, want int
		variable               bool
	}{
		{1, 1, 0, 3000, false}, {1, 1, 2, 1000, false}, {1, 1, 0, 1000, true}, {2, 1, 3, 1000, false}, {5, 1, 2, 3000, false}, {10, 10, 2, 3000, false}, {0, 0, 3, 3000, true},
	} {
		if got := GapDeadline(3000, tc.pos, tc.gap, 2<<20, 2<<20, CounterSnapshot{RecentServerReadStalls: int64(tc.stalls), RecentPieceWaitP95Ms: 1000}, tc.variable); got != tc.want {
			t.Fatal(tc, got)
		}
	}
}
