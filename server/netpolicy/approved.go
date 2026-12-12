package netpolicy

import (
	"net/url"
	"os"
	"strings"
)

// LANApproved is a host-side grant. A dashboard request cannot grant itself
// access to private destinations by changing a settings field.
func LANApproved(endpoint string) bool {
	u, err := url.Parse(endpoint)
	if err != nil || ValidateDestination(u, true) != nil {
		return false
	}
	for _, value := range strings.Split(os.Getenv("FLOW_ALLOWED_LAN_ORIGINS"), ",") {
		origin, err := url.Parse(strings.TrimSpace(value))
		if err == nil && ValidateDestination(origin, true) == nil && origin.RawQuery == "" && (origin.Path == "" || origin.Path == "/") && sameOrigin(origin, u) {
			return true
		}
	}
	return false
}
