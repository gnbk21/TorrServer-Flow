package torrstor

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"

	"server/settings"
)

func TestPartialPieceRAMAccounting(t *testing.T) {
	const pieceLen = int64(16 << 20) // 16 MiB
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
		if got := p.CacheBytes(); got != memPageSize {
			c.mu.RUnlock()
			t.Fatalf("piece %d CacheBytes() = %d, want allocated page %d", i, got, memPageSize)
		}
	}
	c.mu.RUnlock()

	wantFilled := int64(numPieces) * memPageSize
	if got := c.Filled(); got != wantFilled {
		t.Fatalf("c.Filled() = %d, want allocated %d", got, wantFilled)
	}
}

func TestMemPieceCrossPageReadWriteAndRelease(t *testing.T) {
	const pieceLen = int64(4 << 20) // 4 MiB (16 pages of 256 KiB)

	prev := settings.BTsets()
	settings.StoreBTsets(&settings.BTSets{
		UseDisk:   false,
		CacheSize: 64 << 20,
	})
	t.Cleanup(func() { settings.StoreBTsets(prev) })

	s := NewStorage()
	h := mkHash(0xB8)
	s.callbackOpen(78, h, 2, pieceLen)
	t.Cleanup(func() { s.callbackClose(78) })

	c := s.CacheByHash(h)
	if c == nil {
		t.Fatal("missing cache")
	}

	crossOff := int64(memPageSize - 8192)
	crossData := bytes.Repeat([]byte{0x3c}, 24576)
	if n, err := c.writePiece(0, crossOff, crossData); err != nil || n != len(crossData) {
		t.Fatalf("cross-page WriteAt: n=%d err=%v", n, err)
	}
	farOff := int64(3*memPageSize + 4096)
	farData := bytes.Repeat([]byte{0x7e}, 4096)
	if n, err := c.writePiece(0, farOff, farData); err != nil || n != len(farData) {
		t.Fatalf("far-page WriteAt: n=%d err=%v", n, err)
	}

	p := c.pieces[0]
	if p == nil {
		t.Fatal("missing piece 0")
	}
	if got := p.CacheBytes(); got != 3*memPageSize {
		t.Fatalf("CacheBytes() = %d, want 3 pages (%d)", got, 3*memPageSize)
	}

	gotCross := make([]byte, len(crossData))
	if n, err := p.ReadAt(gotCross, crossOff); err != nil || n != len(crossData) || !bytes.Equal(gotCross, crossData) {
		t.Fatalf("cross-page ReadAt: n=%d err=%v match=%v", n, err, bytes.Equal(gotCross, crossData))
	}

	unwritten := make([]byte, 4096)
	if n, err := p.ReadAt(unwritten, int64(2*memPageSize)); err != nil || n != len(unwritten) {
		t.Fatalf("unwritten middle page ReadAt: n=%d err=%v", n, err)
	}
	for i, v := range unwritten {
		if v != 0 {
			t.Fatalf("unwritten page byte %d = %d, want 0", i, v)
		}
	}

	prepDir := t.TempDir()
	if err := c.configurePreparation(PreparationStorage{Root: prepDir, Ranges: map[string]PreparationRange{"job": {First: 0, Last: 0, Active: true}}}); err != nil {
		t.Fatalf("configurePreparation: %v", err)
	}
	diskData, err := os.ReadFile(filepath.Join(prepDir, hashHex(h), "0"))
	if err != nil {
		t.Fatalf("read migrated piece: %v", err)
	}
	if int64(len(diskData)) != pieceLen {
		t.Fatalf("migrated piece len = %d, want %d", len(diskData), pieceLen)
	}
	if !bytes.Equal(diskData[crossOff:crossOff+int64(len(crossData))], crossData) {
		t.Fatal("migrated cross-page bytes mismatch")
	}
	if !bytes.Equal(diskData[farOff:farOff+int64(len(farData))], farData) {
		t.Fatal("migrated far-page bytes mismatch")
	}

	// Verify Release clears AllocatedBytes and CacheBytes on a fresh RAM piece.
	if _, err := c.writePiece(1, 0, crossData[:4096]); err != nil {
		t.Fatalf("write piece 1: %v", err)
	}
	p1 := c.pieces[1]
	p1.wipe()
	if p1.mem.AllocatedBytes() != 0 || p1.CacheBytes() != 0 {
		t.Fatalf("after Release/wipe: alloc=%d cache=%d, want 0/0", p1.mem.AllocatedBytes(), p1.CacheBytes())
	}
}
