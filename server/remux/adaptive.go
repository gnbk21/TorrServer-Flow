package remux

import (
	"bytes"
	"context"
	"os/exec"
	"strconv"
	"sync"
	"time"
)

// A preview for LAN- or decoder-limited VOD. Short independent encodes keep
// seeking stateless and never spool the movie to disk. The semaphore also
// bounds the work a client can trigger by jumping between distant segments.
var segmentSlots = make(chan struct{}, 2)
var hardware = sync.OnceValue(func() string {
	for _, hw := range []string{"h264_nvenc", "h264_qsv", "h264_amf", "h264_videotoolbox"} {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		err := exec.CommandContext(ctx, binaryPath(), "-nostdin", "-v", "error", "-f", "lavfi", "-i", "color=size=854x480", "-frames:v", "1", "-c:v", hw, "-f", "null", "-").Run()
		cancel()
		if err == nil {
			return hw
		}
	}
	return "libx264"
})

type segmentBuffer struct{ bytes.Buffer }

func (b *segmentBuffer) Write(p []byte) (int, error) {
	if b.Len()+len(p) > 8<<20 {
		return 0, ErrInvalidArg
	}
	return b.Buffer.Write(p)
}
func AdaptiveSegment(ctx context.Context, input string, height, start int, length float64) ([]byte, error) {
	if (height != 480 && height != 720) || start < 0 || start >= 86400 || !(length > 0 && length <= 6) || input == "" {
		return nil, ErrInvalidArg
	}
	select {
	case segmentSlots <- struct{}{}:
		defer func() { <-segmentSlots }()
	default:
		return nil, ErrBusy
	}
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	enc := hardware()
	data, err := encodeSegment(ctx, input, height, start, length, enc)
	if err != nil && enc != "libx264" && ctx.Err() == nil {
		return encodeSegment(ctx, input, height, start, length, "libx264")
	}
	return data, err
}

func encodeSegment(ctx context.Context, input string, height, start int, length float64, enc string) ([]byte, error) {
	kb := 1500
	if height == 720 {
		kb = 3600
	}
	at := strconv.Itoa(start)
	// Disallow network playlists, local attachments and nested inputs. Seeking
	// uses the actual origin in the original file for every VOD segment.
	args := []string{"-nostdin", "-v", "error", "-protocol_whitelist", "http,https,tcp,tls", "-format_whitelist", "matroska,webm,mov,mp4,m4a,3gp,3g2,mj2,mpegts,avi,mpeg", "-threads", "2", "-ss", at, "-i", input, "-t", strconv.FormatFloat(length, 'f', 6, 64), "-map", "0:v:0", "-map", "0:a:0?", "-sn", "-dn", "-map_metadata", "-1", "-vf", "scale=-2:" + strconv.Itoa(height) + ":flags=fast_bilinear,format=yuv420p", "-c:v", enc}
	if enc == "libx264" {
		args = append(args, "-preset", "veryfast", "-threads", "2")
	}
	args = append(args, "-b:v", strconv.Itoa(kb)+"k", "-maxrate", strconv.Itoa(kb)+"k", "-bufsize", strconv.Itoa(kb*2)+"k", "-c:a", "aac", "-ac", "2", "-b:a", "128k", "-output_ts_offset", strconv.Itoa(start+1), "-mpegts_copyts", "1", "-muxdelay", "0", "-f", "mpegts", "pipe:1")
	var buf segmentBuffer
	cmd := exec.CommandContext(ctx, binaryPath(), args...)
	cmd.Stdout = &buf
	if err := cmd.Run(); err != nil || buf.Len() == 0 {
		return nil, ErrUnavailable
	}
	return buf.Bytes(), nil
}
