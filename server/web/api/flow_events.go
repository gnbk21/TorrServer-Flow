package api

import (
	"bytes"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"server/flow"
	"server/torr"
)

const (
	flowEventMaxHashes = 32
	flowEventInterval  = 1 * time.Second
)

var flowEventSlots = make(chan struct{}, 16)

type flowEventSnapshot struct {
	SampledAt string                        `json:"sampled_at"`
	Tray      torr.FlowTrayStatus           `json:"tray"`
	Network   torr.FlowNetworkStatus        `json:"network"`
	Flows     map[string]FlowStatusResponse `json:"flows,omitempty"`
}

func parseEventHashes(raw string) []string {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	parts := strings.Split(raw, ",")
	seen := make(map[string]struct{}, len(parts))
	out := make([]string, 0, min(len(parts), flowEventMaxHashes))
	for _, part := range parts {
		trimmed := strings.TrimSpace(part)
		if trimmed == "" {
			continue
		}
		norm, ok := flow.NormalizeLookupInfoHash(trimmed)
		if !ok {
			continue
		}
		if _, exists := seen[norm]; exists {
			continue
		}
		seen[norm] = struct{}{}
		out = append(out, norm)
		if len(out) >= flowEventMaxHashes {
			break
		}
	}
	return out
}

func collectFlowEventsSnapshot(hashes []string) flowEventSnapshot {
	snap := flowEventSnapshot{
		SampledAt: time.Now().UTC().Format(time.RFC3339Nano),
		Tray:      torr.SnapshotFlowTray(),
		Network:   torr.NetworkStatusSnapshot(),
	}
	if len(hashes) > 0 {
		flows := make(map[string]FlowStatusResponse, len(hashes))
		for _, hash := range hashes {
			if t := torr.GetTorrentInfo(hash); t != nil {
				flows[hash] = buildFlowStatus(hash, t, false, false)
			}
		}
		if len(flows) > 0 {
			snap.Flows = flows
		}
	}
	return snap
}

func writeFlowSSEEvent(w http.ResponseWriter, flusher http.Flusher, snap flowEventSnapshot) error {
	payload, err := json.Marshal(snap)
	if err != nil {
		return err
	}
	var frame bytes.Buffer
	frame.Grow(len(payload) + 32)
	frame.WriteString("event: snapshot\ndata: ")
	frame.Write(payload)
	frame.WriteString("\n\n")

	ctrl := http.NewResponseController(w)
	_ = ctrl.SetWriteDeadline(time.Now().Add(10 * time.Second))
	_, writeErr := w.Write(frame.Bytes())
	if writeErr != nil {
		return writeErr
	}
	if flusher != nil {
		flusher.Flush()
	}
	return nil
}

// flowEvents streams multiplexed Flow status snapshots over Server-Sent Events
// so UI clients avoid N+1 per-torrent HTTP polling while keeping existing REST
// endpoints available as automatic fallbacks.
func flowEvents(c *gin.Context) {
	select {
	case flowEventSlots <- struct{}{}:
		defer func() { <-flowEventSlots }()
	default:
		c.Header("Retry-After", "5")
		c.JSON(http.StatusTooManyRequests, gin.H{"error": "too many event streams"})
		return
	}

	hashes := parseEventHashes(c.Query("hashes"))
	c.Header("Content-Type", "text/event-stream; charset=utf-8")
	c.Header("Cache-Control", "no-cache, no-store, no-transform")
	c.Header("Connection", "keep-alive")
	c.Header("X-Accel-Buffering", "no")
	c.Header("X-Content-Type-Options", "nosniff")
	c.Status(http.StatusOK)

	flusher, _ := c.Writer.(http.Flusher)
	ctrl := http.NewResponseController(c.Writer)
	defer func() { _ = ctrl.SetWriteDeadline(time.Time{}) }()

	if err := writeFlowSSEEvent(c.Writer, flusher, collectFlowEventsSnapshot(hashes)); err != nil {
		return
	}

	ticker := time.NewTicker(flowEventInterval)
	defer ticker.Stop()

	ctx := c.Request.Context()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if err := writeFlowSSEEvent(c.Writer, flusher, collectFlowEventsSnapshot(hashes)); err != nil {
				return
			}
		}
	}
}
