package api

import (
	"bytes"
	"image"
	"image/jpeg"
	"image/png"
	"testing"
)

func TestThumbnailJPEG(t *testing.T) {
	if thumbnailJPEG([]byte("not an image")) != nil {
		t.Fatal("invalid image accepted")
	}
	for _, size := range [][4]int{{600, 900, 192, 288}, {600, 1200, 144, 288}, {320, 180, 192, 108}, {24, 32, 24, 32}} {
		var src bytes.Buffer
		if err := png.Encode(&src, image.NewRGBA(image.Rect(0, 0, size[0], size[1]))); err != nil {
			t.Fatal(err)
		}
		cfg, err := jpeg.DecodeConfig(bytes.NewReader(thumbnailJPEG(src.Bytes())))
		if err != nil || cfg.Width != size[2] || cfg.Height != size[3] {
			t.Errorf("input %v got %dx%d %v", size, cfg.Width, cfg.Height, err)
		}
	}
}
