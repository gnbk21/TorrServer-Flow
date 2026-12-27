package torr

import (
	"crypto/rand"
	"encoding/json"
	"fmt"
	"net/http"
	"sync/atomic"
	"time"

	"server/diagnostics"
	"server/flow"
	"server/log"
	"server/settings"
	"server/torr/state"
	"server/torr/storage/torrstor"
)

type FlowRangeTrace struct {
	Timestamp      time.Time `json:"timestamp"`
	Group          string    `json:"group"`
	Method         string    `json:"method"`
	Start          int64     `json:"start"`
	End            int64     `json:"end"`
	Status         int       `json:"status"`
	BytesServed    int64     `json:"bytes_served"`
	LifetimeMs     int64     `json:"lifetime_ms"`
	TTFBMs         int64     `json:"ttfb_ms"`
	Cancelled      bool      `json:"cancelled"`
	Classification string    `json:"classification"`
}

var diagnosticSequence atomic.Uint64

type FlowStartupStatus struct {
	metricsOutcomeRecorded bool
	Reserve                *flow.ReservePlan    `json:"reserve,omitempty"`
	Phases                 []flow.StartupPhase  `json:"phases,omitempty"`
	MetadataRecovery       *MetadataRecovery    `json:"metadata_recovery,omitempty"`
	WaitBudgetMs           int64                `json:"wait_budget_ms"`
	WaitExtended           bool                 `json:"wait_extended"`
	Progress               *flow.StartupHistory `json:"progress,omitempty"`
	WaitReason             string               `json:"wait_reason"`
	StageStartedMs         int64                `json:"stage_started_ms"`
	ElapsedMs              int64                `json:"elapsed_ms"`
	FirstDHTPeerMs         int64                `json:"first_dht_peer_ms"`
	MetadataReadyMs        int64                `json:"metadata_ready_ms"`
	FirstPeerMs            int64                `json:"first_peer_ms"`
	FirstUsefulBlockMs     int64                `json:"first_useful_block_ms"`

	FileIndex                int    `json:"file_index"`
	State                    string `json:"state"`
	BootstrapHeadTargetBytes int64  `json:"bootstrap_head_target_bytes"`
	BootstrapTailTargetBytes int64  `json:"bootstrap_tail_target_bytes"`
	StartupTargetBytes       int64  `json:"startup_target_bytes"`
	BootstrapCompleteMs      int64  `json:"bootstrap_complete_ms"`
	ProbeStartMs             int64  `json:"probe_start_ms"`
	ProbeCompleteMs          int64  `json:"probe_complete_ms"`
	ProbeSuccess             bool   `json:"probe_success"`
	ProbeCached              bool   `json:"probe_cached"`
	StartupPrebufferMs       int64  `json:"startup_prebuffer_ms"`
	TimeToFirstByteMs        int64  `json:"time_to_first_byte_ms"`
}

// Retain an enlargement decision through unqualified observations. An explicit
// extra-wait limit may reduce optional insurance, and must replace that decision.
func (t *Torrent) recordStartupReserve(plan flow.ReservePlan, filling bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	previous := t.flowStartup.Reserve
	if previous == nil || !previous.Known || plan.ExtraWaitBudgetMs > 0 || (filling && plan.Known && plan.TargetBytes >= previous.TargetBytes) {
		t.flowStartup.Reserve = &plan
	}
}

