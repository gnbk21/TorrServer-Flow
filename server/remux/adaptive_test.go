package remux

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestAdaptiveSynthetic(t *testing.T) {
	if os.Getenv("FLOW_FFMPEG_FIXTURE") != "1" {
		t.Skip("requires ffmpeg and ffprobe")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	data, err := exec.CommandContext(ctx, binaryPath(), "-nostdin", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=24", "-f", "lavfi", "-i", "sine=frequency=440", "-t", "13", "-c:v", "libx264", "-preset", "ultrafast", "-g", "48", "-c:a", "aac", "-f", "matroska", "pipe:1").Output()
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.ServeContent(w, r, "a.mkv", time.Time{}, bytes.NewReader(data))
	}))
	defer srv.Close()
	for _, n := range []int{0, 6, 12} {
		start := time.Now()
		d := min(6, 13-n)
		b, e := AdaptiveSegment(ctx, srv.URL, 480, n, float64(d))
		if e != nil {
			t.Fatal(n, e)
		}
		probe := exec.CommandContext(ctx, "ffprobe", "-v", "error", "-show_entries", "format=start_time,duration", "-of", "csv=p=0", "pipe:0")
		probe.Stdin = bytes.NewReader(b)
		o, err := probe.Output()
		if err != nil {
			t.Fatal(err)
		}
		ts, err := strconv.ParseFloat(strings.Split(strings.TrimSpace(string(o)), ",")[0], 64)
		if err != nil || ts < float64(n)+0.92 || ts > float64(n)+1.08 {
			t.Fatalf("bad timestamp %s", o)
		}
		t.Logf("%s start=%d length=%d bytes=%d encoded=%v ts=%s", hardware(), n, d, len(b), time.Since(start), o)
	}
}
