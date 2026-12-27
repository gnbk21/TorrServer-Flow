package torr

import (
	"net/http/httptest"
	"server/settings"
	"testing"
	"time"
)

func TestOverlapResumeDelivery(t *testing.T) {
	old := settings.BTsets()
	defer settings.StoreBTsets(old)
	settings.StoreBTsets(&settings.BTSets{Flow: settings.DefaultFlowSettings()})
	tor := &Torrent{}
	file := &File{Length: 86 << 30}
	start := func(group, r string) uint64 {
		req := httptest.NewRequest("GET", "/", nil)
		req.Header.Set("Range", r)
		_, _, id := tor.flowStart(1, file, group, req)
		return id
	}
	a := start("a", "bytes=917712956-")
	b := start("a", "bytes=180000000-")
	start("b", "bytes=0-")
	tor.flowProgress(1, "a", b, 182551917)
	tor.flowProgress(1, "a", a, 1200000000)
	s := tor.flowSessions["1/a"]
	if s.PlaybackOffsetBytes != 182551917 {
		t.Fatal("older response stole focus")
	}
	tor.flowEnd(1, "a", b, FlowRangeTrace{Method: "GET"})
	if s.PositionKnown {
		t.Fatal("close guessed position")
	}
	tor.flowProgress(1, "a", a, 1713291264, 120*time.Millisecond)
	tor.flowProgress(1, "a", b, 182551918)
	if s.PlaybackOffsetBytes != 1713291264 || !s.PositionKnown || s.ranges[a].PeakWriteMs != 120 || tor.flowSessions["1/b"].PositionKnown {
		t.Fatal("incorrect surviving response")
	}
}