func (t *Torrent) FlowStartup() FlowStartupStatus {
	if t == nil {
		return FlowStartupStatus{}
	}
	stream := t.SparseStatus().Stream
	t.mu.Lock()
	defer t.mu.Unlock()
	s := t.flowStartup
	if s.Reserve != nil {
		value := *s.Reserve
		if value.AdditionalFillSeconds != nil {
			seconds := *value.AdditionalFillSeconds
			value.AdditionalFillSeconds = &seconds
		}
		s.Reserve = &value
	}
	if s.MetadataRecovery != nil {
		value := *s.MetadataRecovery
		s.MetadataRecovery = &value
	}
	if s.State == "METADATA" && !t.flowAddedAt.IsZero() {
		s.ElapsedMs = time.Since(t.flowAddedAt).Milliseconds()
	}
	if s.Progress != nil {
		progress := s.Progress.Clone()
		s.Progress = &progress
	}
	if !t.flowStartupStarted.IsZero() && s.WaitReason != "READER_WINDOW" && s.WaitReason != "READY" && s.WaitReason != "PLAYING" && s.WaitReason != "FAILED" && s.WaitReason != "TIMEOUT" && s.WaitReason != "CANCELLED" {
		s.ElapsedMs = time.Since(t.flowStartupStarted).Milliseconds()
	}
	// Legacy timing fields use zero for not-yet-observed. The phase contract
	// keeps these unknown instead of presenting an unfinished operation as 0 ms.
	measured := func(value int64) int64 {
		if value <= 0 {
			return -1
		}
		return value
	}
	s.Phases = flow.StartupPhases(stream, s.MetadataReadyMs,
		measured(s.BootstrapCompleteMs), measured(s.ProbeStartMs),
		measured(s.ProbeCompleteMs), measured(s.StartupPrebufferMs),
		measured(s.TimeToFirstByteMs), s.ProbeCached)
	return s
}

func (t *Torrent) historyEvent(e flow.HistoryEvent) {
	if t == nil {
		return
	}
	if !t.flowAddedAt.IsZero() {
		elapsed := time.Since(t.flowAddedAt)
		if !e.Time.IsZero() {
			elapsed = e.Time.Sub(t.flowAddedAt)
		}
		t.timeline.Record(e, elapsed)
	}
	if t.bt == nil {
		return
	}
	e.Torrent = t.diagnosticID
	t.bt.history.Load().Record(e)
}

func (t *Torrent) FlowTimeline() flow.TimelineSnapshot { return t.timeline.Snapshot() }

func (t *Torrent) FlowIntegrity() flow.IntegritySnapshot { return t.integrity.Snapshot(time.Now()) }

func (t *Torrent) startupStage(stage string) {
	if t == nil {
		return
	}
	t.mu.Lock()
	if t.flowStartup.WaitReason == stage {
		t.mu.Unlock()
		return
	}
	t.flowStartup.WaitReason = stage
	config := settings.CurrentFlow()
	if config.MetricsEnabled && config.PlaybackWaitDiagnostics {
		flow.RecordStartupWait(stage)
	}
	if config.MetricsEnabled && !t.flowStartup.metricsOutcomeRecorded && (stage == "READY" || stage == "FAILED" || stage == "TIMEOUT" || stage == "CANCELLED") {
		flow.RecordStartupOutcome(stage)
		t.flowStartup.metricsOutcomeRecorded = true
	}
	elapsed := int64(0)
	if !t.flowStartupStarted.IsZero() {
		elapsed = time.Since(t.flowStartupStarted).Milliseconds()
	}
	t.flowStartup.StageStartedMs, t.flowStartup.ElapsedMs = elapsed, elapsed
	switch stage {
	case "READER_WINDOW":
		t.flowStartup.State = "PLAYING"
	case "READY", "PLAYING", "FAILED", "TIMEOUT", "CANCELLED":
		t.flowStartup.State = stage
	}
	file := t.flowStartup.FileIndex
	loaded := t.PreloadedBytes
	t.mu.Unlock()
	t.historyEvent(flow.HistoryEvent{Type: "startup", Stage: stage, File: file, OperationMeasured: true, ElapsedMs: elapsed, Bytes: loaded})
	if stage == "FAILED" || stage == "TIMEOUT" {
		diagnostics.Incidents.Capture("STARTUP_FAILURE")
	}
}

