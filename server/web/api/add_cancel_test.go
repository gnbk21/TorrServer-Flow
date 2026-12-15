package api

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestAbandonedAddDoesNotReportMalformedSource(t *testing.T) {
	for _, link := range []string{"magnet:invalid", "torrs://invalid"} {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		ctx, cancel := context.WithCancel(context.Background())
		cancel()
		c.Request = httptest.NewRequest(http.MethodPost, "/torrents", nil).WithContext(ctx)
		addTorrent(torrReqJS{Link: link, SaveToDB: true}, c)
		if rec.Code != http.StatusRequestTimeout || !strings.Contains(rec.Body.String(), "ADD_CANCELED") {
			t.Fatalf("unexpected response %d %s", rec.Code, rec.Body.String())
		}
	}
}
