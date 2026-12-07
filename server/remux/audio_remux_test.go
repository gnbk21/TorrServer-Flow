package remux

import (
	"context"
	"errors"
	"net/http/httptest"
	"reflect"
	"testing"
)

func TestBuildAudioRemuxArgs(t *testing.T) {
	args, err := BuildAudioRemuxArgs("http://127.0.0.1:8090/play/0123/1", -1, 0)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	want := []string{
		"-nostdin", "-hide_banner", "-loglevel", "error",
		"-i", "http://127.0.0.1:8090/play/0123/1",
		"-map", "0:v:0", "-map", "0:a:0?", "-sn",
		"-c:v", "copy", "-c:a", "aac", "-ac", "2", "-b:a", "256k",
		"-movflags", "frag_keyframe+empty_moov+default_base_moof", "-f", "mp4", "pipe:1",
	}
	if !reflect.DeepEqual(args, want) {
		t.Fatalf("args = %v, want %v", args, want)
	}

	argsWithSeek, err := BuildAudioRemuxArgs("http://127.0.0.1:8090/play/0123/1", 2, 125.5)
	if err != nil {
		t.Fatalf("unexpected error with seek: %v", err)
	}
	if argsWithSeek[4] != "-ss" || argsWithSeek[5] != "125.500" || argsWithSeek[11] != "0:a:2?" {
		t.Fatalf("unexpected seek/audio args: %v", argsWithSeek)
	}

	for _, bad := range []struct {
		url   string
		audio int
		start float64
	}{
		{"", 0, 0},
		{"http://127.0.0.1/play/1/1", -2, 0},
		{"http://127.0.0.1/play/1/1", 64, 0},
		{"http://127.0.0.1/play/1/1", 0, -1},
		{"http://127.0.0.1/play/1/1", 0, 90000},
	} {
		if _, err := BuildAudioRemuxArgs(bad.url, bad.audio, bad.start); !errors.Is(err, ErrInvalidArg) {
			t.Fatalf("case %+v expected ErrInvalidArg, got %v", bad, err)
		}
	}
}

func TestStreamAudioRemuxMissingBinary(t *testing.T) {
	binMu.Lock()
	prev := binFile
	binFile = ""
	binMu.Unlock()
	defer func() {
		binMu.Lock()
		binFile = prev
		binMu.Unlock()
	}()

	if Available() {
		t.Fatal("Available() should be false when binFile is empty")
	}
	rec := httptest.NewRecorder()
	if err := StreamAudioRemux(context.Background(), rec, "http://127.0.0.1/play/1/1", 0, 0); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("expected ErrUnavailable, got %v", err)
	}
	if _, err := ExtractSubtitle(context.Background(), "http://127.0.0.1/play/1/1", 2, "vtt"); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("ExtractSubtitle expected ErrUnavailable, got %v", err)
	}
}