type ActiveRange struct {
	VerifiedAhead *int64    `json:"verified_ahead,omitempty"`
	ID            uint64    `json:"id"`
	Class         string    `json:"class"`
	Offset        int64     `json:"offset"`
	Delivered     int64     `json:"delivered"`
	LastWrite     time.Time `json:"last_write"`
	WriteMs       int64     `json:"write_ms"`
	PeakWriteMs   int64     `json:"peak_write_ms"`
}
type FlowSessionStatus struct {
	ActiveRanges            []ActiveRange         `json:"active_ranges,omitempty"`
	PositionKnown           bool                  `json:"position_known"`
	Supply                  flow.BufferSupply     `json:"supply"`
	Blocker                 BufferBlocker         `json:"blocker"`
	BufferSampleAgeMs       *int64                `json:"buffer_sample_age_ms,omitempty"`
	BufferSampledAtMs       int64                 `json:"buffer_sampled_at_ms"`
	BufferOffsetBytes       int64                 `json:"buffer_offset_bytes"`
	BurstHintSource         string                `json:"burst_hint_source"`
	ReadableContiguousBytes int64                 `json:"readable_contiguous_bytes"`
	VerifiedContiguousBytes int64                 `json:"verified_contiguous_bytes"`
	FrontierGrowthRate      *float64              `json:"frontier_growth_rate,omitempty"`
	WaitReason              string                `json:"wait_reason"`
	WaitExplanation         *flow.WaitExplanation `json:"wait_explanation,omitempty"`
	RequiredPieceSuppliers  *int                  `json:"required_piece_suppliers,omitempty"`
	flow.CounterSnapshot
	Group                     string                `json:"group"`
	SessionID                 string                `json:"session_id,omitempty"`
	FileIndex                 int                   `json:"file_index"`
	FileSize                  int64                 `json:"file_size"`
	State                     string                `json:"state"`
	ActiveReaders             int                   `json:"active_readers"`
	PlaybackOffsetBytes       int64                 `json:"playback_offset_bytes"`
	DemandOffsetBytes         int64                 `json:"demand_offset_bytes"`
	PlaybackOffsetSeconds     float64               `json:"playback_offset_seconds"`
	BufferAheadBytes          int64                 `json:"buffer_ahead_bytes"`
	BufferAheadSeconds        float64               `json:"buffer_ahead_seconds"`
	BufferExhaustionSeconds   *float64              `json:"buffer_exhaustion_seconds,omitempty"`
	BufferWarning             bool                  `json:"buffer_warning"`
	EstimatedMediaBitrate     float64               `json:"estimated_media_bitrate"`
	ObservedPlaybackRate      float64               `json:"observed_playback_rate"`
	ObservedConfidence        string                `json:"observed_confidence"`
	PlaybackConsumptionRate   float64               `json:"playback_consumption_rate"`
	TargetBufferSeconds       int                   `json:"target_buffer_seconds"`
	ForwardWindowPieces       int                   `json:"forward_window_pieces"`
	BitrateEstimateSource     string                `json:"bitrate_estimate_source"`
	BitrateEstimateConfidence string                `json:"bitrate_estimate_confidence"`
	DownloadRate              float64               `json:"download_rate"`
	RecentDownloadRate        float64               `json:"recent_download_rate"`
	DownloadRateSamples       int                   `json:"download_rate_samples"`
	UploadRate                float64               `json:"upload_rate"`
	SustainabilityRatio       float64               `json:"sustainability_ratio"`
	SupplyQualified           bool                  `json:"supply_qualified"`
	Delivery                  flow.DeliveryEvidence `json:"delivery"`
	Risk                      flow.RiskDecision     `json:"risk"`
	CacheUsed                 int64                 `json:"cache_used"`
	CacheSize                 int64                 `json:"cache_size"`
	ConnectedPeers            int                   `json:"connected_peers"`
	RangeRequestCount         uint64                `json:"range_request_count"`
	RangeCancelCount          uint64                `json:"range_cancel_count"`
	SeekCount                 uint64                `json:"seek_count"`
	SeekRecoveryMs            int64                 `json:"seek_recovery_ms"`
	WarmReconnectCount        uint64                `json:"warm_reconnect_count"`
	WarmReconnectTTFBMs       int64                 `json:"warm_reconnect_ttfb_ms"`
	LastClassification        string                `json:"last_classification"`
	LastTTFBMs                int64                 `json:"last_ttfb_ms"`
	Traces                    []FlowRangeTrace      `json:"traces,omitempty"`
}

