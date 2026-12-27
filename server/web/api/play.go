package api

import (
	"context"
	"errors"
	"net/http"
	"path"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	sets "server/settings"
	"server/torr"
	"server/torr/state"
	"server/web/api/utils"
)

// play godoc
//
//	@Summary		Play given torrent by infohash
//	@Description	Play given torrent referenced by infohash and file id.
//
//	@Tags			API
//
//	@Param			hash		path	string	true	"Torrent infohash"
//	@Param			id			path	string	true	"File index in torrent"
//
//	@Produce		application/octet-stream
//	@Success		200	"Torrent data"
//	@Router			/play/{hash}/{id} [get]
func play(c *gin.Context) {
	hash := utils.DecodeQueryLink(c.Param("hash"))
	indexStr := c.Param("id")
	notAuth := c.GetBool("auth_required") && c.GetString(gin.AuthUserKey) == ""

	if hash == "" || indexStr == "" {
		abortWithJSONError(c, http.StatusNotFound, errors.New("no infohash or file index in link"))
		return
	}
	// Match /stream's source gate before parsing. Credential-free playback
	// accepts torrent identities, never remote fetches or local file paths.
	if err := utils.TestLink(hash, !notAuth); err != nil {
		abortWithJSONError(c, http.StatusBadRequest, errors.New("wrong link"))
		return
	}

	spec, err := utils.ParseLinkContext(c.Request.Context(), hash)
	if err != nil {
		abortWithJSONError(c, http.StatusInternalServerError, err)
		return
	}

	tor := torr.GetTorrent(spec.InfoHash.HexString())
	if tor == nil && notAuth {
		// StreamWA: let external players play an unknown torrent without auth by
		// auto-adding it (link is a magnet/hash — TestLink rejects remote URLs).
		if !sets.StreamWA {
			c.Header("WWW-Authenticate", "Basic realm=Authorization Required")
			c.AbortWithStatus(http.StatusUnauthorized)
			return
		}
		tor, err = torr.AddTorrent(spec, "", "", "", "")
		if err != nil {
			abortWithJSONError(c, http.StatusInternalServerError, err)
			return
		}
	}

	if tor == nil {
		abortWithJSONError(c, http.StatusInternalServerError, errors.New("error get torrent"))
		return
	}

	if tor.Stat == state.TorrentInDB {
		tor, err = torr.AddTorrent(spec, tor.Title, tor.Poster, tor.Data, tor.Category)
		if err != nil {
			abortWithJSONError(c, http.StatusInternalServerError, err)
			return
		}
	}

	if !tor.GotInfo() {
		abortWithJSONError(c, http.StatusInternalServerError, errors.New("torrent connection timeout"))
		return
	}

	// find file
	index := -1
	files := tor.Files()
	if len(files) == 1 {
		index = 1
	} else {
		ind, err := strconv.Atoi(indexStr)
		if err == nil {
			index = ind
		}
	}
	if index == -1 { // if file index not set and play file exec
		abortWithJSONError(c, http.StatusBadRequest, errors.New("file \"index\" is wrong"))
		return
	}

	if wantsAudioRemux(c) {
		serveAudioRemux(c, tor, index)
		return
	}

	// Phone capabilities also enter here. Join the existing per-torrent
	// preload rather than racing the first body read against a cold cache.
	if shouldPreloadOnPlay(c.Request) && !torr.IsInternalProbe(c.Request) && sets.CurrentFlow().AdaptiveStartup && sets.CurrentFlow().Enabled && largeVideo(files, index) {
		ctx, cancel := context.WithTimeout(c.Request.Context(), 5*time.Second)
		torr.PreloadOnPlay(ctx, tor, index)
		cancel()
		if c.Request.Context().Err() != nil {
			return
		}
	}
	tor.Stream(index, profileStream(c), c.Writer)
}

func largeVideo(files []*torr.File, id int) bool {
	for _, file := range files {
		if file != nil && file.Index+1 == id && file.Length >= 32<<20 {
			switch strings.ToLower(path.Ext(file.Path)) {
			case ".mkv", ".mp4", ".avi", ".mov", ".webm", ".m2ts", ".ts", ".mpeg", ".mpg", ".m4v", ".wmv", ".vob":
				return true
			}
			return false
		}
	}
	return false
}
