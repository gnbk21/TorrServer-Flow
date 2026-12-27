package torrstor

import (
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
