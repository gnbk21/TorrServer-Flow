package torrstor

import (
	"server/lt"
	"testing"
	"time"
)

func TestRecoveryWindow(t *testing.T) {
	var r recoveryWindow
	now := time.Now()
	r.wait(now, 499*time.Millisecond)
	r.wait(now, time.Second)
	if r.extra(now) != 0 {
		t.Fatal("single wait")
	}
	for i := 1; i <= 6; i++ {
		now = now.Add(4 * time.Second)
		r.wait(now, time.Second)
	}
	if r.extra(now) != 6 || r.extra(now.Add(16*time.Second)) != 4 || r.extra(now.Add(46*time.Second)) != 0 {
		t.Fatal("cap or decay", r)
	}
	r = recoveryWindow{seek: now}
	if r.extra(now) != 2 || r.extra(now.Add(7*time.Second)) != 0 {
		t.Fatal("seek")
	}
}

func TestSpeculativeRecoveryRequiresFreshIndependentSuppliers(t *testing.T) {
	c := mkCache(t, 4*pieceLen)
	if _, err := c.writePiece(1, 0, make([]byte, pieceLen)); err != nil {
		t.Fatal(err)
	}
	c.SignalPieceComplete(1)
	r := &Reader{cache: c, group: "x", file: FileInfo{Length: 4 * pieceLen}}
	sample := lt.SparseSnapshot{Known: true, SampledAtMs: time.Now().UnixMilli(), Windows: []lt.SparseWindow{{Availability: []int{2}}}, Urgent: []lt.UrgentPiece{{Requested: 1, OldestRequestAgeMs: 2000}}}
	check := func(want int) {
		t.Helper()
		c.SetScarceEvidence(sample)
		got := c.recoveryCandidates(map[string]int{"x": 0}, map[string]float64{"x": float64(pieceLen)}, nil, 3, []*Reader{r})
		if len(got) != want {
			t.Fatalf("want %d got %v", want, got)
		}
	}
	check(1)
	sample.Urgent[0].DuplicateRequests = 1
	check(0)
	sample.Urgent[0].DuplicateRequests = 0
	sample.Windows[0].Availability[0] = 1
	check(0)
	sample.Windows[0].Availability[0] = 2
	sample.Urgent[0].ReceivingBlocks = 1
	check(0)
	sample.Urgent[0].ReceivingBlocks = 0
	sample.Truncated = true
	check(0)
	sample.Truncated = false
	sample.SampledAtMs -= 3000
	check(0)
}
