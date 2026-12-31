package bonjour

import (
	"net"
	"strings"
	"testing"
)

func TestAdvertisedEndpoints(t *testing.T) {
	if cleanHostname("Room One.local.") != "Room-One" || len(cleanHostname(strings.Repeat("例", 34))) > 63 {
		t.Fatal("invalid hostname")
	}
	ip := net.ParseIP("192.0.2.4")
	if matchesListener(ip, []string{"127.0.0.1"}) || !matchesListener(ip, []string{"192.0.2.4"}) || matchesListener(net.ParseIP("2001:db8::1"), []string{"0.0.0.0"}) {
		t.Fatal("bind filter")
	}
	i := net.Interface{Name: "Wi-Fi", Flags: net.FlagUp | net.FlagMulticast}
	if selectedInterface(i, []string{"other"}) || selectedInterface(i, []string{""}) || !selectedInterface(i, []string{" Wi-Fi "}) {
		t.Fatal("interface filter")
	}
	i.Flags |= net.FlagLoopback
	if selectedInterface(i, []string{"Wi-Fi"}) {
		t.Fatal("loopback")
	}
}
