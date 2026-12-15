package dlna

import (
	"bytes"
	"errors"
	"io"
	"log/slog"
	"testing"
)

func TestSSDPNoiseFilter(t *testing.T) {
	for _, c := range []struct {
		name, key, msg string
		err            error
		drop           bool
	}{
		{"ssdp EOF", "ssdp", "error reading request", io.EOF, true},
		{"unexpected EOF", "ssdp", "error reading request", io.ErrUnexpectedEOF, true},
		{"network failure", "ssdp", "error reading request", errors.New("no route"), false},
		{"started", "ssdp", "started SSDP", nil, false},
		{"eventing", "subsystem", "error reading request", io.EOF, false},
		{"other EOF", "ssdp", "error reading from UDP socket", io.EOF, false},
	} {
		t.Run(c.name, func(t *testing.T) {
			var out bytes.Buffer
			logger := slog.New(ssdpNoiseFilter{Handler: slog.NewTextHandler(&out, nil)})
			logger.With(c.key, "eth0").WithGroup("transport").Info(c.msg, "error", c.err)
			if (out.Len() == 0) != c.drop {
				t.Fatalf("unexpected output %q", out.String())
			}
			logger.Info("error reading request", "error", io.EOF)
			if out.Len() == 0 {
				t.Fatal("child filter leaked into parent logger")
			}
		})
	}
}
