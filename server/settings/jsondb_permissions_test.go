package settings

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func resetDBSingletons(t *testing.T) {
	t.Helper()
	oldPath, oldRO := Path, ReadOnly
	oldTDB, oldJDB := tdb, globalJsonDB
	oldBolt := globalBboltDB
	oldSets := BTsets()
	globalJsonDB = nil
	globalBboltDB = nil
	t.Cleanup(func() {
		Path = oldPath
		ReadOnly = oldRO
		tdb = oldTDB
		globalJsonDB = oldJDB
		globalBboltDB = oldBolt
		StoreBTsets(oldSets)
		recordRecovery("settings", "")
	})
}

func TestJsonDBAndBoltKeepPrivatePermissions(t *testing.T) {
	resetDBSingletons(t)
	dir := t.TempDir()
	Path = dir
	ReadOnly = false

	db, ok := NewJsonDB().(*JsonDB)
	if !ok {
		t.Fatal("expected *JsonDB from NewJsonDB")
	}
	if db.fileMode&0o077 != 0 || db.fileMode != 0o600 {
		t.Fatalf("NewJsonDB().fileMode = %#o, want 0o600 (no group/other bits)", db.fileMode)
	}

	// Initial creation + ordinary save via JsonDB.
	if err := db.PutChecked("Settings", "BitTorr", []byte(`{"CacheSize":67108864}`)); err != nil {
		t.Fatal(err)
	}
	settingsFile := filepath.Join(dir, "settings.json")
	if runtime.GOOS != "windows" {
		info, err := os.Stat(settingsFile)
		if err != nil {
			t.Fatal(err)
		}
		if perm := info.Mode().Perm(); perm != 0o600 {
			t.Fatalf("initial settings.json perm = %#o, want 0o600", perm)
		}
	}

	// WAF save preserves unrelated keys and keeps private permissions.
	if err := SetWAFConfig(WAFConfig{Whitelist: []string{"127.0.0.1"}}); err != nil {
		t.Fatal(err)
	}
	if runtime.GOOS != "windows" {
		info, err := os.Stat(settingsFile)
		if err != nil {
			t.Fatal(err)
		}
		if perm := info.Mode().Perm(); perm != 0o600 {
			t.Fatalf("WAF-saved settings.json perm = %#o, want 0o600", perm)
		}
	}

	// Replacing a previously widened file tightens permissions rather than preserving 0o666/0o644.
	if runtime.GOOS != "windows" {
		if err := os.Chmod(settingsFile, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if err := db.PutChecked("Settings", "BitTorr", []byte(`{"CacheSize":134217728}`)); err != nil {
		t.Fatal(err)
	}
	if runtime.GOOS != "windows" {
		info, err := os.Stat(settingsFile)
		if err != nil {
			t.Fatal(err)
		}
		if perm := info.Mode().Perm(); perm != 0o600 {
			t.Fatalf("replaced settings.json perm = %#o, want 0o600", perm)
		}
	}

	// Failed/unreadable write preserves the existing file intact.
	before, err := os.ReadFile(settingsFile)
	if err != nil {
		t.Fatal(err)
	}
	if err := db.PutChecked("Settings", "BitTorr", []byte(`{"not-valid`)); err == nil {
		t.Fatal("expected error for invalid JSON value")
	}
	after, err := os.ReadFile(settingsFile)
	if err != nil || !bytes.Equal(before, after) {
		t.Fatalf("failed write altered existing settings.json")
	}

	// Explicit repair keeps both the corrupt backup and repaired settings private.
	corrupt := []byte(`{"BitTorr":`)
	if err := os.WriteFile(settingsFile, corrupt, 0o600); err != nil {
		t.Fatal(err)
	}
	recordRecovery("settings", "SETTINGS_UNREADABLE")
	if err := db.PutChecked("Settings", "BitTorr", []byte(`{"CacheSize":67108864}`)); err != nil {
		t.Fatal(err)
	}
	backups, err := filepath.Glob(filepath.Join(dir, "flow-corrupt-settings-*.json"))
	if err != nil || len(backups) != 1 {
		t.Fatalf("expected 1 corrupt backup, got %v (err=%v)", backups, err)
	}
	repaired, err := os.ReadFile(settingsFile)
	if err != nil || !json.Valid(repaired) {
		t.Fatalf("repaired settings invalid: %v", err)
	}
	if runtime.GOOS != "windows" {
		for _, p := range []string{settingsFile, backups[0]} {
			info, statErr := os.Stat(p)
			if statErr != nil || info.Mode().Perm() != 0o600 {
				t.Fatalf("%s perm = %#o (err=%v), want 0o600", p, info.Mode().Perm(), statErr)
			}
		}
	}

	// BoltDB state file should also be created owner-private on POSIX.
	boltDB := NewTDB()
	if boltDB == nil {
		t.Fatal("NewTDB returned nil")
	}
	t.Cleanup(boltDB.CloseDB)
	if runtime.GOOS != "windows" {
		info, err := os.Stat(filepath.Join(dir, "config.db"))
		if err != nil {
			t.Fatal(err)
		}
		if perm := info.Mode().Perm(); perm != 0o600 {
			t.Fatalf("config.db perm = %#o, want 0o600", perm)
		}
	}
}
