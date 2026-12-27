package api

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"github.com/gin-gonic/gin"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"server/diagnostics"
	"server/flow"
	sets "server/settings"
	"server/version"
	"strconv"
	"strings"
	"sync"
	"time"
)

type captionRequest struct {
	Provider, Key, Title, Language, ID, Format, Filename string
	Season, Episode                                      int
}
type captionMatch struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Release  string `json:"release,omitempty"`
	Language string `json:"language"`
	HI       bool   `json:"hi"`
	Forced   bool   `json:"forced"`
}

var captionID = regexp.MustCompile("^[a-zA-Z0-9_-]{1,96}$")
var captionHTTP = &http.Client{Timeout: 14 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

const captionLimit = 8 << 20

func providerRequest(ctx context.Context, address, key string, post []byte) ([]byte, error) {
	method := "GET"
	if post != nil {
		method = "POST"
	}
	req, err := http.NewRequestWithContext(ctx, method, address, bytes.NewReader(post))
	if err != nil {
		return nil, err
	}
	_, build, ok := strings.Cut(version.Version, ".Flow-")
	if !ok {
		build = "dev"
	}
	req.Header.Set("User-Agent", "TorrServerFlow "+build)
	if key != "" {
		if req.URL.Host == "api.subdl.com" {
			req.Header.Set("Authorization", "Bearer "+key)
		} else {
			req.Header.Set("Api-Key", key)
		}
		req.Header.Set("Content-Type", "application/json")
	}
	response, err := captionHTTP.Do(req)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	if response.StatusCode != 200 {
		return nil, errors.New("provider status " + strconv.Itoa(response.StatusCode))
	}
	data, err := io.ReadAll(io.LimitReader(response.Body, captionLimit+1))
	if len(data) > captionLimit {
		return nil, flow.ErrSubtitle
	}
	return data, err
}

func findCaptions(ctx context.Context, q captionRequest, key string) ([]captionMatch, error) {
	params := url.Values{"languages": {q.Language}}
	out := []captionMatch{}
	if q.Provider == "subdl" {
		params.Set("film_name", q.Title)
		if q.Season > 0 {
			params.Set("season", strconv.Itoa(q.Season))
		}
		if q.Episode > 0 {
			params.Set("episode", strconv.Itoa(q.Episode))
			params.Set("type", "tv")
		}
		raw, err := providerRequest(ctx, "https://api.subdl.com/api/v2/subtitles/search?"+params.Encode(), key, nil)
		if err != nil {
			return nil, err
		}
		var response struct {
			Subtitles []struct {
				ID                   string `json:"n_id"`
				Release              string `json:"release_name"`
				Name, Language, Lang string
				HI, Forced           bool
				Files                []struct {
					Name, Language string
					HI, Forced     bool
				} `json:"unpack_files"`
			}
		}
		if json.Unmarshal(raw, &response) != nil || response.Subtitles == nil {
			return nil, flow.ErrSubtitle
		}
		for _, s := range response.Subtitles {
			if !captionID.MatchString(s.ID) {
				continue
			}
			base := captionMatch{ID: s.ID, Name: firstLabel(s.Release, s.Name), Language: firstLabel(s.Language, s.Lang), HI: s.HI, Forced: s.Forced}
			if len(s.Files) == 0 {
				out = append(out, base)
				continue
			}
			for _, file := range s.Files {
				if len(file.Name) > 1024 || !captionFile.MatchString(file.Name) {
					continue
				}
				m := base
				m.Name, m.Release = file.Name, s.Release
				m.Language = firstLabel(file.Language, base.Language)
				m.HI, m.Forced = file.HI || base.HI, file.Forced || base.Forced
				if len(s.Files) > 1 {
					m.ID = "zip:" + s.ID + ":" + captionMemberID(file.Name)
				}
				out = append(out, m)
				if len(out) >= 2048 {
					return out, nil
				}
			}
		}
	} else {
		params.Set("query", q.Title)
		if q.Season > 0 {
			params.Set("season_number", strconv.Itoa(q.Season))
		}
		if q.Episode > 0 {
			params.Set("episode_number", strconv.Itoa(q.Episode))
		}
		raw, err := providerRequest(ctx, "https://api.opensubtitles.com/api/v1/subtitles?"+params.Encode(), key, nil)
		if err != nil {
			return nil, err
		}
		var response struct {
			Data []struct {
				Attributes struct {
					Release, Language string
					HI                bool `json:"hearing_impaired"`
					Forced            bool `json:"foreign_parts_only"`
					Files             []struct {
						ID   int    `json:"file_id"`
						Name string `json:"file_name"`
					}
				}
			}
		}
		if json.Unmarshal(raw, &response) != nil || response.Data == nil {
			return nil, flow.ErrSubtitle
		}
		for _, item := range response.Data {
			a := item.Attributes
			for _, f := range a.Files {
				out = append(out, captionMatch{ID: strconv.Itoa(f.ID), Name: firstLabel(f.Name, a.Release), Release: a.Release, Language: a.Language, HI: a.HI, Forced: a.Forced})
			}
		}
	}
	if len(out) > 80 {
		out = out[:80]
	}
	return out, nil
}
func firstLabel(a, b string) string {
	if a != "" {
		return a
	}
	return b
}

var captionFile = regexp.MustCompile(`(?i)\.(srt|ass|ssa|vtt)$`)

func captionMemberID(name string) string {
	hash := sha256.Sum256([]byte(name))
	return hex.EncodeToString(hash[:])
}

// SubDL's format=file returns only the first entry. Resolve the selected
// member in memory, without trusting provider URLs or extracting to disk.
func readCaptionMember(data []byte, id string) ([]byte, error) {
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil || len(z.File) > 4096 {
		return nil, flow.ErrSubtitle
	}
	var selected *zip.File
	for _, f := range z.File {
		if !captionFile.MatchString(f.Name) || captionMemberID(f.Name) != id {
			continue
		}
		if selected != nil || !f.Mode().IsRegular() || f.UncompressedSize64 > captionLimit {
			return nil, flow.ErrSubtitle
		}
		selected = f
	}
	if selected == nil {
		return nil, flow.ErrSubtitle
	}
	r, err := selected.Open()
	if err != nil {
		return nil, err
	}
	defer r.Close()
	b, err := io.ReadAll(io.LimitReader(r, captionLimit+1))
	if err != nil || len(b) > captionLimit {
		return nil, flow.ErrSubtitle
	}
	return b, nil
}

func downloadCaption(ctx context.Context, q captionRequest, key string) ([]byte, error) {
	if q.Provider == "subdl" && strings.HasPrefix(q.ID, "zip:") {
		pack, member, ok := strings.Cut(strings.TrimPrefix(q.ID, "zip:"), ":")
		if !ok || !captionID.MatchString(pack) || len(member) != 64 {
			return nil, flow.ErrSubtitle
		}
		if _, err := hex.DecodeString(member); err != nil {
			return nil, flow.ErrSubtitle
		}
		data, err := providerRequest(ctx, "https://api.subdl.com/api/v2/subtitles/"+pack+"/download?format=zip", key, nil)
		if err != nil {
			return nil, err
		}
		return readCaptionMember(data, member)
	}
	if !captionID.MatchString(q.ID) {
		return nil, flow.ErrSubtitle
	}
	if q.Provider == "subdl" {
		return providerRequest(ctx, "https://api.subdl.com/api/v2/subtitles/"+q.ID+"/download?format=file", key, nil)
	}
	id, err := strconv.Atoi(q.ID)
	if err != nil || id <= 0 {
		return nil, flow.ErrSubtitle
	}
	payload, _ := json.Marshal(gin.H{"file_id": id, "sub_format": "srt"})
	raw, err := providerRequest(ctx, "https://api.opensubtitles.com/api/v1/download", key, payload)
	if err != nil {
		return nil, err
	}
	var response struct{ Link string }
	if json.Unmarshal(raw, &response) != nil {
		return nil, flow.ErrSubtitle
	}
	u, err := url.Parse(response.Link)
	if err != nil || u.Scheme != "https" || u.User != nil || u.Port() != "" || !(strings.HasSuffix(u.Hostname(), ".opensubtitles.com") || strings.HasSuffix(u.Hostname(), ".opensubtitles.org")) {
		return nil, flow.ErrSubtitle
	}
	return providerRequest(ctx, u.String(), "", nil)
}

// Only these two files belong to caption providers. Keep the provider identifier
// out of filesystem paths, including reads for the configuration status.
func captionSecretName(provider string) (string, bool) {
	switch provider {
	case "subdl":
		return "subdl.secret", true
	case "opensubtitles":
		return "opensubtitles.secret", true
	default:
		return "", false
	}
}

func captions(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, captionLimit)
	action := c.Param("action")
	var data []byte
	var err error
	format := c.Query("format")
	if action == "sync" {
		synchronizeCaptions(c)
		return
	}
	if action == "attach" {
		attachCaption(c)
		return
	}
	if action == "import" {
		data, err = io.ReadAll(c.Request.Body)
	} else {
		var q captionRequest
		if c.ShouldBindJSON(&q) != nil || len(q.Title) > 300 || len(q.Key) > 512 || len(q.Language) > 12 {
			c.AbortWithStatus(400)
			return
		}
		name, ok := captionSecretName(q.Provider)
		if !ok {
			c.AbortWithStatus(400)
			return
		}
		keyPath := filepath.Join(sets.Path, name)
		secret, e := os.ReadFile(keyPath)
		if action == "status" {
			c.JSON(200, gin.H{"configured": e == nil && len(secret) > 0})
			return
		}
		if action == "configure" {
			if sets.ReadOnly || !primaryUser(c) {
				c.AbortWithStatus(403)
				return
			}
			if diagnostics.AtomicPrivateFile(keyPath, []byte(strings.TrimSpace(q.Key))) != nil {
				c.AbortWithStatus(500)
				return
			}
			c.JSON(200, gin.H{"configured": strings.TrimSpace(q.Key) != ""})
			return
		}
		if e != nil || len(secret) == 0 {
			c.AbortWithStatus(409)
			return
		}
		if action == "search" {
			if strings.TrimSpace(q.Title) == "" {
				c.AbortWithStatus(400)
				return
			}
			q.ID, q.Key, q.Filename, q.Format = "", "", "", ""
			matches, searchErr := providerReplies.get(c.Request.Context(), captionCacheKey(profilePath(c), action, secret, q), func(ctx context.Context) ([]byte, error) {
				rows, err := findCaptions(ctx, q, string(secret))
				if err != nil {
					return nil, err
				}
				return json.Marshal(rows)
			})
			if searchErr != nil {
				c.AbortWithStatus(502)
				return
			}
			c.Data(200, "application/json; charset=utf-8", matches)
			return
		}
		if action != "download" {
			c.AbortWithStatus(404)
			return
		}
		if len(q.ID) > 165 {
			c.AbortWithStatus(400)
			return
		}
		q = captionRequest{Provider: q.Provider, ID: q.ID}
		data, err = providerReplies.get(c.Request.Context(), captionCacheKey(profilePath(c), action, secret, q), func(ctx context.Context) ([]byte, error) {
			return downloadCaption(ctx, q, string(secret))
		})
		format = "srt"
		if bytes.HasPrefix(data, []byte("WEBVTT")) {
			format = "vtt"
		} else if bytes.Contains(data, []byte("[Events]")) {
			format = "ass"
		}
	}
	if err != nil {
		c.AbortWithStatus(502)
		return
	}
	vtt, err := flow.SubtitleWebVTTContext(c.Request.Context(), data, "."+strings.TrimPrefix(format, "."))
	if err != nil {
		c.AbortWithStatus(422)
		return
	}
	c.Data(200, "text/vtt; charset=utf-8", vtt)
}

