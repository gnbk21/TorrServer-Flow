package torr

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"server/cachefs"
	"server/diagnostics"
	"server/flow"
	"server/lt"
	"server/settings"
	"server/torr/storage/torrstor"
)

const maxPreparationJobs = 16

type PreparationJob struct {
	PrefixOnly       bool   `json:"prefix_only,omitempty"`
	PrefixReady      bool   `json:"prefix_ready,omitempty"`
	ID               string `json:"id"`
	Hash             string `json:"hash"`
	FileIndex        int    `json:"file_index"`
	State            string `json:"state"`
	Length           int64  `json:"length"`
	VerifiedBytes    int64  `json:"verified_bytes"`
	ContiguousBytes  int64  `json:"contiguous_bytes"`
	PlaybackReady    bool   `json:"playback_ready"`
	ErrorCode        string `json:"error_code,omitempty"`
	SchedulingReason string `json:"scheduling_reason,omitempty"`
}
type preparationRecord struct {
	PreparationJob
	Spec                   TorrentSpec
	StorageRoot            string
	Offset                 int64
	First, Last            int
	PieceLength, TotalSize int64
}
type PreparationStatus struct {
	Jobs           []PreparationJob `json:"jobs"`
	QuotaBytes     int64            `json:"quota_bytes"`
	ReservedBytes  int64            `json:"reserved_bytes"`
	ErrorCode      string           `json:"error_code,omitempty"`
	RemainingBytes int64            `json:"remaining_bytes"`
	FreeBytes      *uint64          `json:"free_bytes,omitempty"`
	Concurrency    int              `json:"concurrency"`
}
type preparationManager struct {
	mu                  sync.Mutex
	bt                  *BTServer
	jobs                map[string]*preparationRecord
	name, root, failure string
}

func defaultPreparationRoot() string {
	root := filepath.Join(settings.Path, "flow-pieces")
	if s := settings.BTsets(); s != nil && s.UseDisk && s.TorrentsSavePath != "" {
		root = s.TorrentsSavePath
	}
	if absolute, err := filepath.Abs(root); err == nil {
		root = absolute
	}
	return root
}

func samePreparationRoot(a, b string) bool {
	if a == "" || b == "" {
		return false
	}
	if absA, err := filepath.Abs(a); err == nil {
		a = absA
	}
	if absB, err := filepath.Abs(b); err == nil {
		b = absB
	}
	a, b = filepath.Clean(a), filepath.Clean(b)
	if runtime.GOOS == "windows" && strings.EqualFold(a, b) {
		return true
	}
	if a == b {
		return true
	}
	rootA, errA := cachefs.Open(a, false)
	if errA != nil {
		return false
	}
	defer rootA.Close()
	rootB, errB := cachefs.Open(b, false)
	if errB != nil {
		return false
	}
	defer rootB.Close()
	infoA, errA := rootA.Stat(".")
	infoB, errB := rootB.Stat(".")
	return errA == nil && errB == nil && os.SameFile(infoA, infoB)
}

