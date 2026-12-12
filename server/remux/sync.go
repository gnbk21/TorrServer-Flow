package remux

import (
	"context"
	"encoding/binary"
	"io"
	"math"
	"os/exec"
	"sort"
	"strconv"
	"time"
)

var syncSlot = make(chan struct{}, 1)

// Analyze 90 seconds of the selected track in memory. Never accept a media
// address from the client. Only cue intervals are needed, never their text.
func Synchronize(ctx context.Context, input string, audio, start int, cues [][2]float64) (float64, bool, error) {
	delay, ok, _, err := AnalyzeAlignment(ctx, input, audio, start, cues)
	return delay, ok, err
}

func AnalyzeAlignment(ctx context.Context, input string, audio, start int, cues [][2]float64) (float64, bool, float64, error) {
	if !Available() {
		return 0, false, 0, ErrUnavailable
	}
	if audio < 0 || audio > 31 || start < 0 || start > 86400 || len(cues) > 600 {
		return 0, false, 0, ErrInvalidArg
	}
	if len(cues) < 6 {
		return 0, false, 0, nil
	}
	select {
	case syncSlot <- struct{}{}:
		defer func() { <-syncSlot }()
	default:
		return 0, false, 0, ErrBusy
	}
	ctx, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, binaryPath(), "-nostdin", "-hide_banner", "-loglevel", "error", "-protocol_whitelist", "http,https,tcp,tls,crypto", "-ss", strconv.Itoa(start), "-i", input, "-t", "90", "-map", "0:a:"+strconv.Itoa(audio), "-vn", "-sn", "-dn", "-af", "highpass=f=220,lowpass=f=3400", "-ac", "1", "-ar", "8000", "-f", "s16le", "pipe:1")
	pipe, err := cmd.StdoutPipe()
	if err != nil {
		return 0, false, 0, err
	}
	if err = cmd.Start(); err != nil {
		return 0, false, 0, err
	}
	const limit = 90 * 16000
	pcm, err := io.ReadAll(io.LimitReader(pipe, limit+1))
	if err != nil || len(pcm) > limit {
		cancel()
		_ = cmd.Wait()
		return 0, false, 0, ErrInvalidArg
	}
	if err = cmd.Wait(); err != nil {
		return 0, false, 0, err
	}
	energy := make([]float64, len(pcm)/1600)
	for i := range energy {
		sum := 0.
		for j := 0; j < 1600; j += 2 {
			v := float64(int16(binary.LittleEndian.Uint16(pcm[i*1600+j:])))
			sum += v * v
		}
		energy[i] = math.Log1p(sum / 800)
	}
	delay, ok, score := scoreCues(energy, start, cues)
	return delay, ok, score, nil
}

// Correlate the voice-band envelope with subtitle occupancy at 100 ms
// resolution. Every lag uses the same window. Reject flat or ambiguous peaks.
func matchCues(energy []float64, start int, cues [][2]float64) (float64, bool) {
	delay, ok, _ := scoreCues(energy, start, cues)
	return delay, ok
}

func scoreCues(energy []float64, start int, cues [][2]float64) (float64, bool, float64) {
	if len(energy) < 300 || len(cues) < 6 {
		return 0, false, 0
	}
	sorted := append([]float64(nil), energy...)
	sort.Float64s(sorted)
	low, high := sorted[len(sorted)/5], sorted[len(sorted)*9/10]
	if high-low < 0.5 {
		return 0, false, 0
	}
	const radius = 120
	mask := make([]float64, len(energy)+radius*2)
	for _, v := range cues {
		a := max(0, int(math.Round((v[0]-float64(start))*10))+radius)
		b := min(len(mask), int(math.Round((v[1]-float64(start))*10))+radius)
		for i := a; i < b; i++ {
			mask[i] = 1
		}
	}
	n := float64(len(energy))
	scores := make([]float64, 2*radius+1)
	best := 0
	for k := range scores {
		var x, y, xx, xy float64
		for i, v := range energy {
			a := min(1., max(0., (v-low)/(high-low)))
			b := mask[i+2*radius-k]
			x += a
			y += b
			xx += a * a
			xy += a * b
		}
		if y < n*.08 || y > n*.9 || xx-x*x/n <= 0 {
			continue
		}
		scores[k] = (xy - x*y/n) / math.Sqrt((xx-x*x/n)*(y-y*y/n))
		if scores[k] > scores[best] {
			best = k
		}
	}
	if best == 0 || best == 2*radius || scores[best] < .28 {
		return 0, false, 0
	}
	for i, v := range scores {
		if (i < best-8 || i > best+8) && scores[best]-v < .06 {
			return 0, false, 0
		}
	}
	return float64(best-radius) / 10, true, min(1., scores[best])
}
