package api

import (
	"net/http/httptest"
	sets "server/settings"
	"server/torr"
	"testing"
)

func TestPhonePlayGate(t *testing.T) {
	old := sets.BTsets()
	defer sets.StoreBTsets(old)
	sets.StoreBTsets(&sets.BTSets{Flow: sets.DefaultFlowSettings(), PreloadCache: 10})
	for _, tc := range []struct {
		method, r string
		want      bool
	}{
		{"GET", "bytes=0-", true}, {"GET", "", true}, {"HEAD", "", false}, {"GET", "bytes=-4096", false}, {"GET", "bytes=0-99", false}, {"GET", "bytes=654321-", false},
	} {
		req := httptest.NewRequest(tc.method, "/flow/play/test", nil)
		req.Header.Set("Range", tc.r)
		if shouldPreloadOnPlay(req) != tc.want {
			t.Fatal(tc)
		}
	}
	files := []*torr.File{{Index: 2, Path: "video.mkv", Length: 1 << 30}, {Index: 0, Path: "sub.ass", Length: 64 << 20}, {Index: 1, Path: "trailer.mp4", Length: 1 << 20}}
	if !largeVideo(files, 3) || largeVideo(files, 1) || largeVideo(files, 2) || largeVideo(files, 4) {
		t.Fatal("incorrect gate")
	}
}