type flowSession struct {
	diagnosticID uint64
	FlowSessionStatus
	fileOffset       int64
	demandOffset     int64 // Actual response position, including a blocked seek.
	lastSeen         time.Time
	ranges           map[uint64]*ActiveRange
	overflow         bool
	lastPlaybackSeq  uint64
	lastDeliveredSeq uint64
	lastSeekSeq      uint64
	lastWarmSeq      uint64
}

// flowStart records a logical playback session separately from a TCP request.
func (t *Torrent) flowStart(fileID int, file *File, group string, req *http.Request) (string, flow.RangeHint, uint64) {
	hint := flow.ParseRangeHint(req.Header.Get("Range"), file.Length)
	if t == nil {
		return "UNKNOWN", hint, 0
	}
	internal := group == torrstor.ProbeReaderGroup
	if !internal && req.Method == http.MethodGet {
		purpose := flow.Classify(req.Method, false, hint, file.Length, 0, false)
		if purpose != "HEAD_PROBE" && purpose != "TAIL_INDEX" {
			t.nextEpisodeFileChanged(fileID)
		}
	}
	if !internal && req.Method == http.MethodGet && settings.CurrentFlow().Enabled {
		if cache := torrstor.Global().CacheByHash(t.StorageHash()); cache != nil {
			cache.ClearWarmReserve()
		}
		t.mu.Lock()
		t.warmIdleSince = time.Time{}
		if t.flowStartup.FileIndex == fileID {
			t.flowStartup.State = "PLAYING"
			t.flowStartup.WaitReason = "PLAYING"
		}
		t.mu.Unlock()
	}
	if !settings.CurrentFlow().MetricsEnabled {
		return "UNKNOWN", hint, 0
	}
	key := fmt.Sprintf("%d/%s", fileID, group)
	t.flowMu.Lock()
	defer t.flowMu.Unlock()
	if t.flowSessions == nil {
		t.flowSessions = make(map[string]*flowSession)
	}
	// A torrent lifetime bounds the map, and this cap bounds hostile unique tokens.
	if len(t.flowSessions) >= 128 && t.flowSessions[key] == nil {
		var oldest string
		var at time.Time
		for k, s := range t.flowSessions {
			if oldest == "" || s.lastSeen.Before(at) {
				oldest, at = k, s.lastSeen
			}
		}
		delete(t.flowSessions, oldest)
	}
	s := t.flowSessions[key]
	if s == nil {
		s = &flowSession{diagnosticID: diagnosticSequence.Add(1), FlowSessionStatus: FlowSessionStatus{Group: group, SessionID: rand.Text(), FileIndex: fileID, FileSize: file.Length, State: "NEW"}, fileOffset: file.Offset}
		t.flowSessions[key] = s
	}
	purpose := flow.Classify(req.Method, internal, hint, file.Length, s.PlaybackOffsetBytes, s.RangeRequestCount > 0)
	classification := purpose
	if !settings.CurrentFlow().RangeClassification {
		classification = "UNKNOWN"
	}
	if !internal && req.Method == http.MethodGet {
		if s.State == "WARM_IDLE" {
			s.WarmReconnectCount++
			s.lastWarmSeq = s.RangeRequestCount + 1
		}
		if purpose == "SEEK" {
			t.historyEvent(flow.HistoryEvent{Type: "seek", File: fileID})
			if cache := torrstor.Global().CacheByHash(t.StorageHash()); cache != nil {
				cache.ResetFlowWindow(group, file.Index)
			}
			s.SeekCount++
			s.lastSeekSeq = s.RangeRequestCount + 1
			s.State = "SEEK_RECOVERY"
		} else if purpose != "HEAD_PROBE" && purpose != "TAIL_INDEX" {
			s.State = "PLAYING"
		}
		s.ActiveReaders++
	}
	s.RangeRequestCount++
	seq := s.RangeRequestCount
	if !internal && req.Method == http.MethodGet && purpose != "HEAD_PROBE" && purpose != "TAIL_INDEX" {
		s.lastPlaybackSeq = seq
		s.PositionKnown = false
		if s.ranges == nil {
			s.ranges = make(map[uint64]*ActiveRange)
		}
		if len(s.ranges) < 16 {
			s.ranges[seq] = &ActiveRange{ID: seq, Class: classification, Offset: hint.Start}
		} else {
			s.overflow = true
		}
	}
	s.LastClassification = classification
	s.lastSeen = time.Now()
	return classification, hint, seq
}

