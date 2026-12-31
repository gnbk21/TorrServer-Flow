package api

import (
	_ "embed"
	"github.com/gin-gonic/gin"
)

//go:embed lampa.js
var lampaSource []byte

func lampaPlugin(c *gin.Context) {
	c.Header("Cache-Control", "no-cache")
	c.Header("X-Content-Type-Options", "nosniff")
	c.Data(200, "application/javascript; charset=utf-8", lampaSource)
}
