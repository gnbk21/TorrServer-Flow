package netpolicy

import "testing"

func TestExactHostGrants(t *testing.T) {
	t.Setenv("FLOW_ALLOWED_LAN_ORIGINS", "http://127.0.0.1:8111")
	if !LANApproved("http://127.0.0.1:8111/list") || LANApproved("http://127.0.0.1:8112/list") || LANApproved("https://127.0.0.1:8111/list") {
		t.Fatal("invalid origin policy")
	}
}
