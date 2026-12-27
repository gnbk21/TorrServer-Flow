package torrstor

import (
	"bytes"
	"context"
	"server/settings"
	"testing"
	"time"
)

func TestFailedVideoRecovery(t *testing.T) {
	old := settings.BTsets()
	settings.StoreBTsets(&settings.BTSets{CacheSize: 1 << 20})
	t.Cleanup(func() { settings.StoreBTsets(old) })
	s := NewStorage()
	hash := mkHash(0x72)
	s.callbackOpen(42, hash, 3, 2*pieceBlockSize)
	defer s.callbackClose(42)
	s.callbackSize(42, 6*pieceBlockSize)
	c := s.CacheByHash(hash)
	data := bytes.Repeat([]byte{0x31}, 2*pieceBlockSize)
	write := func(i int, b []byte) {
		t.Helper()
		if n, e := s.callbackWrite(42, i, 0, b); n != len(b) || e != nil {
			t.Fatal(n, e)
		}
	}
	write(0, data)
	if c.readableAt(0, 0) == 0 {
		t.Fatal("clean stream unnecessarily blocked")
	}
	s.callbackClearPiece(42, 0)
	write(0, data[:pieceBlockSize])
	if n, _ := c.readStreamPiece(0, 0, make([]byte, 32)); n != 0 {
		t.Fatal("retry escaped before verification")
	}
	if n, _ := c.ContiguousBuffers(0, int64(len(data))); n != 0 {
		t.Fatal("failed bytes counted as buffer")
	}
	c.AfterHashFailure()
	c.SignalPieceComplete(0)
	write(1, data)
	if !c.pendingVerification(1) || c.pendingVerification(2) || c.readableAt(1, 0) != 0 {
		t.Fatal("incorrect pending gate")
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	ready := make(chan bool, 1)
	go func() { ready <- c.WaitForBytes(ctx, 1, 0) }()
	select {
	case <-ready:
		t.Fatal("unverified bytes released")
	case <-time.After(10 * time.Millisecond):
	}
	c.SignalPieceComplete(1)
	if !<-ready {
		t.Fatal("reader never woke up")
	}
	if r, v := c.ContiguousBuffers(0, int64(len(data)*2)); r != int64(len(data)*2) || v != r {
		t.Fatal(r, v)
	}
}

func TestProbeSequenceKeepsReconnectReserve(t *testing.T) {
	c := &Cache{PieceLength: 2 << 20, NumPieces: 50000}
	c.RememberPlayback(0, 86<<30, 34<<30, 128<<20, time.Minute, false)
	before := c.warmProtect
	if before[1]-before[0]+1 != 64 || before[0] >= 17408 || before[1] <= 17408 {
		t.Fatal(before)
	}
	c.BeginReconnect()
	until := c.warmUntil
	if time.Until(until) > reconnectGrace || time.Until(until) <= 0 {
		t.Fatal(until)
	}
	for _, pos := range []int64{8 << 20, 86 << 30, 7 << 20} {
		c.BeginReconnect()
		c.RememberPlayback(0, 86<<30, pos, 128<<20, time.Minute, true)
		if c.warmProtect != before || c.warmUntil != until {
			t.Fatal("probe displaced or renewed resume range")
		}
	}
	c.RememberPlayback(0, 86<<30, 50<<30, 32<<20, time.Minute, false)
	if c.warmProtect == before || c.warmProtect[1]-c.warmProtect[0]+1 != 16 {
		t.Fatal("real seek ignored")
	}
	c.ClearWarmReserve()
	if !c.warmUntil.IsZero() {
		t.Fatal("global pressure cannot release reserve")
	}
}
