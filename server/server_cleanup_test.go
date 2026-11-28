package server

import (
	"bytes"
	"crypto/sha1"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"server/flow"
	"server/lt"
	"server/settings"
	"server/torr"
	"server/torr/storage/torrstor"
)

func buildSharedPieceTorrent(t *testing.T) ([]byte, []byte, []byte, torr.TorrentSpec) {
	t.Helper()
	const pieceLen = 16384
	// File 1 = 20000 bytes (pieces 0..1), File 2 = 20000 bytes (pieces 1..2).
	// Piece 1 spans the tail of File 1 and the head of File 2.
	file1 := make([]byte, 20000)
	file2 := make([]byte, 20000)
	for i := range file1 {
		file1[i] = byte((i*7 + 1) & 0xff)
	}
	for i := range file2 {
		file2[i] = byte((i*13 + 3) & 0xff)
	}
	all := append(append([]byte(nil), file1...), file2...)
	var hashes []byte
	for off := 0; off < len(all); off += pieceLen {
		end := min(len(all), off+pieceLen)
		sum := sha1.Sum(all[off:end])
		hashes = append(hashes, sum[:]...)
	}
	info := []byte(fmt.Sprintf(
		"d5:filesld6:lengthi%de4:pathl7:ep1.bineed6:lengthi%de4:pathl7:ep2.bineee4:name4:show12:piece lengthi%de6:pieces%d:",
		len(file1), len(file2), pieceLen, len(hashes),
	))
	info = append(info, hashes...)
	info = append(info, 'e')
	metainfo := append([]byte("d4:info"), info...)
	metainfo = append(metainfo, 'e')
	parsed, err := lt.ParseTorrentBytes(metainfo)
	if err != nil {
		t.Fatal(err)
	}
	spec := torr.TorrentSpec{
		InfoHash:    torr.NewHashFromHex(parsed.InfoHash),
		InfoHashV1:  parsed.InfoHashV1,
		InfoHashV2:  parsed.InfoHashV2,
		InfoBytes:   metainfo,
		DisplayName: "show",
	}
	return metainfo, file1, file2, spec
}

func seedDiskPieces(t *testing.T, root string, spec torr.TorrentSpec, payload []byte, pieceLen int) {
	t.Helper()
	dir := filepath.Join(root, spec.StorageHash().HexString())
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	for p := 0; p*pieceLen < len(payload); p++ {
		start := p * pieceLen
		end := min(len(payload), start+pieceLen)
		if err := os.WriteFile(filepath.Join(dir, fmt.Sprintf("%d", p)), payload[start:end], 0600); err != nil {
			t.Fatal(err)
		}
	}
}

func writePrepState(t *testing.T, stateDir, storageRoot string, spec torr.TorrentSpec, file1Len, file2Len int64, states [2]string) {
	t.Helper()
	type rec struct {
		torr.PreparationJob
		Spec                   torr.TorrentSpec
		StorageRoot            string
		Offset                 int64
		First, Last            int
		PieceLength, TotalSize int64
	}
	const plen = int64(16384)
	total := file1Len + file2Len
	rows := []rec{
		{
			PreparationJob: torr.PreparationJob{
				ID:        spec.InfoHash.HexString() + ":1",
				Hash:      spec.InfoHash.HexString(),
				FileIndex: 1,
				State:     states[0],
				Length:    file1Len,
			},
			Spec: spec, StorageRoot: storageRoot, Offset: 0,
			First: 0, Last: 1, PieceLength: plen, TotalSize: total,
		},
		{
			PreparationJob: torr.PreparationJob{
				ID:        spec.InfoHash.HexString() + ":2",
				Hash:      spec.InfoHash.HexString(),
				FileIndex: 2,
				State:     states[1],
				Length:    file2Len,
			},
			Spec: spec, StorageRoot: storageRoot, Offset: file1Len,
			First: 1, Last: 2, PieceLength: plen, TotalSize: total,
		},
	}
	if err := flow.WritePreparationState(filepath.Join(stateDir, "flow-preparation.json"), rows); err != nil {
		t.Fatal(err)
	}
}

