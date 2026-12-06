package torr

import (
	"context"
	"errors"
	"fmt"
	"io"
	"path"
	"server/ffprobe"
	"server/flow"
	sets "server/settings"
	"server/torr/storage/torrstor"
	"server/utils"
	"strconv"
	"strings"
	"time"
)

func (t *Torrent) SubtitleCandidates(videoID int) ([]flow.SubtitleCandidate, bool) {
	files := t.subtitleFiles()
	videoPath := t.SubtitleVideoPath(videoID)
	if utils.GetMimeType(videoPath) != "video/*" {
		return []flow.SubtitleCandidate{}, false
	}
	rows, truncated := flow.MatchSubtitles(files, videoID)
	embedded := t.embeddedSubtitleCandidates(videoID, videoPath)
	for _, sub := range embedded {
		if len(rows) >= 100 {
			truncated = true
			break
		}
		rows = append(rows, sub)
	}
	return rows, truncated
}

func (t *Torrent) embeddedSubtitleCandidates(videoID int, videoPath string) []flow.SubtitleCandidate {
	if t == nil || t.LTHandle() == nil || !t.GotInfo() {
		return nil
	}
	t.embeddedSubsMu.Lock()
	if t.embeddedSubs != nil {
		if cached, ok := t.embeddedSubs[videoID]; ok {
			t.embeddedSubsMu.Unlock()
			out := make([]flow.SubtitleCandidate, len(cached))
			copy(out, cached)
			return out
		}
	}
	t.embeddedSubsMu.Unlock()

	if FlowIsPaused() {
		return nil
	}
	for _, session := range t.FlowStatusWithTraces(false) {
		if session.ActiveReaders > 0 && (session.Risk.Level != "HEALTHY" || session.Risk.Confidence == "unknown") {
			return nil
		}
	}

	var discovered []flow.SubtitleCandidate
	if ffprobe.Exists() && t.TorrentSpec != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
		link := sets.LoopbackBaseURL() + "/play/" + t.Hash().HexString() + "/" + strconv.Itoa(videoID)
		if data, err := ffprobe.ProbeURLContext(ctx, InternalMediaURL(link, true), "-analyzeduration", "5000000", "-probesize", "8388608"); err == nil && data != nil {
			baseName := path.Base(strings.ReplaceAll(videoPath, "\\", "/"))
			for _, stream := range data.Streams {
				if stream == nil || stream.CodecType != "subtitle" {
					continue
				}
				format := flow.FFprobeSubtitleFormat(stream.CodecName)
				if format == "" {
					continue
				}
				lang := ""
				title := ""
				if langTag, err := stream.TagList.GetString("language"); err == nil {
					lang = flow.NormalizeSubtitleLanguage(langTag)
				}
				if titleTag, err := stream.TagList.GetString("title"); err == nil {
					title = strings.TrimSpace(titleTag)
				}
				forced := stream.Disposition.Forced != 0
				hi := stream.Disposition.HearingImpaired != 0
				streamIdx := stream.Index
				label := fmt.Sprintf("%s [Track #%d]", baseName, streamIdx)
				if title != "" {
					label = fmt.Sprintf("%s [%s]", baseName, title)
				}
				discovered = append(discovered, flow.SubtitleCandidate{
					FileIndex:       flow.EmbeddedSubtitleIDOffset + streamIdx,
					Path:            label,
					Size:            1,
					Format:          format,
					Language:        lang,
					Forced:          forced,
					HearingImpaired: hi,
					Match:           "exact",
					Embedded:        true,
					StreamIndex:     &streamIdx,
					Title:           title,
				})
				if len(discovered) >= 64 {
					break
				}
			}
		}
		cancel()
	}

	ext := strings.ToLower(path.Ext(videoPath))
	if discovered == nil && (ext == ".mkv" || ext == ".webm") {
		if cache := torrstor.Global().CacheByHash(t.StorageHash()); cache != nil {
			if file := t.fileByID(videoID); file != nil {
				ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
				if reader, err := cache.NewAuxiliaryReader(ctx, torrstor.FileInfo{Index: file.Index, Path: file.Path, Offset: file.Offset, Length: file.Length}); err == nil {
					head := make([]byte, min(file.Length, 256<<10))
					n, _ := io.ReadFull(reader, head)
					_ = reader.Close()
					if n > 16 {
						if tracks, err := flow.ParseMatroskaSubtitleTracks(readerAtBytes(head[:n]), file.Length, videoPath); err == nil {
							discovered = tracks
						}
					}
				}
				cancel()
			}
		}
	}

	if len(discovered) > 0 {
		t.embeddedSubsMu.Lock()
		if t.embeddedSubs == nil {
			t.embeddedSubs = make(map[int][]flow.SubtitleCandidate)
		}
		t.embeddedSubs[videoID] = discovered
		t.embeddedSubsMu.Unlock()
	}
	return discovered
}

