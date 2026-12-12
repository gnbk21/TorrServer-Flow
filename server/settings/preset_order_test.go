package settings

import (
	"reflect"
	"testing"
)

func TestPresetOrderIndependent(t *testing.T) {
	for _, a := range FlowPresetNames {
		for _, b := range FlowPresetNames {
			first, second := DefaultFlowSettings(), DefaultFlowSettings()
			ApplyFlowPreset(first, a)
			ApplyFlowPreset(first, b)
			ApplyFlowPreset(second, b)
			if !reflect.DeepEqual(*first, *second) {
				t.Errorf("%s then %s differs from %s", a, b, b)
			}
		}
	}
}
