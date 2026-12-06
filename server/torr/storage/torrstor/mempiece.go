package torrstor

import (
	"errors"
	"io"
	"sync"
)

const (
	memPageShift = 18 // 256 KiB = 16 * 16 KiB BitTorrent blocks
	memPageSize  = 1 << memPageShift
	memPageMask  = memPageSize - 1
)

type memPage [memPageSize]byte

var memPagePool = sync.Pool{
	New: func() any { return new(memPage) },
}

func acquireMemPage() *memPage {
	pg := memPagePool.Get().(*memPage)
	clear(pg[:])
	return pg
}

// MemPiece stores a piece's bytes in lazily allocated 256 KiB pooled pages so
// partial pieces in large-piece torrents only consume RAM proportional to
// arrived blocks and avoid multi-megabyte GC heap churn.
type MemPiece struct {
	piece     *Piece
	pages     []*memPage
	allocated int64
}

func newMemPiece(p *Piece) *MemPiece {
	return &MemPiece{piece: p}
}

func (m *MemPiece) WriteAt(b []byte, off int64) (int, error) {
	if off < 0 {
		return 0, io.ErrShortWrite
	}
	pl := m.piece.cache.PieceLength
	if pl <= 0 || off >= pl {
		return 0, io.ErrShortWrite
	}
	if int64(len(b)) > pl-off {
		b = b[:pl-off]
	}
	if len(b) == 0 {
		return 0, nil
	}
	numPages := int((pl + memPageSize - 1) >> memPageShift)
	if m.pages == nil {
		m.pages = make([]*memPage, numPages)
	}
	written := 0
	cur := off
	for len(b) > 0 {
		idx := int(cur >> memPageShift)
		pageOff := int(cur & memPageMask)
		pg := m.pages[idx]
		if pg == nil {
			pg = acquireMemPage()
			m.pages[idx] = pg
			pageBytes := int64(memPageSize)
			if rem := pl - int64(idx)*memPageSize; rem < pageBytes {
				pageBytes = rem
			}
			m.allocated += pageBytes
		}
		n := copy(pg[pageOff:], b)
		b = b[n:]
		cur += int64(n)
		written += n
	}
	return written, nil
}

func (m *MemPiece) ReadAt(b []byte, off int64) (int, error) {
	pl := m.piece.cache.PieceLength
	if len(m.pages) == 0 || m.allocated == 0 || off < 0 || off >= pl {
		return 0, io.EOF
	}
	if int64(len(b)) > pl-off {
		b = b[:pl-off]
	}
	if len(b) == 0 {
		return 0, io.EOF
	}
	read := 0
	cur := off
	for len(b) > 0 {
		idx := int(cur >> memPageShift)
		pageOff := int(cur & memPageMask)
		chunk := memPageSize - pageOff
		if chunk > len(b) {
			chunk = len(b)
		}
		if pg := m.pages[idx]; pg != nil {
			copy(b[:chunk], pg[pageOff:pageOff+chunk])
		} else {
			clear(b[:chunk])
		}
		b = b[chunk:]
		cur += int64(chunk)
		read += chunk
	}
	return read, nil
}

func (m *MemPiece) hasDataLocked() bool {
	return m != nil && m.allocated > 0
}

// allocatedLocked returns the heap capacity held by allocated pages.
// Caller must hold m.piece.mu (or access via Piece.CacheBytes).
func (m *MemPiece) allocatedLocked() int64 {
	if m == nil {
		return 0
	}
	return m.allocated
}

// AllocatedBytes returns the heap capacity held by allocated pages.
func (m *MemPiece) AllocatedBytes() int64 {
	if m == nil || m.piece == nil {
		return 0
	}
	m.piece.mu.RLock()
	defer m.piece.mu.RUnlock()
	return m.allocatedLocked()
}

func (m *MemPiece) writeToDiskLocked(dp *DiskPiece, limit int64) error {
	if m == nil || limit <= 0 {
		return nil
	}
	for idx, pg := range m.pages {
		if pg == nil {
			continue
		}
		pageStart := int64(idx) << memPageShift
		if pageStart >= limit {
			break
		}
		end := int64(memPageSize)
		if rem := limit - pageStart; rem < end {
			end = rem
		}
		if n, err := dp.WriteAt(pg[:end], pageStart); err != nil || int64(n) != end {
			return errors.New("cannot persist preparation piece")
		}
	}
	return nil
}

// Release returns all backing pages to the pool.
func (m *MemPiece) Release() {
	for i, pg := range m.pages {
		if pg != nil {
			m.pages[i] = nil
			memPagePool.Put(pg)
		}
	}
	m.pages = nil
	m.allocated = 0
}
