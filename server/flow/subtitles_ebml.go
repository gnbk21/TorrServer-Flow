package flow

import (
	"fmt"
	"io"
	"path"
	"strings"
	"time"
)

const (
	ebmlTracksID        uint64 = 0x1654ae6b
	ebmlTrackEntryID    uint64 = 0xae
	ebmlTrackTypeID     uint64 = 0x83
	ebmlFlagForcedID    uint64 = 0x55aa
	ebmlTrackNameID     uint64 = 0x536e
	ebmlCodecID         uint64 = 0x86
	ebmlLanguageID      uint64 = 0x22b59c
	ebmlLanguageBCP47ID uint64 = 0x22b59d
	ebmlClusterID       uint64 = 0x1f43b675
	ebmlSubtitleType    uint64 = 0x11
)

func (r *indexReader) utf8(e element, maxLen int64) (string, error) {
	length := e.end - e.start
	if length <= 0 || length > maxLen {
		return "", nil
	}
	data, err := r.read(e.start, length)
	if err != nil {
		return "", err
	}
	return strings.TrimRight(string(data), "\x00"), nil
}

func matroskaSubtitleFormat(codecID string) string {
	switch strings.ToUpper(strings.TrimSpace(codecID)) {
	case "S_TEXT/UTF8":
		return "srt"
	case "S_TEXT/ASS":
		return "ass"
	case "S_TEXT/SSA":
		return "ssa"
	case "S_TEXT/WEBVTT":
		return "vtt"
	default:
		return ""
	}
}

// FFprobeSubtitleFormat converts an ffprobe stream codec name into an Flow
// subtitle format token, filtering out bitmap subtitle streams.
func FFprobeSubtitleFormat(codecName string) string {
	switch strings.ToLower(strings.TrimSpace(codecName)) {
	case "subrip", "srt":
		return "srt"
	case "ass":
		return "ass"
	case "ssa":
		return "ssa"
	case "webvtt", "mov_text", "tx3g":
		return "vtt"
	default:
		return ""
	}
}

// ParseMatroskaSubtitleTracks inspects the resident EBML Tracks header inside an
// MKV/WebM stream (reading only header metadata bounded to 4 MiB / 150ms) and
// returns text subtitle streams ready for on-demand WebVTT extraction.
func ParseMatroskaSubtitleTracks(reader io.ReaderAt, size int64, videoPath string) ([]SubtitleCandidate, error) {
	if reader == nil || size < 16 {
		return nil, errIndex
	}
	r := &indexReader{r: reader, size: size, remaining: 4 * MiB, until: time.Now().Add(150 * time.Millisecond)}
	header, err := r.ebml(0, r.size)
	if err != nil || header.id != 0x1a45dfa3 {
		return nil, errIndex
	}
	segment, err := r.ebml(header.end, r.size)
	if err != nil || segment.id != 0x18538067 {
		return nil, errIndex
	}

	var tracksEl *element
	refs := make(map[uint64]int64)
	for pos, count := segment.start, 0; pos < segment.end && count < 64; count++ {
		e, err := r.ebml(pos, segment.end)
		if err != nil {
			return nil, err
		}
		switch e.id {
		case ebmlTracksID:
			copyEl := e
			tracksEl = &copyEl
		case 0x114d9b74: // SeekHead
			_ = r.children(e.start, e.end, func(seek element) error {
				if seek.id != 0x4dbb {
					return nil
				}
				var id, off uint64
				if err := r.children(seek.start, seek.end, func(item element) error {
					if item.id != 0x53ab && item.id != 0x53ac {
						return nil
					}
					v, err := r.uint(item)
					if item.id == 0x53ab {
						id = v
					} else {
						off = v
					}
					return err
				}); err != nil {
					return err
				}
				if id == ebmlTracksID && off < uint64(segment.end-segment.start) {
					refs[id] = segment.start + int64(off)
				}
				return nil
			})
		case ebmlClusterID:
			pos = segment.end
			continue
		}
		if tracksEl != nil {
			break
		}
		if off, ok := refs[ebmlTracksID]; ok {
			el, err := r.ebml(off, segment.end)
			if err != nil || el.id != ebmlTracksID {
				return nil, errIndex
			}
			tracksEl = &el
			break
		}
		pos = e.end
	}
	if tracksEl == nil {
		return nil, nil
	}

	baseName := path.Base(strings.ReplaceAll(videoPath, "\\", "/"))
	if baseName == "." || baseName == "/" {
		baseName = "embedded"
	}
	var out []SubtitleCandidate
	ordinal := 0
	err = r.children(tracksEl.start, tracksEl.end, func(entry element) error {
		if entry.id != ebmlTrackEntryID {
			return nil
		}
		idx := ordinal
		ordinal++

		var trackType uint64
		var forced bool
		var codecID, lang, bcp47, title string
		if err := r.children(entry.start, entry.end, func(field element) error {
			switch field.id {
			case ebmlTrackTypeID:
				v, err := r.uint(field)
				if err != nil {
					return err
				}
				trackType = v
			case ebmlFlagForcedID:
				v, err := r.uint(field)
				if err == nil {
					forced = v != 0
				}
			case ebmlCodecID:
				v, err := r.utf8(field, 128)
				if err != nil {
					return err
				}
				codecID = v
			case ebmlLanguageID:
				v, err := r.utf8(field, 64)
				if err != nil {
					return err
				}
				lang = v
			case ebmlLanguageBCP47ID:
				v, err := r.utf8(field, 64)
				if err != nil {
					return err
				}
				bcp47 = v
			case ebmlTrackNameID:
				v, err := r.utf8(field, 256)
				if err != nil {
					return err
				}
				title = v
			}
			return nil
		}); err != nil {
			return err
		}
		if trackType != ebmlSubtitleType {
			return nil
		}
		format := matroskaSubtitleFormat(codecID)
		if format == "" {
			return nil
		}
		if bcp47 != "" {
			lang = bcp47
		}
		normalizedLang := NormalizeSubtitleLanguage(lang)
		lowerTitle := strings.ToLower(title)
		hi := strings.Contains(lowerTitle, "sdh") || strings.Contains(lowerTitle, "cc") || strings.Contains(lowerTitle, "hearing")
		if len(out) >= 64 {
			return nil
		}
		streamIdx := idx
		label := fmt.Sprintf("%s [Track #%d]", baseName, streamIdx)
		if title != "" {
			label = fmt.Sprintf("%s [%s]", baseName, title)
		}
		out = append(out, SubtitleCandidate{
			FileIndex:       EmbeddedSubtitleIDOffset + streamIdx,
			Path:            label,
			Size:            1,
			Format:          format,
			Language:        normalizedLang,
			Forced:          forced,
			HearingImpaired: hi,
			Match:           "exact",
			Embedded:        true,
			StreamIndex:     &streamIdx,
			Title:           title,
		})
		return nil
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}
