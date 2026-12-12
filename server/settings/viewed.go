package settings

import (
	"encoding/json"
	"sync"
	"time"

	"server/log"
)

// Keep each Viewed read-modify-write intact across playback and /viewed calls.
// Take this lock after dbMigrationLock, which protects the storage backend.
var viewedMu sync.RWMutex

// Viewed marks one torrent file as watched. TimeCode is the playback position
// in seconds; it is stored only while BTSets.TrackTimecode is on (otherwise 0).
type Viewed struct {
	Duration          float64    `json:"duration,omitempty"`
	PositionSource    string     `json:"position_source,omitempty"`
	PositionUpdatedAt *time.Time `json:"position_updated_at,omitempty"`
	Completed         *bool      `json:"completed,omitempty"`
	Hash              string     `json:"hash"`
	FileIndex         int        `json:"file_index"`
	TimeCode          float64    `json:"timecode"`
}

// readIndexes decodes a torrent's viewed record: file index -> timecode. It
// also accepts the pre-timecode format ({"1":{}}), reading those marks as 0.
func readIndexes(buf []byte) map[int]float64 {
	m := map[int]float64{}
	if json.Unmarshal(buf, &m) == nil {
		if m == nil {
			return map[int]float64{}
		}
		return m
	}
	m = map[int]float64{}
	var old map[int]struct{}
	if json.Unmarshal(buf, &old) == nil {
		for k := range old {
			m[k] = 0
		}
	}
	return m
}

func trackTimecode() bool {
	sets := BTsets()
	return sets != nil && sets.TrackTimecode
}

// SetViewed stores the mark with the caller's timecode (a client reporting
// its position through /viewed).
func SetViewed(vv *Viewed) {
	dbMigrationLock.RLock()
	defer dbMigrationLock.RUnlock()
	viewedMu.Lock()
	defer viewedMu.Unlock()
	val := vv.TimeCode
	m := readIndexes(tdb.Get("Viewed", vv.Hash))
	// Explicit completion edits do not manufacture or erase a saved position.
	if vv.Completed != nil && vv.PositionSource == "" && val == 0 {
		val = m[vv.FileIndex]
	}
	updateViewedMetadataLocked(vv, trackTimecode() && (vv.TimeCode > 0 || vv.PositionSource != ""))
	if !trackTimecode() && !(vv.Completed != nil && vv.PositionSource == "" && vv.TimeCode == 0) {
		val = 0
	}

	m[vv.FileIndex] = val
	buf, err := json.Marshal(m)
	if err == nil {
		tdb.Set("Viewed", vv.Hash, buf)
	} else {
		log.TLogln("Error set viewed:", err)
	}
}

// MarkViewed marks a file as watched without touching a timecode already
// stored for it. Internal callers (playback start, the bot) know nothing about
// the position, and SetViewed with 0 would reset the one a client saved.
func MarkViewed(hash string, fileIndex int) {
	dbMigrationLock.RLock()
	defer dbMigrationLock.RUnlock()
	viewedMu.Lock()
	defer viewedMu.Unlock()
	m := readIndexes(tdb.Get("Viewed", hash))
	if _, ok := m[fileIndex]; ok {
		return
	}
	m[fileIndex] = 0
	buf, err := json.Marshal(m)
	if err == nil {
		tdb.Set("Viewed", hash, buf)
	} else {
		log.TLogln("Error set viewed:", err)
	}
}

func RemViewed(vv *Viewed) {
	dbMigrationLock.RLock()
	defer dbMigrationLock.RUnlock()
	viewedMu.Lock()
	defer viewedMu.Unlock()
	removeViewedMetadataLocked(vv.Hash, vv.FileIndex)
	if vv.FileIndex == -1 {
		tdb.Rem("Viewed", vv.Hash)
		return
	}
	buf := tdb.Get("Viewed", vv.Hash)
	if len(buf) == 0 {
		return
	}
	m := readIndexes(buf)
	delete(m, vv.FileIndex)
	buf, err := json.Marshal(m)
	if err != nil {
		log.TLogln("Error rem viewed:", err)
		return
	}
	tdb.Set("Viewed", vv.Hash, buf)
}

type viewedMetadataKey struct {
	Hash      string
	FileIndex int
}

func indexViewedMetadataLocked() map[viewedMetadataKey]ViewedMetadata {
	recentMu.Lock()
	metadata := viewedMetadataLocked()
	recentMu.Unlock()
	index := make(map[viewedMetadataKey]ViewedMetadata, len(metadata.Items))
	for _, row := range metadata.Items {
		key := viewedMetadataKey{Hash: row.Hash, FileIndex: row.FileIndex}
		if _, exists := index[key]; !exists {
			index[key] = row
		}
	}
	return index
}

func buildViewedEntry(hash string, index int, tc float64, meta map[viewedMetadataKey]ViewedMetadata) *Viewed {
	v := &Viewed{Hash: hash, FileIndex: index, TimeCode: tc}
	if row, ok := meta[viewedMetadataKey{Hash: hash, FileIndex: index}]; ok {
		v.PositionSource = row.PositionSource
		v.PositionUpdatedAt = row.PositionUpdatedAt
		v.Completed = row.Completed
	}
	if tc > 0 && v.PositionSource == "" {
		v.PositionSource = "legacy_saved"
	}
	return v
}

func readViewedEntries(hash string, meta map[viewedMetadataKey]ViewedMetadata) []*Viewed {
	buf := tdb.Get("Viewed", hash)
	if len(buf) == 0 {
		return []*Viewed{}
	}
	indexes := readIndexes(buf)
	ret := make([]*Viewed, 0, len(indexes))
	for i, tc := range indexes {
		ret = append(ret, buildViewedEntry(hash, i, tc, meta))
	}
	return ret
}

func ListViewed(hash string) []*Viewed {
	dbMigrationLock.RLock()
	defer dbMigrationLock.RUnlock()
	viewedMu.RLock()
	defer viewedMu.RUnlock()
	meta := indexViewedMetadataLocked()
	if hash != "" {
		return readViewedEntries(hash, meta)
	}

	var ret []*Viewed
	for _, key := range tdb.List("Viewed") {
		buf := tdb.Get("Viewed", key)
		if len(buf) == 0 {
			continue
		}
		for i, tc := range readIndexes(buf) {
			ret = append(ret, buildViewedEntry(key, i, tc, meta))
		}
	}
	return ret
}

// ListViewedBatch returns viewed entries keyed by hash for all non-empty
// hashes while loading viewed metadata once per call and each distinct hash's
// viewed record once.
func ListViewedBatch(hashes []string) map[string][]*Viewed {
	out := make(map[string][]*Viewed)
	if len(hashes) == 0 {
		return out
	}
	dbMigrationLock.RLock()
	defer dbMigrationLock.RUnlock()
	viewedMu.RLock()
	defer viewedMu.RUnlock()
	meta := indexViewedMetadataLocked()
	for _, hash := range hashes {
		if hash == "" {
			continue
		}
		if _, seen := out[hash]; seen {
			continue
		}
		out[hash] = readViewedEntries(hash, meta)
	}
	return out
}
