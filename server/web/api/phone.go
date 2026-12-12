package api

import (
	_ "embed"
	"github.com/gin-gonic/gin"
)

// The episode capability travels only in the fragment. This public landing
// page can neither enumerate torrents nor renew the grant.
//
//go:embed watch.js
var watchJS []byte

//go:embed phone.css
var phoneCSS string

func phoneScript(c *gin.Context) {
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Cache-Control", "no-cache")
	c.Data(200, "text/javascript; charset=utf-8", watchJS)
}

func phonePage(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	c.Header("Referrer-Policy", "no-referrer")
	c.Header("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; media-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'")
	c.Data(200, "text/html; charset=utf-8", []byte(`<!doctype html>
<html><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta charset="utf-8"><title>Flow</title>
<style>`+phoneCSS+`</style></head><body><main><strong>≋ Flow</strong><h1></h1><p role="status"></p><section hidden>
<select aria-label="Player"></select><a id="launch"></a><video controls playsinline hidden></video>
<a id="sub" download hidden></a><small></small><button hidden></button><textarea readonly rows="4" aria-label="URL"></textarea><time></time>
</section></main><script src="/watch.js"></script></body></html>`))
}