func TestStartupCleanupCoordinatesWithPreparation(t *testing.T) {
	oldPath, oldRO := settings.Path, settings.ReadOnly
	oldSets := settings.BTsets()
	t.Cleanup(func() {
		settings.Path = oldPath
		settings.ReadOnly = oldRO
		settings.StoreBTsets(oldSets)
	})

	_, file1, file2, spec := buildSharedPieceTorrent(t)
	allPayload := append(append([]byte(nil), file1...), file2...)
	staleHash := strings.Repeat("a", 40)

	for _, tc := range []struct {
		name              string
		removeCacheOnDrop bool
		sharedRoot        bool
		jobStates         [2]string
	}{
		{"shared-drop-true-ready", true, true, [2]string{"ready", "ready"}},
		{"shared-drop-false-paused", false, true, [2]string{"paused", "ready"}},
		{"separate-roots-drop-true", true, false, [2]string{"ready", "ready"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			stateDir := t.TempDir()
			diskRoot := t.TempDir()
			prepRoot := diskRoot
			if !tc.sharedRoot {
				prepRoot = filepath.Join(stateDir, "flow-pieces")
			}
			settings.Path = stateDir
			settings.ReadOnly = false
			settings.StoreBTsets(&settings.BTSets{
				UseDisk:           true,
				TorrentsSavePath:  diskRoot,
				RemoveCacheOnDrop: tc.removeCacheOnDrop,
				CacheSize:         64 << 20,
				ReaderReadAHead:   70,
				DisableDHT:        true,
				DisableUPNP:       true,
				DisablePEX:        true,
			})

			seedDiskPieces(t, prepRoot, spec, allPayload, 16384)
			writePrepState(t, stateDir, prepRoot, spec, int64(len(file1)), int64(len(file2)), tc.jobStates)
			// Add a stale unowned cache dir and an unrelated directory in diskRoot.
			if err := os.MkdirAll(filepath.Join(diskRoot, staleHash), 0700); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(diskRoot, staleHash, "0"), []byte("stale"), 0600); err != nil {
				t.Fatal(err)
			}
			unrelated := filepath.Join(diskRoot, "unrelated-dir")
			if err := os.MkdirAll(unrelated, 0700); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(unrelated, "keep.txt"), []byte("ok"), 0600); err != nil {
				t.Fatal(err)
			}

			// Simulate startup cleanup before/without active engine losing prepared data.
			cleanCache()

			for p := 0; p < 3; p++ {
				if _, err := os.Stat(filepath.Join(prepRoot, spec.StorageHash().HexString(), fmt.Sprintf("%d", p))); err != nil {
					t.Fatalf("prepared piece %d was deleted by cleanCache: %v", p, err)
				}
			}
			if _, err := os.Stat(filepath.Join(diskRoot, staleHash)); !os.IsNotExist(err) {
				t.Fatalf("stale unowned cache dir survived: %v", err)
			}
			if _, err := os.Stat(filepath.Join(unrelated, "keep.txt")); err != nil {
				t.Fatalf("unrelated directory was removed: %v", err)
			}

			// Restart engine with supplier offline and read both prepared files byte-for-byte.
			torrstor.Global().SetVerifiedResume(spec.StorageHash(), []byte{0x07}, int64(len(allPayload)))
			bt := torr.NewBTS()
			if err := bt.Connect(); err != nil {
				t.Fatal(err)
			}
			t.Cleanup(bt.Disconnect)

			tor, err := torr.NewTorrent(&spec, bt)
			if err != nil {
				t.Fatal(err)
			}
			if !tor.GotInfo() {
				t.Fatal("torrent did not load info")
			}
			for _, f := range tor.Files() {
				want := file1
				if f.Index == 1 {
					want = file2
				}
				r := tor.NewReader(f)
				if r == nil {
					t.Fatalf("nil reader for file %d", f.Index)
				}
				got, err := io.ReadAll(r)
				_ = r.Close()
				if err != nil || !bytes.Equal(got, want) {
					t.Fatalf("file %d mismatch after restart: err=%v len=%d want=%d", f.Index, err, len(got), len(want))
				}
			}
		})
	}
}

