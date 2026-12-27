package api

import (
	"strings"
	"testing"
)

func TestAdaptiveManifest(t *testing.T) {
	list, _, _, ok := adaptivePart("480.m3u8", 12.5)
	if !ok || !strings.Contains(list, "#EXTINF:0.500000,\n480-2.ts\n#EXT-X-ENDLIST") {
		t.Fatal(list)
	}
	for _, bad := range []string{"480-3.ts", "720--2.ts", "480-1.ts?x", "../../../foo", "1080-1.ts"} {
		if _, _, _, ok := adaptivePart(bad, 12.5); ok {
			t.Fatal(bad)
		}
	}
	if _, h, n, ok := adaptivePart("720-1.ts", 12.5); !ok || h != 720 || n != 1 {
		t.Fatal(h, n)
	}
}