func loadPreparationManifest(name, defaultRoot string) (map[string]*preparationRecord, string, string) {
	jobs := make(map[string]*preparationRecord)
	root := defaultRoot
	var saved []*preparationRecord
	if err := flow.ReadPreparationState(name, &saved); err != nil {
		if os.IsNotExist(err) {
			return jobs, root, ""
		}
		return jobs, root, "STATE_READ"
	}
	if len(saved) > maxPreparationJobs {
		return jobs, root, "STATE_READ"
	}
	for _, j := range saved {
		if j != nil && jobs[j.ID] != nil {
			return make(map[string]*preparationRecord), root, "STATE_READ"
		}
		if j == nil || j.PieceLength <= 0 || j.TotalSize <= 0 || j.FileIndex < 1 || j.Spec.InfoHash.IsZero() || j.ID != preparationID(j.Spec.InfoHash, j.FileIndex) || j.Hash != j.Spec.InfoHash.HexString() || j.Length <= 0 || j.Offset < 0 || j.Offset > j.TotalSize-j.Length || j.First != int(j.Offset/j.PieceLength) || j.Last != int((j.Offset+j.Length-1)/j.PieceLength) {
			return make(map[string]*preparationRecord), root, "STATE_READ"
		}
		metadata, e := lt.ParseTorrentBytes(j.Spec.InfoBytes)
		if e != nil || (metadata.InfoHash != j.Hash && metadata.InfoHashV2 != j.Hash) || metadata.TotalSize != j.TotalSize || metadata.PieceLength != j.PieceLength || (len(metadata.PieceHashes) != metadata.NumPieces*40 && len(metadata.V2Files) == 0) {
			return make(map[string]*preparationRecord), root, "STATE_READ"
		}
		j.Spec.InfoHashV1 = metadata.InfoHashV1
		j.Spec.InfoHashV2 = metadata.InfoHashV2
		if j.StorageRoot != "" {
			if !filepath.IsAbs(j.StorageRoot) || filepath.Clean(j.StorageRoot) != j.StorageRoot {
				return make(map[string]*preparationRecord), root, "STATE_READ"
			}
			if len(jobs) > 0 && root != j.StorageRoot {
				return make(map[string]*preparationRecord), root, "STATE_READ"
			}
			root = j.StorageRoot
		}
		j.StorageRoot = root
		switch j.State {
		case "downloading", "ready", "paused", "cancelled", "error", "cleaning":
		default:
			return make(map[string]*preparationRecord), root, "STATE_READ"
		}
		j.VerifiedBytes = 0
		j.SchedulingReason = "QUEUED"
		j.ContiguousBytes = 0
		j.PlaybackReady = false
		j.PrefixReady = false
		if j.State == "ready" {
			j.State = "downloading"
		} // readiness must be reverified
		jobs[j.ID] = j
	}
	var rs []flow.PieceReservation
	for _, j := range jobs {
		rs = append(rs, flow.PieceReservation{Hash: j.Hash, First: j.First, Last: j.Last, PieceLength: j.PieceLength, TotalSize: j.TotalSize})
	}
	if _, err := flow.PreparationReserved(rs); err != nil {
		return make(map[string]*preparationRecord), root, "STATE_READ"
	}
	return jobs, root, ""
}

// PreparationCleanupRetention returns the lowercase storage hashes owned by
// preparation jobs inside candidateRoot. If the preparation manifest for that
// root is unreadable, retainAll is true so startup cleanup does not delete
// potentially owned offline episodes.
func PreparationCleanupRetention(candidateRoot string) (map[string]bool, bool) {
	defaultRoot := defaultPreparationRoot()
	manifest := filepath.Join(settings.Path, "flow-preparation.json")
	if engine := helperEngine(); engine != nil && engine.Session() != nil && engine.preparation != nil {
		p := engine.preparation
		p.mu.Lock()
		sameState := filepath.Clean(p.name) == filepath.Clean(manifest)
		if sameState && p.failure == "STATE_READ" {
			retainAll := samePreparationRoot(p.root, candidateRoot) || samePreparationRoot(defaultRoot, candidateRoot)
			p.mu.Unlock()
			return nil, retainAll
		}
		if sameState && p.failure != "READ_ONLY" {
			retained := make(map[string]bool)
			if samePreparationRoot(p.root, candidateRoot) {
				for _, j := range p.jobs {
					retained[strings.ToLower(j.Spec.StorageHash().HexString())] = true
				}
			}
			p.mu.Unlock()
			return retained, false
		}
		p.mu.Unlock()
	}

	jobs, root, failure := loadPreparationManifest(manifest, defaultRoot)
	if failure != "" {
		return nil, samePreparationRoot(root, candidateRoot) || samePreparationRoot(defaultRoot, candidateRoot)
	}
	retained := make(map[string]bool)
	if samePreparationRoot(root, candidateRoot) {
		for _, j := range jobs {
			retained[strings.ToLower(j.Spec.StorageHash().HexString())] = true
		}
	}
	return retained, false
}

