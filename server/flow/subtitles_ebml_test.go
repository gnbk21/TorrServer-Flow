package flow

import (
	"bytes"
	"encoding/binary"
	"testing"
)

func ebmlVintLen(n uint64) []byte {
	return []byte{0x80 | byte(n)}
}

func ebmlEl(id uint32, body []byte) []byte {
	var idBytes []byte
	switch {
	case id <= 0xff:
		idBytes = []byte{byte(id)}
	case id <= 0xffff:
		idBytes = make([]byte, 2)
		binary.BigEndian.PutUint16(idBytes, uint16(id))
	case id <= 0xffffff:
		idBytes = []byte{byte(id >> 16), byte(id >> 8), byte(id)}
	default:
		idBytes = make([]byte, 4)
		binary.BigEndian.PutUint32(idBytes, id)
	}
	out := append(idBytes, ebmlVintLen(uint64(len(body)))...)
	return append(out, body...)
}

func TestParseMatroskaSubtitleTracks(t *testing.T) {
	videoTrack := ebmlEl(0xae, append(ebmlEl(0x83, []byte{1}), ebmlEl(0x86, []byte("V_MPEG4/ISO/AVC"))...))
	audioTrack := ebmlEl(0xae, append(ebmlEl(0x83, []byte{2}), ebmlEl(0x86, []byte("A_AAC"))...))
	subBody := append(ebmlEl(0x83, []byte{0x11}), ebmlEl(0x86, []byte("S_TEXT/UTF8"))...)
	subBody = append(subBody, ebmlEl(0x22b59c, []byte("rus"))...)
	subBody = append(subBody, ebmlEl(0x55aa, []byte{1})...)
	subBody = append(subBody, ebmlEl(0x536e, []byte("Russian Forced (SDH)"))...)
	subTrack := ebmlEl(0xae, subBody)

	pgsSub := ebmlEl(0xae, append(ebmlEl(0x83, []byte{0x11}), ebmlEl(0x86, []byte("S_HDMV/PGS"))...))

	tracks := ebmlEl(0x1654ae6b, append(append(append(videoTrack, audioTrack...), subTrack...), pgsSub...))
	segment := ebmlEl(0x18538067, tracks)
	ebmlHeader := ebmlEl(0x1a45dfa3, []byte{0x42, 0x86, 0x81, 0x01})
	doc := append(ebmlHeader, segment...)

	got, err := ParseMatroskaSubtitleTracks(bytes.NewReader(doc), int64(len(doc)), "Movies/Example.mkv")
	if err != nil {
		t.Fatalf("ParseMatroskaSubtitleTracks: %v", err)
	}
	if len(got) != 1 {
		t.Fatalf("expected 1 text subtitle track, got %+v", got)
	}
	row := got[0]
	if !row.Embedded || row.StreamIndex == nil || *row.StreamIndex != 2 || row.FileIndex != EmbeddedSubtitleIDOffset+2 {
		t.Fatalf("unexpected stream/file index: %+v", row)
	}
	if row.Format != "srt" || row.Language != "ru" || !row.Forced || !row.HearingImpaired {
		t.Fatalf("unexpected metadata: %+v", row)
	}
}
