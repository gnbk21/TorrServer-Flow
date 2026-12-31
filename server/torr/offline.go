package torr

import (
	"context"
	"errors"
	"io"
	"server/settings"
)

const OfflineChunk = 4 << 20

// Read one bounded range through the same piece-backed reader as normal playback.
// Do not create a watch session, update the bookmark or issue a bearer link.
func (t *Torrent) OfflineRange(ctx context.Context, index int, offset, length int64, group string) ([]byte, error) {
	unavailable := errors.New("offline range unavailable")
	if ctx.Err() != nil || FlowIsPaused() || t == nil || !t.beginStream() {
		return nil, unavailable
	}
	defer t.endStream()
	f := t.fileByID(index)
	if f == nil || f.Length != length || offset < 0 || offset >= length || offset%OfflineChunk != 0 ||
		(settings.MaxSize > 0 && length > int64(settings.MaxSize)) {
		return nil, unavailable
	}
	r := t.NewReaderGroup(f, group)
	if r == nil {
		return nil, unavailable
	}
	defer t.CloseReader(r)
	gate, ok := r.(interface{ RequireVerified() })
	if !ok {
		return nil, unavailable
	}
	gate.RequireVerified()
	r.SetContext(ctx)
	r.SetReadahead(0)
	if pos, err := r.Seek(offset, io.SeekStart); err != nil || pos != offset {
		return nil, unavailable
	}
	buf := make([]byte, min(int64(OfflineChunk), length-offset))
	if _, err := io.ReadFull(r, buf); err != nil {
		return nil, err
	}
	return buf, ctx.Err()
}
