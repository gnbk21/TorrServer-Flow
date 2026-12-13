package api

import (
	"net"
	"net/http"

	"github.com/gin-gonic/gin"
)

// A remote dashboard should use the viewing device's palette. Only the
// desktop itself needs access to the Windows user's accent.
func flowAppearance(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	host, _, err := net.SplitHostPort(c.Request.RemoteAddr)
	accent := ""
	if err == nil && net.ParseIP(host).IsLoopback() && c.GetHeader("Forwarded") == "" && c.GetHeader("X-Forwarded-For") == "" {
		accent = desktopAccent()
	}
	c.JSON(http.StatusOK, gin.H{"accent": accent})
}
