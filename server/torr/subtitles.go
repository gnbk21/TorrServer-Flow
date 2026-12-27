package torr

import (
	"context"
	"errors"
	"fmt"
	"io"
	"path"
	"server/flow"
	"server/torr/storage/torrstor"
	"server/utils"
	"strings"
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
	baseName := path.Base(strings.ReplaceAll(videoPath, "\\", "/"))
	if info, ok := t.CachedMediaInfo(videoID); ok {
		for _, track := range info.Tracks {
			if track.Type != "subtitle" {
				continue
			}
			format := flow.FFprobeSubtitleFormat(track.Codec)
			if format == "" {
				continue
			}
			streamIdx := track.Index
			title := strings.TrimSpace(track.Title)
			label := fmt.Sprintf("%s [Track #%d]", baseName, streamIdx)
			if title != "" {
				label = fmt.Sprintf("%s [%s]", baseName, title)
			}
			discovered = append(discovered, flow.SubtitleCandidate{
				FileIndex:   flow.EmbeddedSubtitleIDOffset + streamIdx,
				Path:        label,
				Size:        1,
				Format:      format,
				Language:    flow.NormalizeSubtitleLanguage(track.Language),
				Match:       "exact",
				Embedded:    true,
				StreamIndex: &streamIdx,
				Title:       title,
			})
			if len(discovered) >= 64 {
				break
			}
		}
	}

	ext := strings.ToLower(path.Ext(videoPath))
	if discovered == nil && (ext == ".mkv" || ext == ".webm") {
		if cache := torrstor.Global().CacheByHash(t.StorageHash()); cache != nil {
			if file := t.fileByID(videoID); file != nil {
				if tracks, err := flow.ParseMatroskaSubtitleTracks(
					cache.ResidentFileReader(torrstor.FileInfo{Index: file.Index, Path: file.Path, Offset: file.Offset, Length: file.Length}),
					file.Length,
					videoPath,
				); err == nil && len(tracks) > 0 {
					discovered = tracks
				}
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

// LibraryFiles returns immutable copies without starting peer discovery.
func (t *Torrent) LibraryFiles() []flow.EpisodeFile { return t.subtitleFiles() }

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
