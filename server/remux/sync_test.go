package remux

import (
	"bytes"
	"context"
	"encoding/binary"
	"math"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestAudioAlignment(t *testing.T) {
	cues := [][2]float64{{105, 108}, {111, 112}, {116, 119}, {123, 129}, {141, 145}, {150, 152}, {158, 161}, {169, 174}, {178, 181}}
	for _, d := range []int{-28, 0, 37} {
		v := make([]float64, 900)
		for _, c := range cues {
			for j := (int(c[0])-100)*10 + d; j < (int(c[1])-100)*10+d; j++ {
				v[j] = 7
			}
		}
		got, ok := matchCues(v, 100, cues)
		if !ok || got != float64(d)/10 {
			t.Fatalf("delay %d got %v (%v)", d, got, ok)
		}
	}
	if _, ok := matchCues(make([]float64, 900), 100, cues); ok {
		t.Fatal("accepted silence")
	}
}

// A real decoder sees a local PCM file containing isolated, irregular bursts.
// Ground truth is encoded in the samples rather than supplied to the matcher.
func TestSynchronizeWithFFmpeg(t *testing.T) {
	if !Available() {
		t.Skip("FFmpeg unavailable")
	}
	cues := [][2]float64{{5, 8}, {11, 12}, {16, 19}, {23, 29}, {41, 45}, {50, 52}, {58, 61}, {69, 74}, {78, 81}}
	pcm := make([]int16, 90*8000)
	for _, cue := range cues {
		for i := int(cue[0]*8000) + 14400; i < int(cue[1]*8000)+14400; i++ {
			pcm[i] = int16(16000 * math.Sin(float64(i)*2*math.Pi*520/8000))
		}
	}
	var b bytes.Buffer
	b.WriteString("RIFF")
	binary.Write(&b, binary.LittleEndian, uint32(36+2*len(pcm)))
	b.WriteString("WAVEfmt ")
	binary.Write(&b, binary.LittleEndian, []uint32{16, 65537, 8000, 16000, 1048578})
	b.WriteString("data")
	binary.Write(&b, binary.LittleEndian, uint32(2*len(pcm)))
	binary.Write(&b, binary.LittleEndian, pcm)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.ServeContent(w, r, "fixture.wav", time.Time{}, bytes.NewReader(b.Bytes()))
	}))
	defer server.Close()
	delay, matched, err := Synchronize(context.Background(), server.URL+"/fixture.wav", 0, 0, cues)
	if err != nil || !matched || math.Abs(delay-1.8) > .11 {
		t.Fatalf("delay %f matched %v err %v", delay, matched, err)
	}
}
