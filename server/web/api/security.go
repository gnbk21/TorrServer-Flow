package api

import (
	"context"
	"crypto/rand"
	"github.com/gin-gonic/gin"
	"net"
	"net/http"
	"net/url"
	"os"
	"path"
	"server/diagnostics"
	"server/flow"
	"server/mimetype"
	"server/netpolicy"
	"server/remux"
	sets "server/settings"
	"server/torr"
	linkutils "server/web/api/utils"
	"strconv"
	"strings"
	"time"
)

var managementLimiter flow.ManagementLimiter
var playbackSigner, playbackSignerError = flow.NewCapabilitySigner()

func managementPath(path string) bool {
	if strings.HasPrefix(path, "/flow/pairing/proof/") {
		return false
	}
	return path != "/echo" && !strings.HasPrefix(path, "/stream") && !strings.HasPrefix(path, "/play/") && !strings.HasPrefix(path, "/flow/play/") && path != "/playlist" && !strings.HasPrefix(path, "/playlist/") && !strings.HasPrefix(path, "/assets/") && path != "/" && path != "/favicon.ico"
}

func playbackImportsSource(c *gin.Context) bool {
	path := c.Request.URL.Path
	if strings.HasPrefix(path, "/stream") || path == "/playlist" || strings.HasPrefix(path, "/playlist/") {
		if _, save := c.GetQuery("save"); save {
			return true
		}
		return linkutils.TestLink(linkutils.DecodeQueryLink(c.Query("link")), false) != nil
	}
	if strings.HasPrefix(path, "/play/") {
		return linkutils.TestLink(linkutils.DecodeQueryLink(c.Param("hash")), false) != nil
	}
	return false
}

// Install before CORS: even an OPTIONS request must pass an enabled origin
// policy. Originless native clients retain their existing authentication path.
func ManagementPolicy() gin.HandlerFunc {
	return func(c *gin.Context) {
		f := sets.CurrentFlow()
		if !managementPath(c.Request.URL.Path) && !playbackImportsSource(c) {
			c.Next()
			return
		}
		origin := c.GetHeader("Origin")
		if (origin != "" || c.GetHeader("Sec-Fetch-Site") != "") && !browserManagementHost(c.Request.Host, f.ManagementOrigins) {
			diagnostics.Pairing.RecordAccess(c.Request, "MANAGEMENT_HOST_DENIED")
			c.AbortWithStatusJSON(403, gin.H{"error": "browser management hostname requires an explicit allowed origin", "code": "MANAGEMENT_HOST_DENIED"})
			return
		}
		// Browser management access always needs an explicit origin grant.
		// Native players without browser headers retain their authentication path.
		if origin != "" {
			scheme := "http"
			if c.Request.TLS != nil {
				scheme = "https"
			}
			allowed := origin == scheme+"://"+c.Request.Host
			for _, s := range strings.Split(f.ManagementOrigins, ",") {
				if origin == strings.TrimSuffix(strings.TrimSpace(s), "/") {
					allowed = true
				}
			}
			if !allowed {
				diagnostics.Pairing.RecordAccess(c.Request, "MANAGEMENT_ORIGIN_DENIED")
				c.AbortWithStatusJSON(403, gin.H{"error": "management origin is not allowed", "code": "MANAGEMENT_ORIGIN_DENIED"})
				return
			}
		} else if site := c.GetHeader("Sec-Fetch-Site"); site == "cross-site" || site == "same-site" {
			diagnostics.Pairing.RecordAccess(c.Request, "MANAGEMENT_ORIGIN_DENIED")
			// Navigations such as an image/link to GET /shutdown can omit Origin.
			c.AbortWithStatusJSON(403, gin.H{"error": "cross-origin management request requires an allowed Origin", "code": "MANAGEMENT_ORIGIN_DENIED"})
			return
		}
		if c.Request.Method != http.MethodOptions {
			key, _, err := net.SplitHostPort(c.Request.RemoteAddr)
			if err != nil {
				key = c.Request.RemoteAddr
			}
			if !managementLimiter.Allow(key, f.ManagementRateLimit, time.Now()) {
				c.Header("Retry-After", "60")
				c.AbortWithStatusJSON(429, gin.H{"error": "management request limit reached", "code": "RATE_LIMITED"})
				return
			}
		}
		c.Next()
	}
}

// Prevent a browser's attacker-controlled DNS name from rebinding to the LAN
// server while keeping IP URLs, the machine's local name and approved proxies.
func browserManagementHost(host, origins string) bool {
	u, err := url.Parse("http://" + host)
	if err != nil || u.User != nil || u.Host != host {
		return false
	}
	name := strings.TrimSuffix(strings.ToLower(u.Hostname()), ".")
	if net.ParseIP(name) != nil || name == "localhost" {
		return true
	}
	local, _ := os.Hostname()
	local = strings.ToLower(strings.TrimSuffix(local, ".local"))
	if local != "" && (name == local || name == local+".local") {
		return true
	}
	for _, raw := range strings.Split(origins, ",") {
		approved, err := url.Parse(strings.TrimSpace(raw))
		if err == nil && strings.EqualFold(approved.Host, host) {
			return true
		}
	}
	return false
}