func TestStartupCleanupRetainsRootWhenManifestDamagedAndPreservesSharedPieceOnJobRemoval(t *testing.T) {
	oldPath, oldRO := settings.Path, settings.ReadOnly
	oldSets := settings.BTsets()
	t.Cleanup(func() {
		settings.Path = oldPath
		settings.ReadOnly = oldRO
		settings.StoreBTsets(oldSets)
	})

	_, file1, file2, spec := buildSharedPieceTorrent(t)
	allPayload := append(append([]byte(nil), file1...), file2...)

	t.Run("damaged-manifest-retains-root", func(t *testing.T) {
		stateDir := t.TempDir()
		diskRoot := t.TempDir()
		settings.Path = stateDir
		settings.ReadOnly = false
		settings.StoreBTsets(&settings.BTSets{
			UseDisk:           true,
			TorrentsSavePath:  diskRoot,
			RemoveCacheOnDrop: true,
			CacheSize:         64 << 20,
			DisableDHT:        true,
			DisableUPNP:       true,
			DisablePEX:        true,
		})
		seedDiskPieces(t, diskRoot, spec, allPayload, 16384)
		if err := os.WriteFile(filepath.Join(stateDir, "flow-preparation.json"), []byte(`{"broken`), 0600); err != nil {
			t.Fatal(err)
		}

		cleanCache()

		for p := 0; p < 3; p++ {
			if _, err := os.Stat(filepath.Join(diskRoot, spec.StorageHash().HexString(), fmt.Sprintf("%d", p))); err != nil {
				t.Fatalf("potentially owned piece %d removed despite damaged manifest: %v", p, err)
			}
		}

		if retained, retainAll := torr.PreparationCleanupRetention(diskRoot); !retainAll || len(retained) != 0 {
			t.Fatalf("expected retainAll=true on unreadable manifest, got retained=%v retainAll=%v", retained, retainAll)
		}
	})

	t.Run("remove-one-job-keeps-shared-piece", func(t *testing.T) {
		stateDir := t.TempDir()
		diskRoot := t.TempDir()
		settings.Path = stateDir
		settings.ReadOnly = false
		settings.StoreBTsets(&settings.BTSets{
			UseDisk:           true,
			TorrentsSavePath:  diskRoot,
			RemoveCacheOnDrop: true,
			CacheSize:         64 << 20,
			ReaderReadAHead:   70,
			DisableDHT:        true,
			DisableUPNP:       true,
			DisablePEX:        true,
		})
		seedDiskPieces(t, diskRoot, spec, allPayload, 16384)
		writePrepState(t, stateDir, diskRoot, spec, int64(len(file1)), int64(len(file2)), [2]string{"ready", "ready"})

		torrstor.Global().SetVerifiedResume(spec.StorageHash(), []byte{0x07}, int64(len(allPayload)))
		bt := torr.NewBTS()
		if err := bt.Connect(); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(bt.Disconnect)

		// Wait briefly for initial preparation tick to materialize job 1 & 2.
		deadline := time.Now().Add(5 * time.Second)
		for time.Now().Before(deadline) {
			if st := torr.PreparationSnapshot(); len(st.Jobs) == 2 {
				break
			}
			time.Sleep(50 * time.Millisecond)
		}
		if err := torr.PrepareEpisode(spec.InfoHash.HexString(), 1, "remove"); err != nil {
			t.Fatal(err)
		}
		// Piece 0 belongs only to job 1; piece 1 is shared with job 2; piece 2 belongs to job 2.
		deadline = time.Now().Add(5 * time.Second)
		for time.Now().Before(deadline) {
			st := torr.PreparationSnapshot()
			if len(st.Jobs) == 1 && st.Jobs[0].FileIndex == 2 {
				break
			}
			time.Sleep(100 * time.Millisecond)
		}
		if st := torr.PreparationSnapshot(); len(st.Jobs) != 1 || st.Jobs[0].FileIndex != 2 {
			t.Fatalf("expected only job 2 remaining, got %+v", st.Jobs)
		}
		if _, err := os.Stat(filepath.Join(diskRoot, spec.StorageHash().HexString(), "1")); err != nil {
			t.Fatalf("shared piece 1 was removed when job 1 was cleaned: %v", err)
		}
		if _, err := os.Stat(filepath.Join(diskRoot, spec.StorageHash().HexString(), "2")); err != nil {
			t.Fatalf("job 2 piece 2 missing: %v", err)
		}
	})
}
