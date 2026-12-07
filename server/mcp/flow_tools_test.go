package mcp

import (
	"context"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	mcpsdk "github.com/modelcontextprotocol/go-sdk/mcp"

	set "server/settings"
)

func TestFlowMCPTools(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	Mount(r)

	ts := httptest.NewServer(r)
	defer ts.Close()

	ctx := context.Background()
	client := mcpsdk.NewClient(&mcpsdk.Implementation{Name: "flow-test", Version: "1.0"}, nil)
	session, err := client.Connect(ctx, &mcpsdk.StreamableClientTransport{
		Endpoint:             ts.URL + "/mcp",
		DisableStandaloneSSE: true,
	}, nil)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	t.Cleanup(func() { _ = session.Close() })

	netRes, err := session.CallTool(ctx, &mcpsdk.CallToolParams{Name: "flow_network_health", Arguments: map[string]any{}})
	if err != nil || netRes.IsError {
		t.Fatalf("flow_network_health failed: err=%v res=%+v", err, netRes)
	}

	prepRes, err := session.CallTool(ctx, &mcpsdk.CallToolParams{Name: "flow_prepare_episode", Arguments: map[string]any{"action": "status"}})
	if err != nil || prepRes.IsError {
		t.Fatalf("flow_prepare_episode status failed: err=%v res=%+v", err, prepRes)
	}

	diagRes, err := session.CallTool(ctx, &mcpsdk.CallToolParams{
		Name:      "flow_diagnostics",
		Arguments: map[string]any{"hash": "0123456789abcdef0123456789abcdef01234567"},
	})
	if err != nil || diagRes.IsError {
		t.Fatalf("flow_diagnostics failed: err=%v res=%+v", err, diagRes)
	}

	prevReadOnly := set.ReadOnly
	set.ReadOnly = true
	t.Cleanup(func() { set.ReadOnly = prevReadOnly })

	roRes, err := session.CallTool(ctx, &mcpsdk.CallToolParams{
		Name:      "flow_set_swarm_profile",
		Arguments: map[string]any{"profile": "adaptive"},
	})
	if err == nil && (roRes == nil || !roRes.IsError) {
		t.Fatal("flow_set_swarm_profile should reject writes when read-only is enabled")
	}
}
