package waf

import (
	"net/http"
	"testing"
)

func TestLampaDenial(t *testing.T) {
	h := make(http.Header)
	h.Set("Origin", "https://ok.example")
	h.Add("X-Lampa-Origin", "https://allowed.example")
	h.Add("X-Lampa-Origin", "https://sub.blocked.example/browse")
	if host, hit := blockedByHeaders(h, []string{"blocked.example"}); !hit || host != "sub.blocked.example" {
		t.Fatal(host)
	}
	if _, hit := blockedByHeaders(h, nil); hit {
		t.Fatal("empty list")
	}
	h.Set("X-Lampa-Origin", "https://ok.example")
	h.Set("Referer", "https://blocked.example")
	if _, hit := blockedByHeaders(h, []string{"blocked.example"}); !hit {
		t.Fatal("ignored standard header")
	}
}
