package api

import "testing"

func TestWindowsAccent(t *testing.T) {
	if got := accentRGB(0xff0123ab); got != "#ab2301" {
		t.Fatal(got)
	}
}