func newPreparationManager(bt *BTServer) *preparationManager {
	torrstor.Global().ResetPreparationPlans()
	root := defaultPreparationRoot()
	p := &preparationManager{bt: bt, jobs: make(map[string]*preparationRecord), name: filepath.Join(settings.Path, "flow-preparation.json"), root: root}
	if settings.ReadOnly {
		p.failure = "READ_ONLY"
		return p
	}
	jobs, resolvedRoot, failure := loadPreparationManifest(p.name, root)
	p.root = resolvedRoot
	if failure != "" {
		p.failure = failure
		return p
	}
	p.jobs = jobs
	for _, j := range p.jobs {
		if reserved, _ := p.reserved(); reserved > int64(settings.CurrentFlow().PreparationQuotaMB)<<20 && j.State == "downloading" {
			j.State = "paused"
			j.ErrorCode = "QUOTA"
		}
		_ = p.configure(j.Spec.InfoHash)
	}
	return p
}

func preparationID(hash Hash, index int) string { return hash.HexString() + ":" + strconv.Itoa(index) }

func (p *preparationManager) hasActiveWork() bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	for _, job := range p.jobs {
		if job.State == "downloading" || job.State == "cleaning" {
			return true
		}
	}
	return false
}

func (p *preparationManager) records() []*preparationRecord {
	out := make([]*preparationRecord, 0, len(p.jobs))
	for _, j := range p.jobs {
		out = append(out, j)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out
}
func (p *preparationManager) save() error {
	if settings.ReadOnly {
		return errors.New("read-only state")
	}
	return flow.WritePreparationState(p.name, p.records())
}
func (p *preparationManager) reserved() (int64, error) {
	var rs []flow.PieceReservation
	for _, j := range p.jobs {
		rs = append(rs, flow.PieceReservation{Hash: j.Hash, First: j.First, Last: j.Last, PieceLength: j.PieceLength, TotalSize: j.TotalSize})
	}
	return flow.PreparationReserved(rs)
}
func (p *preparationManager) configure(hash Hash) error {
	ranges := make(map[string]torrstor.PreparationRange)
	for id, j := range p.jobs {
		if j.Spec.InfoHash == hash {
			ranges[id] = torrstor.PreparationRange{First: j.First, Last: j.Last, Active: j.State == "downloading" && j.SchedulingReason == ""}
		}
	}
	storageHash := hash
	for _, j := range p.jobs {
		if j.Spec.InfoHash == hash {
			if !NewHashFromHex(j.Spec.InfoHashV1).IsZero() {
				storageHash = NewHashFromHex(j.Spec.InfoHashV1)
			}
			break
		}
	}
	return torrstor.Global().ConfigurePreparation(storageHash, torrstor.PreparationStorage{Root: p.root, Ranges: ranges})
}

// Library deletion must stop durable jobs before removing their torrent. The
// same cleanup fence as explicit job removal owns active readers and disk work.
func (p *preparationManager) removeTorrentJobs(hash Hash) (bool, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	previous := make(map[*preparationRecord]string)
	for _, j := range p.jobs {
		if j.Spec.InfoHash == hash {
			previous[j] = j.State
		}
	}
	if len(previous) == 0 {
		return false, nil
	}
	if p.failure != "" {
		return true, errors.New("preparation state requires repair")
	}
	for j := range previous {
		j.State = "cleaning"
	}
	if err := p.save(); err != nil {
		for j, state := range previous {
			j.State = state
		}
		return true, errors.New("cannot persist preparation cleanup")
	}
	if err := p.configure(hash); err != nil {
		return true, errors.New("preparation cleanup pending; storage unavailable")
	}
	return true, nil
}
func PreparationSnapshot() PreparationStatus {
	if helperEngine() == nil || helperEngine().preparation == nil {
		return PreparationStatus{Jobs: []PreparationJob{}, ErrorCode: "NOT_STARTED"}
	}
	p := helperEngine().preparation
	p.mu.Lock()
	defer p.mu.Unlock()
	out := PreparationStatus{Jobs: make([]PreparationJob, 0, len(p.jobs)), QuotaBytes: int64(settings.CurrentFlow().PreparationQuotaMB) << 20, ErrorCode: p.failure}
	out.ReservedBytes, _ = p.reserved()
	out.Concurrency = settings.CurrentFlow().PreparationConcurrency
	if free, ok := preparationFree(p.root); ok {
		out.FreeBytes = &free
	}
	for _, j := range p.records() {
		out.Jobs = append(out.Jobs, j.PreparationJob)
		out.RemainingBytes += max(0, j.Length-j.VerifiedBytes)
	}
	return out
}

// Explicit actions return promptly. Downloads run on the engine lifecycle,
// independently of a preload request, player connection or metadata timeout.
// Reserve whole pieces up to 512 MiB, including the shared first piece.
func preparationPrefix(size, offset, piece int64) (int64, bool) {
	const capBytes = 512 << 20
	length := max(piece, capBytes/piece*piece) - offset%piece
	return min(size, length), size > length
}

func PrepareEpisode(hashText string, index int, action string) error {
	hash, err := ParseLookupHash(hashText)
	if err != nil || hash.IsZero() || index < 1 {
		return errors.New("invalid episode")
	}
	hashText = hash.HexString()
	if existing := GetTorrentInfo(hashText); existing != nil {
		hash = existing.Hash()
		hashText = hash.HexString()
	}
	if settings.ReadOnly {
		return errors.New("preparation requires writable state")
	}
	if helperEngine() == nil || helperEngine().preparation == nil {
		return errors.New("engine not started")
	}
	p := helperEngine().preparation
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.failure != "" {
		return errors.New("preparation state requires repair")
	}
	id := preparationID(hash, index)
	j := p.jobs[id]
	if action == "prefix" && j != nil {
		return errors.New("remove existing preparation first")
	}
	if (action == "start" || action == "prefix") && j == nil {
		if len(p.jobs) >= maxPreparationJobs {
			return errors.New("preparation job limit reached")
		}
		t := GetTorrentInfo(hashText)
		if t == nil {
			return errors.New("torrent not found")
		}
		t.mu.Lock()
		spec := *t.TorrentSpec
		spec.InfoBytes = append([]byte(nil), spec.InfoBytes...)
		t.mu.Unlock()
		metadata, err := lt.ParseTorrentBytes(spec.InfoBytes)
		if err != nil || !metadata.HasMetadata || (len(metadata.PieceHashes) != metadata.NumPieces*40 && len(metadata.V2Files) == 0) {
			return errors.New("import original torrent or wait for metadata")
		}
		spec.InfoHashV1 = metadata.InfoHashV1
		spec.InfoHashV2 = metadata.InfoHashV2
		handle := t.LTHandle()
		if handle == nil {
			fresh, e := NewTorrent(&spec, p.bt)
			if e != nil {
				return e
			}
			handle = fresh.LTHandle()
		}
		files, err := handle.Files()
		if err != nil {
			return errors.New("file metadata unavailable")
		}
		var selected *lt.File
		for i := range files {
			if files[i].Index+1 == index {
				selected = &files[i]
				break
			}
		}
		if selected == nil || selected.Size <= 0 {
			return errors.New("file not found")
		}
		j = &preparationRecord{PreparationJob: PreparationJob{ID: id, Hash: hash.HexString(), FileIndex: index, State: "downloading", Length: selected.Size}, Spec: spec, StorageRoot: p.root, Offset: selected.Offset, PieceLength: metadata.PieceLength, TotalSize: metadata.TotalSize}
		if action == "prefix" {
			j.Length, j.PrefixOnly = preparationPrefix(j.Length, j.Offset, j.PieceLength)
		}
		j.SchedulingReason = "QUEUED"
		j.First = int(j.Offset / j.PieceLength)
		j.Last = int((j.Offset + j.Length - 1) / j.PieceLength)
		p.jobs[id] = j
		reserved, e := p.reserved()
		if e != nil || reserved > int64(settings.CurrentFlow().PreparationQuotaMB)<<20 {
			delete(p.jobs, id)
			return errors.New("preparation disk quota exceeded")
		}
		if e = p.save(); e != nil {
			delete(p.jobs, id)
			return errors.New("cannot persist preparation job")
		}
		if e = p.configure(hash); e != nil {
			j.State = "error"
			j.ErrorCode = "DISK_WRITE"
			_ = p.save()
			return errors.New("cannot persist cached pieces")
		}
		return nil
	}
	if j == nil {
		return errors.New("preparation job not found")
	}
	// Cleanup may already have fenced readers and removed the native handle.
	// Reversing it would leave a resumed job attached to a closed cache.
	if j.State == "cleaning" {
		if action == "remove" {
			return nil
		}
		return errors.New("wait for preparation cleanup to finish")
	}
	previous, previousError, previousReason := j.State, j.ErrorCode, j.SchedulingReason
	switch action {
	case "start", "resume":
		reserved, _ := p.reserved()
		if reserved > int64(settings.CurrentFlow().PreparationQuotaMB)<<20 {
			return errors.New("preparation disk quota exceeded")
		}
		j.State = "downloading"
		j.SchedulingReason = "QUEUED"
		j.ErrorCode = ""
	case "pause":
		j.State = "paused"
	case "cancel":
		j.State = "cancelled" // retains verified progress until explicit cleanup
	case "remove":
		j.State = "cleaning"
	default:
		return errors.New("unknown preparation action")
	}
	if err := p.save(); err != nil {
		j.State = previous
		j.ErrorCode = previousError
		j.SchedulingReason = previousReason
		return errors.New("cannot persist preparation action")
	}
	if err := p.configure(hash); err != nil {
		return errors.New("preparation storage unavailable")
	}
	return nil
}

func (p *preparationManager) run(stop <-chan struct{}, done chan<- struct{}) {
	defer close(done)
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-stop:
			return
		case <-ticker.C:
			p.tick()
		}
	}
}

