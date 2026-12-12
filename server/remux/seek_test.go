package remux

import (
	"context"
	"math"
	"os/exec"
	"path/filepath"
	"testing"
)

func TestSeekOrigin(t *testing.T) {
	if !Available() {
		t.Skip("ffmpeg unavailable")
	}
	if _, e := exec.LookPath("ffprobe"); e != nil {
		t.Skip("ffprobe unavailable")
	}
	input := filepath.Join(t.TempDir(), "keyframes.mp4")
	cmd := exec.Command(binaryPath(), "-v", "error", "-f", "lavfi", "-i", "color=s=64x64:r=25:d=8", "-c:v", "mpeg4", "-g", "50", input)
	if output, e := cmd.CombinedOutput(); e != nil {
		t.Fatalf("fixture: %s %v", output, e)
	}
	origin, err := SeekOrigin(context.Background(), input, 5.3)
	if err != nil || math.Abs(origin-4) > .05 {
		t.Fatalf("origin %v err %v", origin, err)
	}
}
