package torr

import (
	"encoding/json"
	"server/lt"
	"strings"
	"testing"
)

func TestStreamingTrackerHealth(t *testing.T) {
	tor := &Torrent{}
	a := &lt.Alert{URL: "https://host.test/passkey?secret", Type: "tracker_reply", Peers: 25}
	tor.recordTrackerAlert(a)
	a.Type = "tracker_error"
	a.Error = "DNS failure passkey"
	tor.recordTrackerAlert(a)
	tor.recordTrackerAlert(a)
	v := tor.FlowTrackers()[0]
	b, _ := json.Marshal(v)
	if v.Consecutive != 2 || v.LastSuccess == nil || v.Peers != 0 || v.Error != "DNS" || strings.Contains(string(b), "passkey") {
		t.Fatal(string(b))
	}
	a.Type = "tracker_reply"
	tor.recordTrackerAlert(a)
	if v := tor.FlowTrackers()[0]; v.Consecutive != 0 || v.Peers != 25 {
		t.Fatal(v)
	}
}
func TestPreparationPrefix(t *testing.T) {
	for _, tc := range []struct{ size, offset, piece, want int64 }{
		{86 << 30, 0, 2 << 20, 512 << 20}, {86 << 30, 7, 2 << 20, (512 << 20) - 7}, {100, 1, 100, 100},
	} {
		n, partial := preparationPrefix(tc.size, tc.offset, tc.piece)
		if n != tc.want || partial != (n < tc.size) {
			t.Fatal(tc, n)
		}
	}
}