func (t *Torrent) FlowSessionID(fileID int, group string) string {
	t.flowMu.Lock()
	defer t.flowMu.Unlock()
	if session := t.flowSessions[fmt.Sprintf("%d/%s", fileID, group)]; session != nil {
		return session.SessionID
	}
	return ""
}

func (t *Torrent) flowReaderClosed(file *File, offset int64) {
	if t == nil || !settings.CurrentFlow().Enabled {
		return
	}
	if cache := torrstor.Global().CacheByHash(t.StorageHash()); cache != nil && cache.StreamingReaders() == 0 {
		t.mu.Lock()
		started := t.warmIdleSince.IsZero() && cache.StreamingReaders() == 0
		if started {
			t.warmIdleSince = time.Now()
		}
		t.mu.Unlock()
		if started && file != nil && file.Length > 0 && cache.PieceLength > 0 {
			position := file.Offset + offset
			if position < file.Offset {
				position = file.Offset
			}
			if position >= file.Offset+file.Length {
				position = file.Offset + file.Length - 1
			}
			piece := int(position / cache.PieceLength)
			fileFirst := int(file.Offset / cache.PieceLength)
			fileLast := int((file.Offset + file.Length - 1) / cache.PieceLength)
			budget := int64(32 << 20)
			if s := settings.BTsets(); s != nil && s.CacheSize > 0 {
				budget = min(budget, s.CacheSize/4)
			}
			ahead := int(max(int64(1), budget/cache.PieceLength))
			cache.SetWarmReserve(max(fileFirst, piece-2), min(fileLast, piece+ahead), torrentExpireTimeout())
		}
	}
}

// flowBodyStart tracks authoritative response demand without claiming delivery.
func (t *Torrent) flowBodyStart(fileID int, group string, seq uint64, offset int64) {
	if t == nil || seq == 0 {
		return
	}
	t.flowMu.Lock()
	defer t.flowMu.Unlock()
	if s := t.flowSessions[fmt.Sprintf("%d/%s", fileID, group)]; s != nil {
		if r := s.ranges[seq]; r != nil {
			r.Offset = offset
		}
		if seq != s.lastPlaybackSeq {
			return
		}
		s.demandOffset = max(int64(0), min(offset, s.FileSize))
		s.lastSeen = time.Now()
	}
}

// flowProgress follows delivered bytes throughout an open HTTP response. This
// is the server delivery position, not the player's decoded presentation time.
func (t *Torrent) flowProgress(fileID int, group string, seq uint64, offset int64, write ...time.Duration) {
	if t == nil || seq == 0 {
		return
	}
	t.flowMu.Lock()
	defer t.flowMu.Unlock()
	if s := t.flowSessions[fmt.Sprintf("%d/%s", fileID, group)]; s != nil {
		if r := s.ranges[seq]; r != nil {
			r.Delivered += max(int64(0), offset-r.Offset)
			r.Offset = offset
			r.LastWrite = time.Now()
			if len(write) > 0 {
				r.WriteMs = write[0].Milliseconds()
				r.PeakWriteMs = max(r.PeakWriteMs, r.WriteMs)
			}
			// An older connection may still be serving media. Promote only on a fresh
			// write after all competing media requests retire, never on a close or probe.
			if s.lastPlaybackSeq == 0 && !s.overflow && len(s.ranges) == 1 {
				s.lastPlaybackSeq = seq
				s.lastDeliveredSeq = seq
				s.State = "PLAYING"
			}
		}
		if seq != s.lastPlaybackSeq {
			return
		}
		s.PositionKnown = true
		s.PlaybackOffsetBytes = max(int64(0), min(offset, s.FileSize))
		s.demandOffset = s.PlaybackOffsetBytes
		s.lastSeen = time.Now()
	}
}

