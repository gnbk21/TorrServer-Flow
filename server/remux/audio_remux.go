package remux

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"

	"server/flow"
)

var (
	ErrUnavailable = errors.New("ffmpeg binary unavailable")
	ErrBusy        = errors.New("remux capacity reached")
	ErrInvalidArg  = errors.New("invalid remux argument")
)

var (
	binMu   sync.RWMutex
	binFile string
)

var remuxSlots = make(chan struct{}, 4)

func init() {
	binFile = resolveFFmpegBinary()
}

func resolveFFmpegBinary() string {
	if p, err := exec.LookPath("ffmpeg"); err == nil {
		return p
	}
	fallback := filepath.Join(filepath.Dir(os.Args[0]), "ffmpeg")
	if runtime.GOOS == "windows" {
		fallback += ".exe"
	}
	if _, err := os.Stat(fallback); err == nil {
		return fallback
	}
	return ""
}

// Available reports whether a runnable ffmpeg binary was detected on PATH or next to the server binary.
func Available() bool {
	binMu.RLock()
	p := binFile
	binMu.RUnlock()
	if p == "" {
		return false
	}
	_, err := os.Stat(p)
	return err == nil
}

func binaryPath() string {
	binMu.RLock()
	p := binFile
	binMu.RUnlock()
	return p
}

// BuildAudioRemuxArgs constructs fixed ffmpeg arguments that copy video
// bitstreams untouched while transcoding the selected audio track to stereo AAC
// inside a fragmented MP4 stream compatible with HTML5 <video> and TVs.
func BuildAudioRemuxArgs(inputURL string, audioTrack int, startSeconds float64) ([]string, error) {
	if inputURL == "" {
		return nil, ErrInvalidArg
	}
	if audioTrack < -1 || audioTrack > 31 {
		return nil, ErrInvalidArg
	}
	if math.IsNaN(startSeconds) || startSeconds < 0 || startSeconds > 86400 {
		return nil, ErrInvalidArg
	}
	args := []string{
		"-nostdin",
		"-hide_banner",
		"-loglevel", "error",
	}
	if startSeconds > 0 {
		args = append(args, "-ss", strconv.FormatFloat(startSeconds, 'f', 3, 64))
	}
	audioMap := "0:a:0?"
	if audioTrack >= 0 {
		audioMap = fmt.Sprintf("0:a:%d?", audioTrack)
	}
	args = append(args,
		"-i", inputURL,
		"-map", "0:v:0",
		"-map", audioMap,
		"-sn",
		"-c:v", "copy",
		"-c:a", "aac",
		"-ac", "2",
		"-b:a", "256k",
		"-movflags", "frag_keyframe+empty_moov+default_base_moof",
		"-f", "mp4",
		"pipe:1",
	)
	return args, nil
}

// StreamAudioRemux launches bounded ffmpeg audio remuxing from an internal
// loopback media URL and writes fragmented MP4 chunks to resp until EOF or
// client disconnect.
func StreamAudioRemux(ctx context.Context, resp http.ResponseWriter, inputURL string, audioTrack int, startSeconds float64) error {
	if !Available() {
		return ErrUnavailable
	}
	args, err := BuildAudioRemuxArgs(inputURL, audioTrack, startSeconds)
	if err != nil {
		return err
	}
	select {
	case remuxSlots <- struct{}{}:
		defer func() { <-remuxSlots }()
	default:
		return ErrBusy
	}

	cmd := exec.CommandContext(ctx, binaryPath(), args...) // #nosec G204 -- args built from validated numeric inputs and loopback URL
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Start(); err != nil {
		return err
	}

	resp.Header().Set("Content-Type", "video/mp4")
	resp.Header().Set("Cache-Control", "private, no-store")
	resp.Header().Set("Referrer-Policy", "no-referrer")
	resp.Header().Set("X-Content-Type-Options", "nosniff")
	resp.Header().Set("X-Flow-Remux", "audio-aac")

	flusher, _ := resp.(http.Flusher)
	buf := make([]byte, 64<<10)
	var streamErr error
	for {
		n, readErr := stdout.Read(buf)
		if n > 0 {
			if _, wErr := resp.Write(buf[:n]); wErr != nil {
				streamErr = wErr
				break
			}
			if flusher != nil {
				flusher.Flush()
			}
		}
		if readErr != nil {
			if readErr != io.EOF {
				streamErr = readErr
			}
			break
		}
	}
	waitErr := cmd.Wait()
	if streamErr != nil {
		return streamErr
	}
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if waitErr != nil && stderr.Len() > 0 {
		return fmt.Errorf("ffmpeg remux failed: %w", waitErr)
	}
	return waitErr
}

