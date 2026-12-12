package api

import (
	"encoding/json"
	"testing"
)

func TestSeriesTrackPreferences(t *testing.T) {
	for raw, ok := range map[string]bool{
		`{"series":{"series-id":{"audio":"ja","captions":"en"}}}`:            true,
		`{"series":{"series-id":{"captions":"unreasonably-long-language"}}}`: false,
		`{"series":{"":{"audio":"ru"}}}`:                                     false,
		`{"subtitles":{"series-id:1":2}}`:                                    true,
	} {
		if validShelf(json.RawMessage(raw)) != ok {
			t.Errorf("unexpected profile validation for %s", raw)
		}
	}
}