func (p *preparationManager) tick() {
	torrstor.Global().ReconcileResources()
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.failure != "" {
		return
	}
	changed := false
	// Scheduling changes priorities only; verified data and job intent survive
	// resource pressure, foreground playback and restarts.
	resources := torrstor.Resources()
	foreground := false
	for _, t := range p.bt.ListTorrents() {
		if t != nil {
			if c := torrstor.Global().CacheByHash(t.StorageHash()); c != nil && c.StreamingReaders() > 0 {
				foreground = true
				break
			}
		}
	}
	free, freeKnown := preparationFree(p.root)
	reserved, _ := p.reserved()
	admitted := 0
	reschedule := make(map[Hash]bool)
	for _, j := range p.records() {
		reason := ""
		if j.State == "downloading" {
			switch {
			case resources.BackgroundLimited:
				reason = "MEMORY_PRESSURE"
			case foreground:
				reason = "PLAYBACK_PRIORITY"
			case reserved > int64(settings.CurrentFlow().PreparationQuotaMB)<<20:
				reason = "QUOTA"
			case freeKnown && free < uint64(max(64<<20, 2*j.PieceLength)):
				reason = "DISK_SPACE"
			case admitted >= settings.CurrentFlow().PreparationConcurrency:
				reason = "QUEUED"
			default:
				admitted++
			}
		}
		if reason != j.SchedulingReason {
			j.SchedulingReason = reason
			reschedule[j.Spec.InfoHash] = true
		}
	}
	for hash := range reschedule {
		if err := p.configure(hash); err != nil {
			p.failure = "DISK_WRITE"
			return
		}
	}
	cleaning := make(map[Hash]bool)
	diskFailure := make(map[Hash]bool)
	for _, j := range p.jobs {
		if c := torrstor.Global().CacheByHash(j.Spec.StorageHash()); c != nil && c.PreparationError() {
			diskFailure[j.Spec.InfoHash] = true
		}
		if j.State == "cleaning" {
			cleaning[j.Spec.InfoHash] = true
		}
	}
	for _, j := range p.records() {
		if j.State == "cleaning" {
			if p.cleanup(j) {
				delete(p.jobs, j.ID)
				_ = p.configure(j.Spec.InfoHash)
				changed = true
			}
			continue
		}
		if cleaning[j.Spec.InfoHash] {
			continue
		}
		t := p.bt.GetTorrent(j.Spec.InfoHash)
		var err error
		if t == nil {
			t, err = NewTorrent(&j.Spec, p.bt)
		}
		if err != nil {
			j.ErrorCode = "ENGINE_WAIT"
			continue
		}
		t.preparationHold.Store(true)
		c := torrstor.Global().CacheByHash(j.Spec.StorageHash())
		if c == nil {
			continue
		}
		if diskFailure[j.Spec.InfoHash] {
			j.State = "error"
			j.ErrorCode = "DISK_WRITE"
			changed = true
			_ = p.configure(j.Spec.InfoHash)
		}
		verified, prefix := c.PreparationProgress(j.Offset, j.Length)
		j.VerifiedBytes, j.ContiguousBytes = verified, prefix
		wasReady := j.PlaybackReady || j.PrefixReady
		complete := verified == j.Length && j.State != "error"
		j.PlaybackReady = complete && !j.PrefixOnly
		j.PrefixReady = complete && j.PrefixOnly
		if complete && !wasReady {
			if err := c.FlushPreparation(j.First, j.Last); err != nil {
				j.State = "error"
				j.ErrorCode = "DISK_SYNC"
				j.PrefixReady = false
				j.PlaybackReady = false
			} else {
				if j.State == "downloading" {
					j.State = "ready"
				}
				j.ErrorCode = ""
			}
			changed = true
			_ = p.configure(j.Spec.InfoHash)
		}
		c.TickPreparation(t.LTHandle())
	}
	if changed {
		if err := p.save(); err != nil {
			p.failure = "STATE_WRITE"
		}
	}
}

