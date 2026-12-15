import { useTranslation } from "react-i18next";
import type { RuntimeStatus } from "../../types/runtime";
import { humanizeBytes } from "../../lib/format";

export function ResourceStatus({ status }: { status?: RuntimeStatus }) {
  const { t } = useTranslation();
  if (!status) return null;
  const resources = status.resources;
  const sampleTime = Date.parse(resources?.sampled_at ?? "");
  const hasResourceSample = Number.isFinite(sampleTime) && sampleTime > 0;
  const resourceBytes = (value: number) =>
    hasResourceSample ? humanizeBytes(value) : t("status.unknown");
  const exposure = status.exposure;
  const output = status.console;
  return (
    <div className="space-y-3">
      {output?.delayed && <p role="status">{t("runtime.consoleDelayed")}</p>}
      {output &&
        (output.delayed || output.dropped > 0 || output.errors > 0) && (
          <p className="text-sm text-slate-300">
            {t("runtime.consoleStats", { ...output })}
          </p>
        )}
      {resources && (
        <>
          <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
            {[
              ["ramBudget", resourceBytes(resources.budget_bytes)],
              ["warmBudget", resourceBytes(resources.warm_budget_bytes)],
              ["ramCache", resourceBytes(resources.ram_resident_bytes)],
              ["diskCache", resourceBytes(resources.disk_cache_bytes)],
              [
                "systemFree",
                status.memory?.system_available
                  ? humanizeBytes(status.memory.system_available_bytes)
                  : "—",
              ],
            ].map(([key, value]) => (
              <div key={key}>
                <dt className="text-slate-400">{t(`runtime.${key}`)}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-slate-400">{t("runtime.budgetHint")}</p>
          {hasResourceSample && resources.background_limited && (
            <p role="status">{t("runtime.backgroundLimited")}</p>
          )}
          {hasResourceSample && resources.protected_overcommit && (
            <p role="status">{t("runtime.overcommit")}</p>
          )}
        </>
      )}
      {status.bt?.upload_cap_busy && (
        <p role="status">{t("runtime.uploadBusy")}</p>
      )}
      {exposure && (
        <details className="text-sm space-y-2">
          <summary>{t("runtime.exposure")}</summary>
          <p>
            {t("runtime.accessSummary", {
              auth: t(
                exposure.http_auth
                  ? "runtime.protected"
                  : "runtime.unprotected",
              ),
              playback: t(
                exposure.legacy_playback
                  ? "runtime.compatible"
                  : "runtime.capabilities",
              ),
            })}
          </p>
          <p>{t("runtime.localExposure")}</p>
          {exposure.torrent_interface.name && (
            <>
              <p>
                {exposure.torrent_interface.name} ·{" "}
                {exposure.torrent_interface.state}
              </p>
              <p>{t("runtime.bindingLimit")}</p>
            </>
          )}
          {exposure.windows_guard?.supported && (
            <p>
              {t(
                exposure.windows_guard.available
                  ? "runtime.guardAvailable"
                  : "runtime.guardUnavailable",
              )}
            </p>
          )}
        </details>
      )}
    </div>
  );
}