func PlaybackPolicy() gin.HandlerFunc {
	return func(c *gin.Context) {
		p := c.Request.URL.Path
		legacy := strings.HasPrefix(p, "/stream") || strings.HasPrefix(p, "/play/") || strings.HasPrefix(p, "/playlist") ||
			strings.HasPrefix(c.FullPath(), "/gst/:hash/")
		if legacy && sets.CurrentFlow().RequirePlaybackToken && c.GetString(gin.AuthUserKey) == "" && !torr.IsInternalProbe(c.Request) {
			c.AbortWithStatusJSON(401, gin.H{"error": "a playback capability or authentication is required"})
			return
		}
		c.Next()
	}
}

func playbackLink(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4096)
	if sets.CurrentFlow().RequirePlaybackToken && c.GetString(gin.AuthUserKey) == "" {
		c.AbortWithStatus(401)
		return
	}
	var req struct {
		Renewable     *bool  `json:"renewable,omitempty"`
		Kind          string `json:"kind"`
		Hash          string `json:"hash"`
		Index         int    `json:"index"`
		SubtitleIndex int    `json:"subtitle_file_index,omitempty"`
	}
	if c.ShouldBindJSON(&req) != nil {
		c.AbortWithStatus(400)
		return
	}
	tor := torr.GetTorrent(req.Hash)
	if tor == nil {
		c.AbortWithStatus(404)
		return
	}
	name := ""
	found := false
	for _, f := range tor.Status().FileStats {
		if f.Id == req.Index {
			name = path.Base(strings.ReplaceAll(f.Path, "\\", "/"))
			found = true
			break
		}
	}
	if !found {
		c.AbortWithStatusJSON(409, gin.H{"error": "wait for file metadata before creating a link"})
		return
	}
	if playbackSignerError != nil {
		abortWithErrorCode(c, 503, "PLAYBACK_SIGNER_UNAVAILABLE", playbackSignerError)
		return
	}
	issued := time.Now().UTC().Truncate(time.Second)
	ttl := sets.CurrentFlow().PlaybackTokenTTL
	if ttl < 30 || ttl > 86400 {
		c.AbortWithStatus(503)
		return
	}
	expires := issued.Add(time.Duration(ttl) * time.Second)
	var caption []byte
	if c.GetString("deviceID") != "" {
		if !playableFile(name) {
			failure(c, 400, "invalid_request")
			return
		}
		req.Kind = "player"
		if req.SubtitleIndex == 0 {
			var saved int
			saved, caption = deviceCaption(c, tor.Hash().HexString()+":"+strconv.Itoa(req.Index))
			if c.IsAborted() {
				return
			}
			if saved > 0 {
				if _, available := tor.SelectedSubtitle(req.Index, saved); available {
					req.SubtitleIndex = saved
				}
			}
		}
	}
	if req.SubtitleIndex < 0 {
		c.Status(400)
		return
	}
	if req.SubtitleIndex > 0 {
		if _, ok := tor.SelectedSubtitle(req.Index, req.SubtitleIndex); !ok {
			abortWithErrorCode(c, 400, "INVALID_SUBTITLE_SELECTION", flow.ErrSubtitle)
			return
		}
	}
	claimHash := strings.ToLower(req.Hash)
	if normalized, ok := flow.NormalizeLookupInfoHash(req.Hash); ok {
		claimHash = normalized
	}
	owner, id := viewerID(c), rand.Text()
	token, err := playbackSigner.Mint(flow.PlaybackClaim{Grant: id, Viewer: owner, Hash: claimHash, Index: req.Index, Expires: issued.Add(24 * time.Hour).Unix(), SubtitleIndex: req.SubtitleIndex}, time.Now())
	if err != nil {
		c.AbortWithStatus(400)
		return
	}
	c.Header("Cache-Control", "no-store")
	renewable := renewableVideo(req.Kind, req.Renewable)
	switch req.Kind {
	case "phone", "cast", "share", "player":
	default:
		req.Kind = "player"
	}
	if links.issue(owner, handoff{client: c.GetString("deviceID"), ID: id, Name: name, Kind: req.Kind, Created: issued, Renewable: renewable, Expires: expires}) != nil {
		c.AbortWithStatus(429)
		return
	}
	result := gin.H{"id": id, "renewable": renewable, "schema_version": 1, "path": "/flow/play/" + url.PathEscape(token), "expires_at": expires.UTC(), "revoked_on_restart": true}
	if req.Kind == "cast" {
		header := http.Header{}
		mimetype.SetStreamHeaders(header, name)
		result["media_type"] = header.Get("Content-Type")
		result["remux_available"] = remux.Available()
	}
	if req.SubtitleIndex > 0 {
		candidate, _ := tor.SelectedSubtitle(req.Index, req.SubtitleIndex)
		base := "/flow/play/" + url.PathEscape(token) + "/media"
		result["path"] = base + strings.ToLower(path.Ext(tor.SubtitleVideoPath(req.Index)))
		result["subtitle_path"] = base + "." + candidate.Format
	}
	if len(caption) > 0 {
		lifetime, ok := links.use(flow.PlaybackClaim{Viewer: owner, Grant: id}, false)
		if ok {
			if sub := keepAttachedCaption(lifetime, token, issued.Add(24*time.Hour).Unix(), caption); sub != "" {
				result["subtitle_path"] = sub
			}
		}
	}
	c.JSON(200, result)
}
func capabilityPlayback(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	c.Header("Referrer-Policy", "no-referrer")
	if playbackSignerError != nil {
		abortWithErrorCode(c, 503, "PLAYBACK_SIGNER_UNAVAILABLE", playbackSignerError)
		return
	}
	claim, err := playbackSigner.Verify(c.Param("token"), time.Now())
	if err != nil {
		c.AbortWithStatus(401)
		return
	}
	if c.Query("lease") == "1" {
		info, ok := links.status(claim.Viewer, claim.Grant)
		if !ok {
			c.AbortWithStatusJSON(http.StatusGone, gin.H{"code": "PLAYBACK_LINK_GONE"})
			return
		}
		c.Header("Cache-Control", "private, no-store")
		c.JSON(200, gin.H{"expires": info.Expires})
		return
	}
	lifetime, ok := links.use(claim, true)
	if !ok {
		c.AbortWithStatusJSON(http.StatusGone, gin.H{"code": "PLAYBACK_LINK_GONE"})
		return
	}
	ctx, cancel := context.WithCancel(c.Request.Context())
	stop := context.AfterFunc(lifetime, cancel)
	defer stop()
	defer cancel()
	c.Request = c.Request.WithContext(ctx)
	links.platform(claim.Grant, c.Request.UserAgent())
	c.Set("flow.grant", claim.Grant)
	if strings.HasPrefix(c.Param("resource"), "/user-") {
		serveAttachedCaption(c)
		return
	}
	// Validate named resources against cached metadata before entering the
	// video playback path. A rejected alias or sidecar must not revive an idle
	// torrent or extend its lifetime. Sidecars defer until a cache is active.
	if c.Param("resource") != "" {
		observed := torr.GetTorrentInfo(claim.Hash)
		if observed == nil {
			c.AbortWithStatus(404)
			return
		}
		if capabilityResource(c, observed, claim) {
			return
		}
	}
	// A capability grants one existing file only; it cannot import torrents,
	// list a library, mint another token or authorize management endpoints.
	tor := torr.GetTorrent(claim.Hash)
	if tor == nil {
		c.AbortWithStatus(404)
		return
	}
	found := false
	for _, f := range tor.Status().FileStats {
		if f.Id == claim.Index {
			found = true
			break
		}
	}
	if !found {
		c.AbortWithStatus(404)
		return
	}
	c.Header("Cache-Control", "private, no-store")
	c.Header("Referrer-Policy", "no-referrer")
	c.Params = append(c.Params, gin.Param{Key: "hash", Value: claim.Hash}, gin.Param{Key: "id", Value: strconv.Itoa(claim.Index)})
	c.Set("flow.viewer", claim.Viewer)
	if info, ok := links.status(claim.Viewer, claim.Grant); ok && info.Renewable && c.Request.Method == "GET" {
		c.Writer = &leaseWriter{ResponseWriter: c.Writer, owner: claim.Viewer, id: claim.Grant, period: min(30*time.Second, info.Expires.Sub(info.Created)/4)}
	}
	c.Set(gin.AuthUserKey, "playback-capability")
	play(c)
}

func ExposureSummary() gin.H {
	f := sets.CurrentFlow()
	policy := netpolicy.Snapshot()
	return gin.H{"http_auth": sets.HttpAuth, "legacy_playback": !f.RequirePlaybackToken, "security_profile": f.SecurityProfile, "management_rate_limit": f.ManagementRateLimit, "explicit_origin_policy": true, "listen_addresses": sets.IPs, "http_port": sets.Port, "https": sets.Ssl, "torrent_interface": policy, "windows_guard": netpolicy.GuardSnapshot(), "vpn_leak_protection_verified": false}
}