// ExtractSubtitle converts an embedded container subtitle stream to WebVTT (or
// raw text format when format=="original") bounded by SubtitleOutputLimit.
func ExtractSubtitle(ctx context.Context, inputURL string, streamIndex int, targetFormat string) ([]byte, error) {
	if !Available() {
		return nil, ErrUnavailable
	}
	if inputURL == "" || streamIndex < 0 || streamIndex > 1024 {
		return nil, ErrInvalidArg
	}
	codec := "webvtt"
	muxer := "webvtt"
	switch targetFormat {
	case "", "vtt":
		codec, muxer = "webvtt", "webvtt"
	case "srt":
		codec, muxer = "srt", "srt"
	case "ass", "ssa":
		codec, muxer = "ass", "ass"
	default:
		return nil, ErrInvalidArg
	}

	extractCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()

	cmd := exec.CommandContext(extractCtx, binaryPath(),
		"-nostdin",
		"-hide_banner",
		"-loglevel", "error",
		"-i", inputURL,
		"-map", fmt.Sprintf("0:%d", streamIndex),
		"-c:s", codec,
		"-f", muxer,
		"pipe:1",
	) // #nosec G204 -- numeric stream index and internal loopback URL
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	data, readErr := io.ReadAll(io.LimitReader(stdout, flow.SubtitleOutputLimit+1))
	waitErr := cmd.Wait()
	if readErr != nil {
		return nil, readErr
	}
	if len(data) > flow.SubtitleOutputLimit {
		return nil, flow.ErrSubtitle
	}
	if extractCtx.Err() != nil {
		return nil, extractCtx.Err()
	}
	if waitErr != nil {
		return nil, waitErr
	}
	return data, nil
}

// SeekOrigin measures the first keyframe demuxed after an input-side seek.
// Stream copy preserves pre-roll. The player must seek through that interval
// and add its original timestamp when reporting each subsequent bookmark.
func SeekOrigin(ctx context.Context, input string, target float64) (float64, error) {
	if target <= 0 || target > 86400 || math.IsNaN(target) {
		return 0, ErrInvalidArg
	}
	select {
	case remuxSlots <- struct{}{}:
		defer func() { <-remuxSlots }()
	default:
		return 0, ErrBusy
	}
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	interval := strconv.FormatFloat(target, 'f', 3, 64) + "%+#1"
	cmd := exec.CommandContext(ctx, "ffprobe", "-v", "error", "-select_streams", "v:0", "-read_intervals", interval, "-show_packets", "-show_entries", "packet=pts_time,flags:format=start_time", "-of", "json", "-i", input)
	raw, err := cmd.Output()
	if err != nil {
		return 0, ErrUnavailable
	}
	var out struct {
		Packets []struct {
			Pts   string `json:"pts_time"`
			Flags string
		}
		Format struct {
			Start string `json:"start_time"`
		}
	}
	if json.Unmarshal(raw, &out) != nil || len(out.Packets) != 1 || !strings.Contains(out.Packets[0].Flags, "K") {
		return 0, ErrUnavailable
	}
	pts, err := strconv.ParseFloat(out.Packets[0].Pts, 64)
	base, _ := strconv.ParseFloat(out.Format.Start, 64)
	origin := math.Max(0, pts-base)
	if err != nil || math.IsNaN(origin) || origin > target+0.1 || target-origin > 60 {
		return 0, ErrUnavailable
	}
	return math.Min(target, origin), nil
}
