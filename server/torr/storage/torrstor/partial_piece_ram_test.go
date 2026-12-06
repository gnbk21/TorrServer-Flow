package torrstor

import (
	"bytes"
	"testing"

	"server/settings"
)

func TestPartialPieceRAMAccounting(t *testing.T) {
	const pieceLen = int64(8 << 20) // 8 MiB
	const numPieces = 16

	prev := settings.BTsets()
	settings.StoreBTsets(&settings.BTSets{
		UseDisk:   false,
		CacheSize: 64 << 20, // 64 MiB
	})
	t.Cleanup(func() { settings.StoreBTsets(prev) })

	s := NewStorage()
	h := mkHash(0xB7)
	s.callbackOpen(77, h, numPieces, pieceLen)
	t.Cleanup(func() { s.callbackClose(77) })

	c := s.CacheByHash(h)
	if c == nil {
		t.Fatal("missing cache for opened hash")
	}

	block := bytes.Repeat([]byte{0x5a}, pieceBlockSize)
	for i := 0; i < numPieces; i++ {
		if n, err := c.writePiece(i, 0, block); err != nil || n != len(block) {
			t.Fatalf("writePiece(%d): n=%d err=%v", i, n, err)
		}
	}

	c.mu.RLock()
	for i := 0; i < numPieces; i++ {
		p := c.pieces[i]
		if p == nil {
			c.mu.RUnlock()
			t.Fatalf("missing piece %d", i)
		}
		if got := p.SizeBytes(); got != pieceBlockSize {
			c.mu.RUnlock()
			t.Fatalf("piece %d SizeBytes() = %d, want logical size %d", i, got, pieceBlockSize)
		}
		if got := p.CacheBytes(); got != pieceLen {
			c.mu.RUnlock()
			t.Fatalf("piece %d CacheBytes() = %d, want allocated %d", i, got, pieceLen)
		}
	}
	c.mu.RUnlock()

	wantFilled := int64(numPieces) * pieceLen
	if got := c.Filled(); got != wantFilled {
		t.Fatalf("c.Filled() = %d, want allocated %d", got, wantFilled)
	}
}
