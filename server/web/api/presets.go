package api

import (
	"github.com/gin-gonic/gin"
	sets "server/settings"
)

func presetList(c *gin.Context) {
	result := map[string]gin.H{}
	for _, id := range sets.FlowPresetNames {
		f := sets.DefaultFlowSettings()
		sets.ApplyFlowPreset(f, id)
		result[id] = gin.H{
			"Flow.AdaptivePeerRequests":  f.AdaptivePeerRequests,
			"Flow.AdaptiveUrgentHorizon": f.AdaptiveUrgentHorizon,
			"Flow.BootstrapHeadMB":       f.BootstrapHeadMB,
			"Flow.CapacityAwareRequests": f.CapacityAwareRequests,
			"Flow.ContainerBurstHints":   f.ContainerBurstHints,
			"Flow.Enabled":               f.Enabled,
			"Flow.FrontierRecovery":      f.FrontierRecovery,
			"Flow.MaxBufferSeconds":      f.MaxBufferSeconds,
			"Flow.RateAwareDeadlines":    f.RateAwareDeadlines,
			"Flow.ScarcePieceHints":      f.ScarcePieceHints,
			"Flow.StartupBufferMaxMB":    f.StartupBufferMaxMB,
			"Flow.StartupBufferMinMB":    f.StartupBufferMinMB,
			"Flow.StartupBufferSeconds":  f.StartupBufferSeconds,
			"Flow.SwarmProfile":          f.SwarmProfile,
			"Flow.TargetBufferSeconds":   f.TargetBufferSeconds,
		}
	}
	c.JSON(200, result)
}
