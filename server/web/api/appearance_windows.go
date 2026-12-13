package api

import (
	"fmt"

	"golang.org/x/sys/windows/registry"
)

func desktopAccent() string {
	key, err := registry.OpenKey(registry.CURRENT_USER, "Software\\Microsoft\\Windows\\DWM", registry.QUERY_VALUE)
	if err != nil {
		return ""
	}
	defer key.Close()
	value, kind, err := key.GetIntegerValue("AccentColor")
	if err != nil || kind != registry.DWORD {
		return ""
	}
	return accentRGB(uint32(value))
}

// DWM stores the accent in ABGR byte order.
func accentRGB(value uint32) string {
	return fmt.Sprintf("#%02x%02x%02x", byte(value), byte(value>>8), byte(value>>16))
}
