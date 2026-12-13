package api

import (
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestRemoteAppearance(t *testing.T) {
	for _, addr := range []string{"192.0.2.1:4567", "[2001:db8::1]:1234", "invalid", "127.0.0.1:42"} {
		w := httptest.NewRecorder()
		ctx, _ := gin.CreateTestContext(w)
		ctx.Request = httptest.NewRequest("GET", "/flow/appearance", nil)
		ctx.Request.RemoteAddr = addr
		if addr == "127.0.0.1:42" {
			ctx.Request.Header.Set("X-Forwarded-For", "192.0.2.1")
		}
		flowAppearance(ctx)
		if w.Code != 200 || w.Body.String() != "{\"accent\":\"\"}" || w.Header().Get("Cache-Control") != "private, no-store" {
			t.Fatal(addr, w.Body.String())
		}
	}
}
