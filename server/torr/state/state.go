package state

type TorrentStat int

func (t TorrentStat) String() string {
	switch t {
	case TorrentAdded:
		return "Torrent added"
	case TorrentGettingInfo:
		return "Torrent getting info"
	case TorrentPreload:
		return "Torrent preload"
	case TorrentWorking:
		return "Torrent working"
	case TorrentClosed:
		return "Torrent closed"
	case TorrentInDB:
		return "Torrent in db"
	default:
		return "Torrent unknown status"
	}
}

const (
	TorrentAdded = TorrentStat(iota)
	TorrentGettingInfo
	TorrentPreload
	TorrentWorking
	TorrentClosed
	TorrentInDB
)

type TorrentStatus struct {
	FileCount           int                   `json:"file_count,omitempty"`
	Title               string                `json:"title"`
	Category            string                `json:"category"`
	Poster              string                `json:"poster"`
	Data                string                `json:"data,omitempty"`
	Timestamp           int64                 `json:"timestamp"`
	Name                string                `json:"name,omitempty"`
	Hash                string                `json:"hash,omitempty"`
	InfoHashV1          string                `json:"info_hash_v1,omitempty"`
	InfoHashV2          string                `json:"info_hash_v2,omitempty"`
	TorrsHash           string                `json:"torrs_hash,omitempty"`
	Stat                TorrentStat           `json:"stat"`
	StatString          string                `json:"stat_string"`
	ActiveReaders       int                   `json:"active_readers"`
	WarmIdle            bool                  `json:"warm_idle"`
	FlowPlayback        []FlowPlaybackSummary `json:"flow_playback,omitempty"`
	LoadedSize          int64                 `json:"loaded_size,omitempty"`
	TorrentSize         int64                 `json:"torrent_size,omitempty"`
	PreloadedBytes      int64                 `json:"preloaded_bytes,omitempty"`
	PreloadSize         int64                 `json:"preload_size,omitempty"`
	DownloadSpeed       float64               `json:"download_speed,omitempty"`
	UploadSpeed         float64               `json:"upload_speed,omitempty"`
	TotalPeers          int                   `json:"total_peers,omitempty"`
	PendingPeers        int                   `json:"pending_peers,omitempty"`
	ActivePeers         int                   `json:"active_peers,omitempty"`
	ConnectedSeeders    int                   `json:"connected_seeders,omitempty"`
	HalfOpenPeers       int                   `json:"half_open_peers,omitempty"`
	BytesWritten        int64                 `json:"bytes_written,omitempty"`
	BytesWrittenData    int64                 `json:"bytes_written_data,omitempty"`
	BytesRead           int64                 `json:"bytes_read,omitempty"`
	BytesReadData       int64                 `json:"bytes_read_data,omitempty"`
	BytesReadUsefulData int64                 `json:"bytes_read_useful_data,omitempty"`
	ChunksWritten       int64                 `json:"chunks_written,omitempty"`
	ChunksRead          int64                 `json:"chunks_read,omitempty"`
	ChunksReadUseful    int64                 `json:"chunks_read_useful,omitempty"`
	ChunksReadWasted    int64                 `json:"chunks_read_wasted,omitempty"`
	PiecesDirtiedGood   int64                 `json:"pieces_dirtied_good,omitempty"`
	PiecesDirtiedBad    int64                 `json:"pieces_dirtied_bad,omitempty"`
	DurationSeconds     float64               `json:"duration_seconds,omitempty"`
	BitRate             string                `json:"bit_rate,omitempty"`

	FileStats []*TorrentFileStat `json:"file_stats,omitempty"`
}

// FlowPlaybackSummary is the small library-card projection of existing Flow
// telemetry. Detailed traces remain available only through the diagnostics API.
type FlowPlaybackSummary struct {
	FileIndex      int      `json:"file_index"`
	BufferSeconds  *float64 `json:"buffer_seconds"`
	Sustainability *float64 `json:"sustainability"`
	BufferWarning  bool     `json:"buffer_warning"`
}

type TorrentFileStat struct {
	Id     int    `json:"id,omitempty"`
	Path   string `json:"path,omitempty"`
	Length int64  `json:"length,omitempty"`
}
