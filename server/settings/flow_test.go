package settings

import (
	"encoding/json"
	"testing"
)

func TestStreamingExperimentsDefaultOffAndRoundTrip(t *testing.T) {
	for _, data := range []string{`{}`, `{"Enabled":true}`} {
		var f FlowSettings
		if err := json.Unmarshal([]byte(data), &f); err != nil {
			t.Fatal(err)
		}
		f.Normalize()
		if f.CapacityAwareRequests || f.AdaptiveUrgentHorizon || f.ContainerBurstHints || f.FrontierRecovery || f.AdaptivePeerRequests {
			t.Fatal("migration enabled an experiment")
		}
	}
	original := DefaultFlowSettings()
	original.CapacityAwareRequests, original.AdaptiveUrgentHorizon, original.ContainerBurstHints = true, true, true
	original.FrontierRecovery, original.AdaptivePeerRequests = true, true
	data, err := json.Marshal(original)
	if err != nil {
		t.Fatal(err)
	}
	var restored FlowSettings
	if err := json.Unmarshal(data, &restored); err != nil {
		t.Fatal(err)
	}
	restored.Normalize()
	if !restored.CapacityAwareRequests || !restored.AdaptiveUrgentHorizon || !restored.ContainerBurstHints || !restored.FrontierRecovery || !restored.AdaptivePeerRequests {
		t.Fatal("explicit experiments lost")
	}
}

func TestTransportBufferMigrationAndBounds(t *testing.T) {
	for _, value := range []int{0, 64, 256, 1024, -1, 1, 65536} {
		f := DefaultFlowSettings()
		f.StreamTransportBufferKiB = value
		f.Normalize()
		if value == 0 || value == 64 || value == 256 || value == 1024 {
			if f.StreamTransportBufferKiB != value {
				t.Fatal("explicit transport option lost")
			}
		} else if f.StreamTransportBufferKiB != 1024 {
			t.Fatal("invalid transport buffer not bounded")
		}
	}
	var migrated FlowSettings
	if err := json.Unmarshal([]byte(`{}`), &migrated); err != nil {
		t.Fatal(err)
	}
	if migrated.StreamTransportBufferKiB != 1024 {
		t.Fatal("existing transport default changed")
	}
}

func TestFlowSettingsMigrateNewFieldsWithoutOverwritingFlags(t *testing.T) {
	var f FlowSettings
	if err := json.Unmarshal([]byte(`{"Enabled":true,"AdaptiveStartup":true,"RangeTraceEnabled":false,"TargetBufferSeconds":60}`), &f); err != nil {
		t.Fatal(err)
	}
	if !f.AdaptiveReadAhead || f.TargetBufferSeconds != 60 || f.MaxBufferSeconds != 180 ||
		f.NetworkRetryMinSec != 2 || f.NetworkRetryMaxSec != 60 || f.SwarmProfile != "legacy" {
		t.Fatalf("new fields not migrated: %+v", f)
	}
	if f.RangeTraceEnabled {
		t.Fatal("explicit false changed")
	}
	var disabled FlowSettings
	if err := json.Unmarshal([]byte(`{"AdaptiveReadAhead":false}`), &disabled); err != nil {
		t.Fatal(err)
	}
	if disabled.AdaptiveReadAhead {
		t.Fatal("explicit disable changed")
	}
}

func TestFlowSwarmSettingsNormalize(t *testing.T) {
	f := DefaultFlowSettings()
	f.SwarmProfile = " Balanced "
	f.SwarmCustom.ConnectionSpeed = 900
	f.SwarmCustom.PeerConnectTimeout = 20
	f.Normalize()
	if f.SwarmProfile != "balanced" || f.SwarmCustom.ConnectionSpeed != 0 || f.SwarmCustom.PeerConnectTimeout != 20 {
		t.Fatalf("normalized swarm settings: %+v", f)
	}
}

func TestAdaptiveProfileRoundTripPreservesOtherControls(t *testing.T) {
	var f FlowSettings
	if err := json.Unmarshal([]byte(`{"SwarmProfile":"adaptive","RateAwareDeadlines":false,"TargetBufferSeconds":60}`), &f); err != nil {
		t.Fatal(err)
	}
	f.Normalize()
	data, err := json.Marshal(f)
	if err != nil {
		t.Fatal(err)
	}
	var restored FlowSettings
	if err := json.Unmarshal(data, &restored); err != nil {
		t.Fatal(err)
	}
	if restored.SwarmProfile != "adaptive" || restored.RateAwareDeadlines || restored.TargetBufferSeconds != 60 {
		t.Fatal("profile or independent controls lost")
	}
}

