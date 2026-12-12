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
<style>
:root{font:100%/1.5 system-ui;color-scheme:light dark;--card:light-dark(white,#212437);--accent:light-dark(#474f9e,#bfc4ff);background:light-dark(#f1f2ff,#111320)}
body{margin:0 auto;padding:clamp(12px,5vw,40px);max-width:32rem}
main{background:var(--card);border-radius:30px;padding:1.35rem}h1{font-size:1.45rem;overflow-wrap:anywhere}strong{color:var(--accent);font-size:1.3rem}
a,button,select,textarea{box-sizing:border-box;width:100%;padding:13px;display:block;font:inherit;margin:.65em 0;border:1px solid var(--accent);border-radius:20px;text-align:center;color:inherit;background:transparent}
#launch{background:var(--accent);color:var(--card);font-weight:650;text-decoration:none}video{width:100%}small{display:block} [hidden]{display:none}
</style></head><body><main><strong>≋ Flow</strong><h1></h1><p role="status"></p><section hidden>
<select aria-label="Player"></select><a id="launch"></a><video controls playsinline hidden></video>
<a id="sub" download hidden></a><small></small><button hidden></button><textarea readonly rows="4" aria-label="URL"></textarea><time></time>
</section></main><script src="/watch.js"></script></body></html>`))
}
