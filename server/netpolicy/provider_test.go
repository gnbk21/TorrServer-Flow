package netpolicy

import (
	"net/http"
	"testing"
	"time"
)

func TestProviderOrigin(t *testing.T) {
	c, e := ProviderClient("https://example.org/catalog", time.Second)
	if e != nil {
		t.Fatal(e)
	}
	defer c.CloseIdleConnections()
	for dest, allowed := range map[string]bool{"https://example.org/catalog2": true, "http://example.org/catalog2": false, "https://example.org:777/": false, "https://other.example.org/": false} {
		req, _ := http.NewRequest("GET", dest, nil)
		if (c.CheckRedirect(req, nil) == nil) != allowed {
			t.Fatal(dest)
		}
	}
}