type readerAtBytes []byte

func (b readerAtBytes) ReadAt(p []byte, off int64) (int, error) {
	if off < 0 || off >= int64(len(b)) {
		return 0, io.EOF
	}
	n := copy(p, b[off:])
	if n < len(p) {
		return n, io.EOF
	}
	return n, nil
}
func (t *Torrent) subtitleFiles() []flow.EpisodeFile {
	files := []flow.EpisodeFile{}
	if t == nil {
		return files
	}
	if snapshot := t.filesSnapshot.Load(); snapshot != nil {
		for _, f := range snapshot.sorted {
			files = append(files, flow.EpisodeFile{ID: f.Index + 1, Path: f.Path, Offset: f.Offset, Length: f.Length})
		}
		return files
	}
	t.mu.Lock()
	data := t.Data
	t.mu.Unlock()
	for _, f := range fileStatsFromData(data) {
		files = append(files, flow.EpisodeFile{ID: f.Id, Path: f.Path, Length: f.Length})
	}
	return files
}
func (t *Torrent) SubtitleVideoPath(index int) string {
	for _, file := range t.subtitleFiles() {
		if file.ID == index {
			return file.Path
		}
	}
	return ""
}
func (t *Torrent) SelectedSubtitle(videoID, track int) (flow.SubtitleCandidate, bool) {
	rows, _ := t.SubtitleCandidates(videoID)
	for _, row := range rows {
		if row.FileIndex == track {
			return row, true
		}
	}
	return flow.SubtitleCandidate{}, false
}
func (t *Torrent) SubtitleBytes(ctx context.Context, videoID, track int) ([]byte, flow.SubtitleCandidate, error) {
	candidate, found := t.SelectedSubtitle(videoID, track)
	if !found {
		return nil, candidate, errors.New("subtitle does not match the selected video")
	}
	if candidate.Embedded {
		return nil, candidate, flow.ErrSubtitle
	}
	if candidate.Size > flow.SubtitleInputLimit {
		return nil, candidate, flow.ErrSubtitle
	}
	if !t.beginStream() {
		return nil, candidate, torrstor.ErrAuxiliaryDeferred
	}
	defer t.endStream()
	if FlowIsPaused() {
		return nil, candidate, torrstor.ErrAuxiliaryDeferred
	}
	for _, session := range t.FlowStatusWithTraces(false) {
		if session.ActiveReaders > 0 && (session.Risk.Level != "HEALTHY" || session.Risk.Confidence == "unknown") {
			return nil, candidate, torrstor.ErrAuxiliaryDeferred
		}
	}
	cache := torrstor.Global().CacheByHash(t.StorageHash())
	if cache == nil {
		return nil, candidate, torrstor.ErrAuxiliaryDeferred
	}
	file := t.fileByID(track)
	if file == nil {
		return nil, candidate, flow.ErrSubtitle
	}
	reader, err := cache.NewAuxiliaryReader(ctx, torrstor.FileInfo{Index: file.Index, Path: file.Path, Offset: file.Offset, Length: file.Length})
	if err != nil {
		return nil, candidate, err
	}
	defer reader.Close()
	bytes, err := io.ReadAll(io.LimitReader(reader, flow.SubtitleInputLimit+1))
	// Priority/pressure cancellation is temporary unavailability, not malformed
	// subtitle content. Preserve the caller's own cancellation separately.
	if err != nil && ctx.Err() == nil && (errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded)) {
		err = torrstor.ErrAuxiliaryDeferred
	}
	if err == nil && int64(len(bytes)) != candidate.Size {
		err = flow.ErrSubtitle
	}
	return bytes, candidate, err
}