func (t *Torrent) flowEnd(fileID int, group string, seq uint64, tr FlowRangeTrace) {
	// An observer created before metrics were disabled still owns its reader
	// count. Always retire it; otherwise re-enabling metrics revives phantoms.
	if t == nil || seq == 0 {
		return
	}
	key := fmt.Sprintf("%d/%s", fileID, group)
	t.flowMu.Lock()
	defer t.flowMu.Unlock()
	s := t.flowSessions[key]
	if s == nil {
		return
	}
	delete(s.ranges, seq)
	if seq == s.lastPlaybackSeq {
		s.lastPlaybackSeq = 0
		s.PositionKnown = false
	}
	if tr.Cancelled {
		s.RangeCancelCount++
	}
	if tr.BytesServed > 0 && (tr.Status == http.StatusOK || tr.Status == http.StatusPartialContent) {
		if seq == s.lastSeekSeq {
			s.SeekRecoveryMs = tr.TTFBMs
		}
		if seq == s.lastWarmSeq {
			s.WarmReconnectTTFBMs = tr.TTFBMs
		}
	}
	if group != torrstor.ProbeReaderGroup && tr.Method == http.MethodGet {
		if s.ActiveReaders > 0 {
			s.ActiveReaders--
		}
		if s.ActiveReaders == 0 {
			s.overflow = false
			s.State = "WARM_IDLE"
		} else if s.lastDeliveredSeq == s.lastPlaybackSeq {
			s.State = "PLAYING"
		}
	}
	s.LastTTFBMs = tr.TTFBMs
	s.lastSeen = time.Now()
	if group != torrstor.ProbeReaderGroup {
		t.historyEvent(flow.HistoryEvent{Type: "response", File: fileID, Response: &flow.ResponseHistory{
			Session: s.diagnosticID, Method: tr.Method, Classification: tr.Classification, Status: tr.Status,
			BytesServed: tr.BytesServed, LifetimeMs: tr.LifetimeMs, TTFBMs: tr.TTFBMs, Cancelled: tr.Cancelled,
			FirstByteObserved: tr.BytesServed > 0,
		}})
	}
	if settings.CurrentFlow().RangeTraceEnabled {
		if len(s.Traces) >= 128 {
			copy(s.Traces, s.Traces[1:])
			s.Traces = s.Traces[:127]
		}
		s.Traces = append(s.Traces, tr)
		if settings.CurrentFlow().DebugFlow {
			if b, err := json.Marshal(tr); err == nil {
				log.TLogln("FLOW RANGE", string(b))
			}
		}
	}
}

func (t *Torrent) flowFirstByte(fileID int, group string, seq uint64, started time.Time, ttfb time.Duration) {
	if t == nil || group == torrstor.ProbeReaderGroup {
		return
	}
	t.mu.Lock()
	if t.flowStartup.FileIndex == fileID && !t.flowStartupStarted.IsZero() && t.flowStartup.TimeToFirstByteMs == 0 {
		t.flowStartup.TimeToFirstByteMs = started.Sub(t.flowStartupStarted).Milliseconds() + ttfb.Milliseconds()
	}
	t.mu.Unlock()
	t.historyEvent(flow.HistoryEvent{Type: "first_byte", File: fileID, OperationMeasured: true, ElapsedMs: ttfb.Milliseconds()})
	t.flowMu.Lock()
	if s := t.flowSessions[fmt.Sprintf("%d/%s", fileID, group)]; s != nil {
		// Only the newest playback response can finish a seek. Probes and
		// older overlapping responses cannot clear the current wait state.
		if seq == s.lastPlaybackSeq {
			s.lastDeliveredSeq = seq
			s.State = "PLAYING"
		}
		if seq == s.lastSeekSeq {
			s.SeekRecoveryMs = ttfb.Milliseconds()
			flow.RecordRecovery()
			t.historyEvent(flow.HistoryEvent{Type: "recovery", File: fileID, OperationMeasured: true, ElapsedMs: ttfb.Milliseconds()})
		}
		if seq == s.lastWarmSeq {
			s.WarmReconnectTTFBMs = ttfb.Milliseconds()
		}
	}
	t.flowMu.Unlock()
}