func TestFlowHistoryAndDHTMigration(t *testing.T) {
	var migrated FlowSettings
	if err := json.Unmarshal([]byte(`{"Enabled":true}`), &migrated); err != nil {
		t.Fatal(err)
	}
	if migrated.DiagnosticHistory || !migrated.DHTStatePersistence {
		t.Fatal("incorrect new-field defaults")
	}
	if migrated.NextEpisodeWarmup {
		t.Fatal("warmup must migrate disabled")
	}
	var explicit FlowSettings
	if err := json.Unmarshal([]byte(`{"DiagnosticHistory":true,"DHTStatePersistence":false}`), &explicit); err != nil {
		t.Fatal(err)
	}
	explicit.Normalize()
	if !explicit.DiagnosticHistory || explicit.DHTStatePersistence {
		t.Fatal("explicit choices changed")
	}
}

func TestRateDeadlineExperimentMigration(t *testing.T) {
	for _, input := range []string{`{}`, `{"RateAwareDeadlines":false}`} {
		var f FlowSettings
		if err := json.Unmarshal([]byte(input), &f); err != nil {
			t.Fatal(err)
		}
		f.Normalize()
		if f.RateAwareDeadlines {
			t.Fatal("migration enabled an unproven deadline experiment")
		}
	}
	var enabled FlowSettings
	if err := json.Unmarshal([]byte(`{"RateAwareDeadlines":true}`), &enabled); err != nil {
		t.Fatal(err)
	}
	enabled.Normalize()
	if !enabled.RateAwareDeadlines {
		t.Fatal("explicit experiment choice lost")
	}
}

func TestMetadataRecoveryDefaultsAndHotApplication(t *testing.T) {
	f := DefaultFlowSettings()
	if !f.MetadataFallback || f.PublicMetadataCache {
		t.Fatal("automatic supplied-source recovery or public opt-in default changed")
	}
	old := &BTSets{Flow: f}
	next := CloneSettings(old)
	next.Flow.MetadataFallback = false
	next.Flow.PublicMetadataCache = true
	if NeedsEngineRestart(old, next) {
		t.Fatal("metadata source preference unnecessarily restarts the torrent engine")
	}
	data := portableFlowJSON([]byte(`{"MetadataFallback":true,"PublicMetadataCache":true}`))
	var portable map[string]json.RawMessage
	if json.Unmarshal(data, &portable) != nil || portable["PublicMetadataCache"] != nil {
		t.Fatal("portable backup silently enables hash disclosure on another host")
	}
}

func TestApplyFlowPreset(t *testing.T) {
	f := DefaultFlowSettings()
	if ApplyFlowPreset(f, "unknown") {
		t.Fatal("unknown preset should return false")
	}
	if !ApplyFlowPreset(f, "adaptive") {
		t.Fatal("adaptive preset should apply")
	}
	f.Normalize()
	if f.SwarmProfile != "adaptive" || !f.CapacityAwareRequests || !f.FrontierRecovery || !f.AdaptivePeerRequests || !f.ContainerBurstHints {
		t.Fatalf("adaptive preset flags unexpected: %+v", f)
	}
	if !ApplyFlowPreset(f, "high-bitrate-4k") {
		t.Fatal("high-bitrate-4k preset should apply")
	}
	f.Normalize()
	if f.SwarmProfile != "adaptive" || !f.AdaptiveUrgentHorizon || !f.RateAwareDeadlines || f.BootstrapHeadMB != 32 || f.StartupBufferMaxMB != 256 || f.MaxBufferSeconds != 240 {
		t.Fatalf("high-bitrate-4k preset unexpected: %+v", f)
	}
	if !ApplyFlowPreset(f, "conservative") {
		t.Fatal("conservative preset should apply")
	}
	f.Normalize()
	if f.SwarmProfile != "conservative" || f.CapacityAwareRequests || f.FrontierRecovery || f.AdaptivePeerRequests || f.AdaptiveUrgentHorizon || f.RateAwareDeadlines || f.ContainerBurstHints {
		t.Fatalf("conservative preset did not reset experiments: %+v", f)
	}
}