// Query an existing ancestor; a new preparation directory has no files yet.
func preparationFree(root string) (uint64, bool) {
	if !filepath.IsAbs(root) || filepath.Clean(root) != root {
		return 0, false
	}
	for {
		folder, err := os.OpenRoot(root)
		if err == nil {
			defer folder.Close()
			return diagnostics.DiskFree(folder.Name())
		}
		if !os.IsNotExist(err) {
			return 0, false
		}
		parent := filepath.Dir(root)
		if parent == root {
			return 0, false
		}
		root = parent
	}
}

// Cleanup drops the native torrent only when no player owns its cache. The
// native Remove fence joins disk work before files can be removed. Other jobs
// for the same torrent keep their pieces; they are restored on the next tick.
func (p *preparationManager) cleanup(j *preparationRecord) bool {
	c := torrstor.Global().CacheByHash(j.Spec.StorageHash())
	if c != nil && !c.BeginPreparationCleanup() {
		j.ErrorCode = "PLAYBACK_ACTIVE"
		return false
	}
	if t := p.bt.GetTorrent(j.Spec.InfoHash); t != nil {
		t.preparationHold.Store(false)
		p.bt.RemoveTorrent(j.Spec.InfoHash)
		return false
	}
	if c != nil {
		return false
	} // wait for native disk callback Close
	for i := j.First; i <= j.Last; i++ {
		shared := false
		for _, other := range p.jobs {
			if other.ID != j.ID && other.Spec.InfoHash == j.Spec.InfoHash && i >= other.First && i <= other.Last {
				shared = true
				break
			}
		}
		if shared {
			continue
		}
		if err := cachefs.Remove(p.root, filepath.Join(j.Spec.StorageHash().HexString(), strconv.Itoa(i))); err != nil && !os.IsNotExist(err) {
			j.ErrorCode = "DISK_REMOVE"
			return false
		}
	}
	return true
}
