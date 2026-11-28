package torr

import (
	"encoding/base32"
	"encoding/hex"
	"strings"
	"testing"

	"server/flow"
	"server/settings"
)

func TestBase32LookupResolvesLiveAndDBWithoutBreakingStrictHash(t *testing.T) {
	const v1Hex = "d8a666b76d4362ec853abab2f1554939a6e1831b"
	raw, err := hex.DecodeString(v1Hex)
	if err != nil {
		t.Fatal(err)
	}
	b32Upper := base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(raw)
	b32Lower := strings.ToLower(b32Upper)

	spec, err := ParseLink(b32Upper)
	if err != nil {
		t.Fatalf("ParseLink(base32 upper): %v", err)
	}
	if spec.InfoHash.HexString() != v1Hex {
		t.Fatalf("ParseLink(base32 upper) = %s, want %s", spec.InfoHash.HexString(), v1Hex)
	}
	specLower, err := ParseLink(b32Lower)
	if err != nil {
		t.Fatalf("ParseLink(base32 lower): %v", err)
	}
	if specLower.InfoHash != spec.InfoHash {
		t.Fatalf("ParseLink(base32 lower) = %s, want %s", specLower.InfoHash.HexString(), v1Hex)
	}

	if _, err := ParseLink("not-a-valid-base32-hash-0000000!"); err == nil {
		t.Fatal("malformed 32-char string must fail ParseLink")
	}
	if flow.ValidInfoHash(b32Upper) || flow.ValidInfoHash(b32Lower) {
		t.Fatal("flow.ValidInfoHash must reject 32-char Base32 names used by cache dir checks")
	}

	prevBt := helperEngine()
	settings.Path = t.TempDir()
	settings.InitSets(false, false, false)
	t.Cleanup(func() {
		settings.CloseDB()
		InitApiHelper(prevBt)
	})

	// Seed a DB-only torrent stored under canonical hex.
	AddTorrentDB(&Torrent{
		TorrentSpec: &TorrentSpec{
			InfoHash:    NewHashFromHex(v1Hex),
			DisplayName: "Base32 DB Fixture",
		},
		Title: "Base32 DB Fixture",
	})

	for _, key := range []string{b32Upper, b32Lower, strings.ToUpper(v1Hex), v1Hex} {
		if info := GetTorrentInfo(key); info == nil || info.Hash().HexString() != v1Hex {
			t.Fatalf("GetTorrentInfo(%q) = %v, want %s", key, info, v1Hex)
		}
	}

	// Verify live session lookup also resolves Base32 spellings.
	bt := NewBTS()
	InitApiHelper(bt)
	live := &Torrent{
		bt:          bt,
		TorrentSpec: &TorrentSpec{InfoHash: NewHashFromHex(v1Hex)},
		Title:       "Live Base32",
		gotInfoCh:   make(chan struct{}),
		closeCh:     make(chan struct{}),
	}
	bt.torrents[live.Hash()] = live

	if got := GetTorrent(b32Lower); got != live {
		t.Fatalf("GetTorrent(base32 lower) = %v, want live torrent", got)
	}
	if updated := SetTorrent(b32Upper, "Updated Title", "", "movies", ""); updated == nil || updated.Title != "Updated Title" {
		t.Fatalf("SetTorrent(base32 upper) = %v", updated)
	}
	DropTorrent(b32Upper)
	if _, exists := bt.torrents[live.Hash()]; exists {
		t.Fatal("DropTorrent(base32 upper) did not remove live torrent")
	}

	// Verify PrepareEpisode accepts Base32 and stores/removes using canonical hex without Session.
	if err := PrepareEpisode(b32Upper, 1, "unknown"); err == nil || !strings.Contains(err.Error(), "engine not started") {
		t.Fatalf("PrepareEpisode(base32) err = %v, want engine not started (past hash parse)", err)
	}
}
