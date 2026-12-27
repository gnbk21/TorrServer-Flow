import "../../i18n/diagnostics";
import { RangeHistory } from "./RangeHistory";
import { redactDiagnostic } from "../../lib/redact";
import { useTranslation } from "react-i18next";
import { Modal } from "../common/Modal";
import type { FlowStatusResponse } from "../../types/flow";
import { useFlowDiagnostics, useSettings } from "../../hooks/queries";
import { playbackWaitExport } from "../../lib/playbackOverview";
import { useObservationTime } from "../../hooks/observationTime";
import { RequestError } from "../common/RequestState";
import { IncidentTimeline } from "./IncidentTimeline";
import { PlayerEvidence } from "./PlayerEvidence";
import { NextEpisodeWarmup } from "./NextEpisodeWarmup";
import { StartupEvidence } from "./StartupEvidence";
import { StreamEvidence } from "./StreamEvidence";
import { PlaybackOverview } from "./PlaybackOverview";
import { PieceCoverage } from "./PieceCoverage";
import { Button } from "../common/Button";
export interface FlowDiagnosticsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  status?: FlowStatusResponse;
  torrentTitle?: string;
}
export function FlowDiagnosticsDrawer({
  isOpen,
  onClose,
  status: summary,
  torrentTitle,
}: FlowDiagnosticsDrawerProps) {
  const { t } = useTranslation();
  const diagnostics = useFlowDiagnostics(summary?.hash, isOpen);
  const waitDiagnostics =
    useSettings(isOpen).data?.Flow?.PlaybackWaitDiagnostics;
  const status = diagnostics.data ?? summary;
  const sampledAt = status?.sampled_at ? Date.parse(status.sampled_at) : NaN;
  const now = useObservationTime(
    isOpen,
    sampledAt + 10_000,
    (status?.sparse?.sampled_at_ms ?? NaN) + 5000,
    status,
  );
  const sampleAge = now - sampledAt;
  const fresh =
    Number.isFinite(sampleAge) && sampleAge >= 0 && sampleAge < 10_000;
  const waitSummary =
    waitDiagnostics && status ? playbackWaitExport(status, now) : undefined;
  const downloadWaitSummary = () => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(waitSummary, null, 2)], {
        type: "application/json",
      }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "flow-playback-wait.json";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t("flow.diagnostics")}
      subtitle={torrentTitle}
      maxWidth="4xl"
    >
      {diagnostics.error && (
        <RequestError
          error={diagnostics.error}
          stale={!!status}
          retry={() => diagnostics.refetch()}
        />
      )}
      {!status ? (
        <p>{t("flow.noMetrics")}</p>
      ) : (
        <div className="space-y-5">
          {waitSummary && (
            <div className="panel actions">
              <p role="status">
                {t(`flow.sessionWait.${waitSummary.wait_reason}`)}
              </p>
              <Button onClick={downloadWaitSummary}>
                {t("flow.sessionWait.export")}
              </Button>
            </div>
          )}
          <PlaybackOverview status={status} now={now} />
          {status.coverage && (
            <PieceCoverage coverage={status.coverage} now={now} />
          )}
          <IncidentTimeline status={status} />
          {status.startup && <StartupEvidence startup={status.startup} />}
          <StreamEvidence
            evidence={status.sparse?.stream}
            fresh={
              fresh &&
              !!status.sparse?.sampled_at_ms &&
              now - status.sparse.sampled_at_ms >= 0 &&
              now - status.sparse.sampled_at_ms < 5000
            }
          />
          <PlayerEvidence status={status} />
          {status.next_episode_warmup && (
            <NextEpisodeWarmup
              key={`${status.hash}:${status.next_episode_warmup.current_file_index}`}
              status={status}
            />
          )}
          <details className="space-y-4">
            <summary>{t("flow.upgrade.details")}</summary>
            {status.storage_io && (
              <section className="panel">
                <h3 className="font-semibold">{t("flow.ioTitle")}</h3>
                <p className="text-sm text-slate-400">{t("flow.ioHint")}</p>
                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-3">
                  {Object.entries(status.storage_io).map(([key, value]) => (
                    <div key={key}>
                      <dt>{t(`flow.io.${key}`)}</dt>
                      <dd className="font-mono">{value.toLocaleString()}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
            {status.sparse && (
              <section className="panel">
                <h3 className="font-semibold">{t("flow.sparseTitle")}</h3>
                {!status.sparse.known ||
                !status.sparse.sampled_at_ms ||
                now - status.sparse.sampled_at_ms < 0 ||
                now - status.sparse.sampled_at_ms >= 5000 ? (
                  <p>{t("flow.sparseUnknown")}</p>
                ) : (
                  <div className="space-y-2 mt-2 text-sm">
                    <p>
                      {t("flow.sparsePeers", {
                        useful: status.sparse.useful_peers,
                        total: status.sparse.sampled_peers,
                        downloading: status.sparse.useful_downloading_peers,
                      })}
                    </p>
                    <p>
                      {t("flow.sparseChoke", {
                        choked: status.sparse.choked_peers,
                        snubbed: status.sparse.snubbed_peers,
                        pending: status.sparse.pending_connections,
                      })}
                    </p>
                    <p>
                      {t("flow.sparseSources", {
                        tracker: status.sparse.tracker_peers,
                        dht: status.sparse.dht_peers,
                        pex: status.sparse.pex_peers,
                        incoming: status.sparse.incoming_peers,
                      })}
                    </p>
                    <p>
                      {t("flow.sparseQueue", {
                        blocks: status.sparse.queued_blocks,
                        bytes: status.sparse.outstanding_bytes,
                        ms: status.sparse.max_queue_ms,
                      })}
                    </p>
                    <p>
                      {t("flow.sparseFailures", {
                        failed: status.sparse.failed_bytes,
                        redundant: status.sparse.redundant_bytes,
                      })}
                    </p>
                    <p>
                      {t("flow.sparseRequests", {
                        timeouts: status.sparse.request_timeouts ?? 0,
                        dropped: status.sparse.requests_dropped ?? 0,
                      })}
                    </p>
                    {status.sparse.private && <p>{t("flow.privatePolicy")}</p>}
                    {!!status.sparse.urgent?.length && (
                      <div className="space-y-2">
                        <h4 className="font-semibold">
                          {t("flow.urgentTitle")}
                        </h4>
                        {status.sparse.urgent
                          .filter((piece) => !piece.verified)
                          .slice(0, 8)
                          .map((piece) => (
                            <p key={piece.piece}>
                              {t("flow.urgentProgress", piece)}
                              {piece.oldest_request_age_ms !== undefined &&
                                piece.oldest_request_age_ms >= 0 && (
                                  <>
                                    {" "}
                                    ·{" "}
                                    {t("flow.urgentAge", {
                                      ms: piece.oldest_request_age_ms,
                                    })}
                                  </>
                                )}
                            </p>
                          ))}
                        <p className="text-slate-400">{t("flow.urgentHint")}</p>
                      </div>
                    )}
                    {status.sparse.urgent_truncated && (
                      <p>{t("flow.sparseTruncated")}</p>
                    )}
                    {status.sparse.request_age_truncated && (
                      <p>{t("flow.sparseTruncated")}</p>
                    )}
                    {status.sparse.truncated && (
                      <p>{t("flow.sparseTruncated")}</p>
                    )}
                    <p className="text-slate-400">{t("flow.sparseHint")}</p>
                  </div>
                )}
              </section>
            )}
            {status.startup?.wait_reason && (
              <section className="panel" aria-live="polite">
                <h3 className="font-semibold">{t("flow.startupWait")}</h3>
                <p>
                  {t(`flow.startupStages.${status.startup.wait_reason}`, {
                    defaultValue: "—",
                  })}
                </p>
                <p className="text-sm text-slate-400 mt-2">
                  {t("flow.startupTimingHint")}
                </p>
              </section>
            )}
            {Object.entries({
              startup: status.startup,
              network: status.network,
            }).map(([group, data]) => (
              <section key={group}>
                <h3 className="font-semibold mb-3">{t(`flow.${group}`)}</h3>
                {group === "network" && (
                  <p className="text-sm text-slate-400 mb-3">
                    {t("flow.connectivityHint")}
                  </p>
                )}
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {Object.entries(data || {})
                    .filter(([key]) => key !== "progress")
                    .map(([key, value]) => (
                      <div key={key}>
                        <dt className="text-sm text-slate-400">
                          {t(`flow.metrics.${key}`, {
                            defaultValue: key.replaceAll("_", " "),
                          })}
                        </dt>
                        <dd className="font-mono break-all">
                          {key.endsWith("_ms") && typeof value === "number"
                            ? value < 0
                              ? "—"
                              : `${value} ms`
                            : key === "wait_reason" && typeof value === "string"
                              ? t(`flow.startupStages.${value}`, {
                                  defaultValue: "—",
                                })
                              : typeof value === "object" && value !== null
                                ? redactDiagnostic(JSON.stringify(value))
                                : redactDiagnostic(value)}
                        </dd>
                      </div>
                    ))}
                </dl>
              </section>
            ))}
            {status.sessions?.map((s) => (
              <section
                className="panel"
                key={[status.hash, s.file_index, s.group].join("/")}
              >
                <h3>
                  {t("flow.session")} · {s.group} ·{" "}
                  {t("flow.fileIndex", { index: s.file_index })}
                </h3>
                <p className="mt-2 text-sm text-slate-400">
                  {t("flow.reserveHint")}
                </p>
                {s.wait_explanation && !fresh && (
                  <p className="mt-3 text-sm">{t("flow.sparseUnknown")}</p>
                )}
                {s.wait_explanation && fresh && (
                  <div className="mt-3 space-y-2 text-sm">
                    <p>
                      {t(`flow.sparseReasons.${s.wait_explanation.reason}`, {
                        defaultValue: t("flow.sparseUnknown"),
                      })}
                    </p>
                    <p>
                      {t("flow.waitConfidence", {
                        confidence: t(
                          `flow.confidence.${s.wait_explanation.confidence}`,
                        ),
                      })}
                    </p>
                    <ul className="list-disc pl-5 space-y-1">
                      {s.wait_explanation.actions.map((action) => (
                        <li key={action}>{t(`flow.waitActions.${action}`)}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
                  {Object.entries(s)
                    .filter(
                      ([k]) =>
                        k !== "active_ranges" &&
                        k !== "position_known" &&
                        !(
                          s.position_known === false &&
                          (k === "playback_offset_bytes" ||
                            k === "playback_offset_seconds" ||
                            k === "demand_offset_bytes")
                        ) &&
                        k !== "traces" &&
                        k !== "wait_explanation" &&
                        k !== "file_index" &&
                        k !== "required_piece_suppliers",
                    )
                    .map(([key, value]) => (
                      <div key={key}>
                        <dt className="text-sm text-slate-400">
                          {t(`flow.metrics.${key}`, {
                            defaultValue: key.replaceAll("_", " "),
                          })}
                        </dt>
                        <dd className="font-mono break-all">
                          {key === "wait_reason"
                            ? t(`flow.sparseReasons.${value}`, {
                                defaultValue: t("flow.sparseUnknown"),
                              })
                            : key === "buffer_ahead_seconds" &&
                                s.playback_consumption_rate <= 0
                              ? "—"
                              : redactDiagnostic(value)}
                        </dd>
                      </div>
                    ))}
                </dl>
                {s.required_piece_suppliers !== undefined && (
                  <p className="mt-3 text-sm">
                    {t("flow.sparseSuppliers", {
                      count: s.required_piece_suppliers,
                    })}
                  </p>
                )}
                <RangeHistory
                  at={sampledAt}
                  session={s}
                  enabled={isOpen && fresh && !!s.active_readers}
                />
                {!!s.active_ranges?.length && (
                  <details>
                    <summary>
                      {t("runway.ranges")} · {s.active_ranges.length}
                    </summary>
                    {s.active_ranges.map((r) => (
                      <div
                        className="panel my-2 break-words text-sm"
                        key={r.id}
                      >
                        <p>
                          #{r.id} · {r.class} · {r.offset.toLocaleString()} B
                          {r.verified_ahead !== undefined && (
                            <span>
                              {" "}
                              · ✓ ≥ {(r.verified_ahead / 1048576).toFixed(
                                1,
                              )}{" "}
                              MiB
                            </span>
                          )}
                        </p>
                        {r.delivered > 0 && (
                          <p>
                            {new Date(r.last_write).toLocaleTimeString()} ·{" "}
                            {t("runway.write")} {r.write_ms} / {r.peak_write_ms}{" "}
                            ms
                          </p>
                        )}
                      </div>
                    ))}
                  </details>
                )}
                {s.traces && (
                  <details>
                    <summary>{t("flow.traces")}</summary>
                    <pre className="overflow-auto text-xs">
                      {JSON.stringify(s.traces, null, 2)}
                    </pre>
                  </details>
                )}
              </section>
            ))}
            <section>
              <h3>{t("flow.trackers")}</h3>
              {status.trackers?.some((tr) => tr.status === "ERROR") && (
                <p className="text-sm">{t("runway.discovery")}</p>
              )}
              {Array.from(
                new Set(status.trackers?.map((tr) => tr.protocol)),
              ).map((protocol) => (
                <span key={protocol} className="mr-3 text-sm">
                  {protocol} ·{" "}
                  {status.trackers
                    ?.filter(
                      (tr) => tr.protocol === protocol && tr.status === "OK",
                    )
                    .reduce((count, tr) => count + tr.peers, 0)}{" "}
                  {t("flow.peers")}
                </span>
              ))}
              {status.trackers?.map((tr) => (
                <div key={tr.id} className="panel my-2 break-all">
                  {tr.protocol} · {tr.host} · {tr.status} · {tr.peers}{" "}
                  {t("flow.peers")}
                  {tr.last_success && (
                    <p>
                      {t("runway.lastSuccess")} ·{" "}
                      {new Date(tr.last_success).toLocaleString()}
                    </p>
                  )}
                  {!!tr.consecutive_failures && (
                    <p>
                      {t("runway.failures")} · {tr.consecutive_failures}
                    </p>
                  )}
                  {tr.error && <p>{redactDiagnostic(tr.error)}</p>}
                  {tr.error_category && (
                    <p>
                      {tr.error_category} / {tr.error_code ?? "—"} ·{" "}
                      {t("flow.upgrade.operation", {
                        value: tr.operation ?? "—",
                      })}{" "}
                      ·{" "}
                      {t("flow.upgrade.failureCount", {
                        count: tr.failure_count ?? 0,
                      })}
                    </p>
                  )}
                </div>
              ))}
            </section>
          </details>
        </div>
      )}
    </Modal>
  );
}