// FlowStatus returns a bounded diagnostic snapshot. The cache remains the
// authority for resident bytes, so buffer seconds stop at the first hole.
func (t *Torrent) FlowStatus() []FlowSessionStatus {
	return t.FlowStatusWithTraces(true)
}

// FlowStatusWithTraces lets frequent UI observations omit optional diagnostic
// history. The existing full snapshot remains the compatibility default.
func (t *Torrent) FlowStatusWithTraces(includeTraces bool) []FlowSessionStatus {
	if t == nil || !settings.CurrentFlow().MetricsEnabled {
		return nil
	}
	t.flowMu.Lock()
	out := make([]FlowSessionStatus, 0, len(t.flowSessions))
	var offsets []int64
	var demands []int64
	for _, s := range t.flowSessions {
		copy := s.FlowSessionStatus
		for _, r := range s.ranges {
			copy.ActiveRanges = append(copy.ActiveRanges, *r)
		}
		copy.DemandOffsetBytes = s.demandOffset
		copy.Traces = nil
		if includeTraces {
			copy.Traces = append([]FlowRangeTrace(nil), s.Traces...)
		}
		if copy.ActiveReaders == 0 && time.Since(s.lastSeen) >= time.Duration(settings.CurrentFlow().WarmSessionTimeoutSec)*time.Second {
			copy.State = "EXPIRED"
		}
		out = append(out, copy)
		offsets = append(offsets, s.fileOffset)
		demands = append(demands, s.demandOffset)
	}
	t.flowMu.Unlock()
	cache := torrstor.Global().CacheByHash(t.StorageHash())
	var status *state.TorrentStatus
	if includeTraces {
		status = t.Status()
	} else {
		summary := t.LibrarySummary()
		status = &summary
	}
	sparse := t.SparseStatus()
	for i := range out {
		s := &out[i]
		s.Delivery = flow.DeliveryEvidence{Mode: "IDLE", Confidence: "unknown", AgeMs: -1}
		s.Risk = flow.RiskDecision{Level: "UNKNOWN", Reason: "INSUFFICIENT_EVIDENCE", Confidence: "unknown"}
		f := t.fileByID(s.FileIndex)
		if f == nil {
			continue
		}
		t.mu.Lock()
		bitrate, duration, probeFile := t.BitRate, t.DurationSeconds, t.ProbeFileID
		t.mu.Unlock()
		if probeFile != s.FileIndex {
			bitrate, duration = "", 0
			if key, ok := t.probeKey(s.FileIndex); ok {
				if cached, ok := mediaProbes.Get(key, time.Now()); ok {
					bitrate, duration = cached.BitRate, cached.Duration
				}
			}
		}
		e := flow.MediaEstimate(s.FileSize, duration, bitrate)
		s.EstimatedMediaBitrate = e.BytesPerSecond * 8
		if e.BytesPerSecond > 0 {
			s.PlaybackOffsetSeconds = float64(s.PlaybackOffsetBytes) / e.BytesPerSecond
		}
		s.BitrateEstimateSource, s.BitrateEstimateConfidence = e.Source, e.Confidence
		if cache != nil {
			w := cache.FlowWindow(s.Group)
			s.RecentDownloadRate, s.DownloadRateSamples = w.RecentDownloadRate, w.DownloadRateSamples
			s.ObservedPlaybackRate, s.ObservedConfidence = w.ObservedPlaybackRate, w.ObservedConfidence
			s.TargetBufferSeconds, s.ForwardWindowPieces = w.TargetBufferSeconds, w.ForwardWindowPieces
			s.Delivery = w.Delivery
			s.FrontierGrowthRate = w.FrontierGrowthRate
			s.BurstHintSource = w.BurstHintSource
			s.SupplyQualified = w.Delivery.Confidence == "medium" || w.Delivery.Confidence == "high"
		}
		s.PlaybackConsumptionRate = e.BytesPerSecond
		if s.ObservedPlaybackRate > 0 && s.ObservedConfidence == "stable" && s.PlaybackConsumptionRate <= 0 {
			s.PlaybackConsumptionRate = s.ObservedPlaybackRate
		}
		s.DownloadRate, s.UploadRate, s.ConnectedPeers = status.DownloadSpeed, status.UploadSpeed, status.ActivePeers
		rate := s.Delivery.LongRate
		s.SustainabilityRatio = flow.Sustainability(rate,
			flow.Estimate{BytesPerSecond: s.PlaybackConsumptionRate})
		if cache == nil || cache.PieceLength <= 0 {
			continue
		}
		s.CacheUsed = cache.Filled()
		s.CounterSnapshot = cache.FlowCounters()
		// Only the detailed drawer needs per-response cache walks. Bound each scan
		// even on tiny-piece torrents. An omitted value means unavailable.
		if includeTraces {
			for k := range s.ActiveRanges {
				r := &s.ActiveRanges[k]
				if r.Offset < 0 || r.Offset >= s.FileSize {
					continue
				}
				a := offsets[i] + r.Offset
				end := min(offsets[i]+s.FileSize, a+min(int64(64<<20), 256*cache.PieceLength))
				verified := cache.VerifiedContiguousAvailable(a, end)
				r.VerifiedAhead = &verified
			}
		}
		if sets := settings.BTsets(); sets != nil {
			s.CacheSize = sets.CacheSize
		}
		start := offsets[i] + demands[i]
		end := offsets[i] + s.FileSize
		if start < offsets[i] || start >= end {
			continue
		}
		s.BufferAheadBytes, s.VerifiedContiguousBytes = cache.ContiguousBuffers(start, end)
		// All three counts now describe the same file-relative demand anchor.
		// Sampling remains observational; another writer can advance between reads.
		s.BufferSampledAtMs, s.BufferOffsetBytes = time.Now().UnixMilli(), demands[i]
		s.ReadableContiguousBytes = s.BufferAheadBytes
		s.Supply = flow.AssessBufferSupply(s.PlaybackConsumptionRate, s.BufferAheadBytes, s.Delivery)
		if s.ActiveReaders > 0 && s.Group != torrstor.ProbeReaderGroup {
			s.Blocker = bufferBlocker(sparse, int(start/cache.PieceLength), cache.PieceLength, time.Now())
		}
		evidence := sparseSessionEvidence(sparse, int(start/cache.PieceLength), s.BufferAheadBytes, rate, s.PlaybackConsumptionRate, status.ActivePeers, status.PendingPeers)
		if !s.SupplyQualified {
			evidence.ConsumptionRate = 0
		}
		explanation := flow.ExplainSparse(evidence)
		s.WaitExplanation = &explanation
		s.WaitReason = explanation.Reason
		if evidence.Fresh && evidence.HasWindow {
			suppliers := evidence.Suppliers
			s.RequiredPieceSuppliers = &suppliers
		}
		s.BufferAheadSeconds = flow.BufferSeconds(s.BufferAheadBytes,
			flow.Estimate{BytesPerSecond: s.PlaybackConsumptionRate})
		s.Risk = flow.BufferRisk(s.BufferAheadBytes, s.PlaybackConsumptionRate, s.RecentPieceWaitP95Ms, s.RequiredPieceSuppliers, s.Delivery, settings.CurrentFlow().TargetBufferSeconds, settings.CurrentFlow().MaxBufferSeconds)
		if s.SupplyQualified && s.ActiveReaders > 0 && s.PlaybackOffsetBytes > 0 && s.BufferAheadBytes < end-start {
			if seconds, known := flow.BufferExhaustionSeconds(s.BufferAheadBytes, s.PlaybackConsumptionRate, rate); known {
				s.BufferExhaustionSeconds = &seconds
				s.BufferWarning = seconds < 30
			}
		}
	}
	sampledNow := time.Now().UnixMilli()
	for i := range out {
		out[i].BufferSampleAgeMs = nil
		if age := sampledNow - out[i].BufferSampledAtMs; out[i].BufferSampledAtMs > 0 && age >= 0 {
			out[i].BufferSampleAgeMs = &age
		}
	}

	return out
}
