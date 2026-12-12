package api

import (
	"net/http"
	"server/searchstatus"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"

	"server/rutor/models"
	sets "server/settings"
	"server/torznab"
	"server/web/api/utils"
)

// torznabSearch godoc
//
//	@Summary		Makes a torznab search
//	@Description	Makes a torznab search.
//
//	@Tags			API
//
//	@Param			query	query	string	true	"Torznab query"
//	@Param			index	query	string	false	"Indexer index (-1 = all configured)"
//	@Param			cat		query	string	false	"Torznab categories, comma-separated; omit to use each indexer's configured categories, pass empty to search all"
//	@Param			offset	query	string	false	"Result offset for pagination"
//	@Param			limit	query	string	false	"Max results (default 100, capped at 250)"
//
//	@Produce		json
//	@Success		200	{array}	models.TorrentDetails	"Torznab torrent search result(s)"
//	@Router			/torznab/search [get]
type detailedSearchResponse struct {
	SchemaVersion int                      `json:"schema_version"`
	Items         []*models.TorrentDetails `json:"items"`
	Sources       []searchstatus.Status    `json:"sources"`
}

func torznabSearch(c *gin.Context) {
	if !sets.BTsets().EnableTorznabSearch {
		c.JSON(http.StatusBadRequest, []string{})
		return
	}
	query := utils.DecodeQueryValue(c.Query("query"))
	specification := torznab.Query{Text: query, Type: c.Query("type"), IMDb: c.Query("imdbid"), TMDB: c.Query("tmdbid"), TVDB: c.Query("tvdbid"), Year: c.Query("year"), Season: c.Query("season"), Episode: c.Query("ep")}
	if err := specification.Validate(); err != nil {
		abortWithErrorCode(c, 400, "INVALID_SEARCH_QUERY", err)
		return
	}
	indexStr := c.DefaultQuery("index", "-1")
	index := -1
	if i, err := strconv.Atoi(indexStr); err == nil {
		index = i
	}

	// Without a cat parameter every indexer searches the categories it is
	// configured for (movies + TV unless changed). A cat parameter overrides
	// that for this one search, and an empty one searches all categories.
	var cat *string
	if value, ok := c.GetQuery("cat"); ok {
		cat = &value
	}
	offset := 0
	if o, err := strconv.Atoi(c.DefaultQuery("offset", "0")); err == nil && o > 0 {
		offset = o
	}
	limit := 100
	if l, err := strconv.Atoi(c.DefaultQuery("limit", "100")); err == nil && l > 0 {
		limit = l
	}
	if limit > 250 {
		limit = 250
	}

	list, outcomes := torznab.SearchDetailedQuery(c.Request.Context(), specification, index, cat, offset, limit)
	if list == nil {
		list = []*models.TorrentDetails{}
	}
	if c.Query("details") == "true" {
		c.JSON(200, detailedSearchResponse{1, list, outcomes})
		return
	}
	c.JSON(200, list)
}

type torznabCapsCategory struct {
	ID            string                `json:"id"`
	Name          string                `json:"name"`
	Subcategories []torznabCapsCategory `json:"subcategories,omitempty"`
}

type torznabCapsResponse struct {
	SchemaVersion int               `json:"schema_version"`
	Searching     torznab.Searching `json:"searching"`
	Limits        struct {
		Max     int `json:"max"`
		Default int `json:"default"`
	} `json:"limits"`
	Categories []torznabCapsCategory `json:"categories"`
}

func torznabCapsCategoryFromModel(cat torznab.CapsCategory) torznabCapsCategory {
	out := torznabCapsCategory{
		ID:   cat.ID,
		Name: cat.Name,
	}
	for _, sub := range cat.Subcats {
		out.Subcategories = append(out.Subcategories, torznabCapsCategoryFromModel(sub))
	}
	return out
}

// torznabCaps godoc
//
//	@Summary		Fetch torznab indexer capabilities
//	@Description	Returns the categories and limits advertised by a configured indexer.
//
//	@Tags			API
//
//	@Param			index	query	string	true	"Indexer index in the configured list"
//
//	@Produce		json
//	@Success		200	{object}	torznabCapsResponse	"Indexer capabilities"
//	@Router			/torznab/caps [get]
func torznabCaps(c *gin.Context) {
	if !sets.BTsets().EnableTorznabSearch {
		c.JSON(http.StatusBadRequest, gin.H{"error": "torznab disabled"})
		return
	}

	indexStr := c.Query("index")
	if indexStr == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "index required"})
		return
	}
	index, err := strconv.Atoi(indexStr)
	if err != nil || index < 0 || index >= len(sets.BTsets().TorznabUrls) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid index"})
		return
	}

	config := sets.BTsets().TorznabUrls[index]
	if config.Host == "" || config.Key == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "indexer not configured"})
		return
	}

	caps, err := torznab.FetchCaps(c.Request.Context(), config.Host, config.Key)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": errorMessage(err)})
		return
	}

	resp := torznabCapsResponse{SchemaVersion: 1, Searching: caps.Searching}
	resp.Limits.Max = caps.Limits.Max
	resp.Limits.Default = caps.Limits.Default
	for _, cat := range caps.Categories {
		resp.Categories = append(resp.Categories, torznabCapsCategoryFromModel(cat))
	}
	c.JSON(200, resp)
}

type torznabTestReq struct {
	Host string `json:"host"`
	Key  string `json:"key"`
}

func torznabTest(c *gin.Context) {
	if !localManager(c) {
		c.AbortWithStatusJSON(403, gin.H{"error": "Test new indexer addresses from the local dashboard on this server."})
		return
	}
	var req torznabTestReq
	if err := c.ShouldBindJSON(&req); err != nil {
		abortWithJSONError(c, http.StatusBadRequest, err)
		return
	}

	started := time.Now()
	testErr := torznab.Test(c.Request.Context(), req.Host, req.Key)
	observation := searchstatus.Outcome("torznab", 0, 1, started, testErr)
	observation.QueryMode = "caps_test"
	searchstatus.Record(searchstatus.EndpointKey("torznab", req.Host, req.Key), observation)
	if err := testErr; err != nil {
		outcome := searchstatus.Outcome("torznab", 0, 0, time.Now(), err)
		c.JSON(200, gin.H{"success": false, "error": errorMessage(err), "state": outcome.State})
		return
	}
	c.JSON(200, gin.H{"success": true})
}