// Imported captions live only in memory. A separate random id prevents
// identical grants for the same episode from sharing uploaded captions.
type temporaryTrack struct {
	token string
	until int64
	data  []byte
}

var trackMu sync.Mutex
var tracksByResource = map[string]temporaryTrack{}

func attachCaption(c *gin.Context) {
	var q struct{ Path, Text string }
	if c.ShouldBindJSON(&q) != nil || playbackSignerError != nil || !strings.HasPrefix(q.Path, "/flow/play/") {
		c.AbortWithStatus(400)
		return
	}
	token := strings.Split(strings.TrimPrefix(q.Path, "/flow/play/"), "/")[0]
	claim, err := playbackSigner.Verify(token, time.Now())
	if err != nil {
		c.AbortWithStatus(401)
		return
	}
	lifetime, active := links.use(claim, false)
	if !active || claim.Viewer != viewerID(c) {
		c.AbortWithStatus(403)
		return
	}
	vtt := []byte(q.Text)
	err = flow.ValidateSubtitleContext(c.Request.Context(), vtt, ".vtt")
	if err != nil || len(vtt) > 4<<20 {
		c.AbortWithStatus(422)
		return
	}
	resource := keepAttachedCaption(lifetime, token, claim.Expires, vtt)
	if resource == "" {
		c.AbortWithStatus(503)
		return
	}
	c.JSON(200, gin.H{"path": resource})
}
func keepAttachedCaption(lifetime context.Context, token string, expires int64, vtt []byte) string {
	var id [16]byte
	if _, err := rand.Read(id[:]); err != nil {
		return ""
	}
	resource := "/user-" + hex.EncodeToString(id[:]) + ".vtt"
	trackMu.Lock()
	used := 0
	for k, v := range tracksByResource {
		if v.until <= time.Now().Unix() {
			delete(tracksByResource, k)
		} else {
			used += len(v.data)
		}
	}
	if len(tracksByResource) >= 128 || used+len(vtt) > 32<<20 {
		trackMu.Unlock()
		return ""
	}
	tracksByResource[resource] = temporaryTrack{token, expires, vtt}
	trackMu.Unlock()
	context.AfterFunc(lifetime, func() { trackMu.Lock(); delete(tracksByResource, resource); trackMu.Unlock() })
	return "/flow/play/" + token + resource
}
func serveAttachedCaption(c *gin.Context) {
	trackMu.Lock()
	v, ok := tracksByResource[c.Param("resource")]
	trackMu.Unlock()
	if !ok || v.token != c.Param("token") || v.until <= time.Now().Unix() {
		c.AbortWithStatus(404)
		return
	}
	c.Header("Cache-Control", "private, no-store")
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Content-Disposition", "attachment; filename=captions.vtt")
	c.Data(200, "text/vtt; charset=utf-8", v.data)
}
