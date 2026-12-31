package waf

import (
	"net"
	"net/http"
	"net/netip"
	"strings"

	"server/log"

	"github.com/gin-gonic/gin"
)

// WAF returns Gin middleware that enforces IP white/blacklist and referer denylist.
// Lists are loaded at first use via Load() and can be hot-reloaded through the store.
// Built-in default referer blocks always run first and are never bypassed by the IP whitelist.
func WAF() gin.HandlerFunc {
	Load()

	return func(c *gin.Context) {
		snap := GetSnapshot()

		// Built-in + configured referer denylist is checked before the IP ACL.
		if host, blocked := blockedByHeaders(c.Request.Header, snap.Referers); blocked {
			log.WebLogln("Block referer:", host)
			ban(c)
			return
		}

		if !snap.IPEnabled {
			c.Next()
			return
		}

		ip := clientIP(c)
		if ip == nil {
			log.WebLogln("Block ip, unable to determine client address")
			ban(c)
			return
		}
		minifyIP(&ip)

		if snap.WhiteIP.NumRanges() > 0 {
			if _, ok := snap.WhiteIP.Lookup(ip); !ok {
				log.WebLogln("Block ip, not in white list", ip.String())
				ban(c)
				return
			}
		}
		if snap.BlackIP.NumRanges() > 0 {
			if r, ok := snap.BlackIP.Lookup(ip); ok {
				log.WebLogln("Block ip, in black list:", ip.String(), "in range", r.Description, ":", r.First, "-", r.Last)
				ban(c)
				return
			}
		}
		c.Next()
	}
}

// X-Lampa-Origin is additional denial evidence only (YouROK/TorrServer #1018).
func blockedByHeaders(h http.Header, denied []string) (string, bool) {
	for _, key := range []string{"Referer", "Origin", "X-Lampa-Origin"} {
		for _, v := range h.Values(key) {
			if host, blocked := isBlockedReferer(v, "", denied); blocked {
				return host, true
			}
		}
	}
	return "", false
}
func ban(c *gin.Context) {
	c.String(http.StatusForbidden, "Banned")
	c.Abort()
}

func clientIP(c *gin.Context) net.IP {
	host, _, err := net.SplitHostPort(c.Request.RemoteAddr)
	if err != nil {
		// RemoteAddr without port (rare)
		host = strings.Trim(c.Request.RemoteAddr, "[]")
	}
	// ParseAddr accepts scoped IPv6 (fe80::1%interface) without treating an
	// IPv4 address with a bogus zone as a valid ACL identity. Only the numeric
	// address participates in IP ranges; proxy headers remain untrusted.
	addr, err := netip.ParseAddr(host)
	if err != nil {
		return nil
	}
	return net.IP(addr.AsSlice())
}
