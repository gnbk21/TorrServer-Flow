package utils

import "testing"

func TestPlaylistSidecars(t *testing.T) {
	for _, p := range []string{"c.SUB", "d.MKS", "e.thd", "f.SUP", "g.ttml", "h.TrueHD", "i.dtshd", "j.smi", "a.idx", "a.SRT"} {
		if !IsExternalTrack(p) {
			t.Error(p)
		}
	}
	for _, p := range []string{"c.m3u", "c.pls", "c.mkv", "d.jpg", "e.nfo"} {
		if IsExternalTrack(p) {
			t.Error(p)
		}
	}
}
