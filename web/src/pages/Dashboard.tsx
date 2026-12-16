import { Install } from "../components/common/Install";
import { Tv, History, SlidersHorizontal } from "lucide-react";
import { networkStatus } from "../lib/network";
import { useLibraryPage } from "../hooks/queries";
import { Link as ShelfLink } from "react-router-dom";
import { redactDiagnostic } from "../lib/redact";
import { useState, lazy, Suspense, useEffect } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { immediateNavigation } from "../lib/navigation";
import { useTranslation } from "react-i18next";
import {
  useActive,
  useRuntime,
  useNetwork,
  useSettings,
} from "../hooks/queries";
import { ResourceStatus } from "../components/flow/ResourceStatus";
import { Loading, RequestError } from "../components/common/RequestState";
import { humanizeBytes, humanizeSpeed } from "../lib/format";
import { Link } from "react-router-dom";
import { Button } from "../components/common/Button";
import type { Torrent } from "../types/torrent";
const Handoffs = lazy(() => import("../components/flow/Handoffs"));
const SessionCard = lazy(() => import("../components/flow/SessionCard"));
import { RecentPlayback } from "../components/torrent/RecentPlayback";
const FlowHealthPanel = lazy(() =>
  import("../components/flow/FlowHealthPanel").then((module) => ({
    default: module.FlowHealthPanel,
  })),
);
const RecentSessions = lazy(() =>
  import("../components/flow/RecentSessions").then((module) => ({
    default: module.RecentSessions,
  })),
);
const GstRuntime = lazy(() => import("../components/flow/GstRuntimeStatus"));
const Files = lazy(() =>
  import("../components/torrent/TorrentFilesDialog").then((module) => ({
    default: module.TorrentFilesDialog,
  })),
);
const widgets = {
  recent: "studio.continue",
  added: "studio.added",
  server: "dashboard.server",
  network: "dashboard.network",
  integrations: "settings.integrationStatus",
} as const;
const layoutKey = "flow.overview.hidden.v1";
function hiddenWidgets(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(layoutKey) || "[]");
    return Array.isArray(value)
      ? Object.keys(widgets).filter((key) => value.includes(key))
      : [];
  } catch {
    return [];
  }
}
export default function Dashboard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const activity = useActive();
  const runtime = useRuntime();
  const [hidden, setHidden] = useState(hiddenWidgets);
  const show = (key: keyof typeof widgets) => !hidden.includes(key);
  function toggle(key: string) {
    const updated = hidden.includes(key)
      ? hidden.filter((item) => item !== key)
      : [...hidden, key];
    setHidden(updated);
    try {
      localStorage.setItem(layoutKey, JSON.stringify(updated));
    } catch {
      /* Private mode retains the current layout in memory. */
    }
  }
  const network = useNetwork(show("network"));
  const settings = useSettings();
  const [linksOpen, setLinksOpen] = useState(false);
  const [gstOpen, setGstOpen] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [params] = useSearchParams();
  useEffect(() => {
    if (params.get("diagnostics") === "1") setDiagnosticsOpen(true);
  }, [params]);
  const items = activity.data?.items || [];
  const active = items.flatMap(({ torrent, status }) =>
    (status.sessions || [])
      .filter(
        (session) =>
          session.active_readers > 0 || session.state === "WARM_IDLE",
      )
      .map((session) => ({
        status,
        session,
        torrent,
        sampledAt: activity.dataUpdatedAt,
        title: [
          torrent.title || status.hash,
          torrent.file_stats?.find((file) => file.id === session.file_index)
            ?.path,
        ]
          .filter(Boolean)
          .join(" · "),
      })),
  );
  const unmeasured = items
    .filter(
      ({ torrent, status }) =>
        (torrent.active_readers ?? 0) > 0 &&
        !status.sessions?.some((session) => session.active_readers > 0),
    )
    .map((item) => item.torrent);
  const [unmeasuredFiles, setUnmeasuredFiles] = useState<Torrent>();
  // Keep the small recent shelf on a slower refresh than live sessions.
  // On legacy servers a shelf refresh downloads the entire torrent catalog.
  const latest = useLibraryPage(
    {
      q: "",
      sort: "recent",
      category: "",
      page: 1,
      limit: 6,
    },
    30000,
    show("added"),
  );
  const bt = runtime.data?.bt;
  return (
    <div
      className="space-y-5 overview"
      aria-busy={activity.isPending || runtime.isPending}
    >
      <div className="overview-header">
        <h1 className="text-2xl font-semibold">{t("studio.overview")}</h1>
        <details className="overview-widgets">
          <summary>
            <SlidersHorizontal size={16} aria-hidden />
            {t("studio.customize")}
          </summary>
          <div className="widget-list">
            {Object.entries(widgets).map(([key, label]) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={!hidden.includes(key)}
                  onChange={() => toggle(key)}
                />
                {t(label)}
              </label>
            ))}
          </div>
        </details>
      </div>
      <div className="actions">
        <ShelfLink className="flow-button flow-button-tonal px-4 py-3" to="/tv">
          <Tv size={17} aria-hidden /> Android TV
        </ShelfLink>
        <Install />
        <Button
          aria-expanded={linksOpen}
          icon={<History size={17} aria-hidden />}
          onClick={() => setLinksOpen(!linksOpen)}
        >
          {t("studio.handoffs")}
        </Button>
      </div>
      {linksOpen && (
        <section className="panel">
          <Suspense fallback={<Loading />}>
            <Handoffs />
          </Suspense>
        </section>
      )}
      {(activity.isPending || runtime.isPending) && (
        <span role="status" className="sr-only">
          {t("Loading")}
        </span>
      )}
      {activity.error && (
        <RequestError
          error={activity.error}
          stale={!!activity.data}
          retry={() => activity.refetch()}
        />
      )}{" "}
      {runtime.error && (
        <RequestError
          error={runtime.error}
          stale={!!runtime.data}
          retry={() => runtime.refetch()}
        />
      )}
      {active.length || unmeasured.length ? (
        <Suspense
          fallback={
            <section className="panel min-h-96">
              <Loading />
            </section>
          }
        >
          {active.map((row) => (
            <SessionCard
              key={`${row.status.hash}:${row.session.group}:${row.session.file_index}`}
              {...row}
            />
          ))}
          {unmeasured.map((row) => (
            <section className="space-y-3" key={row.hash}>
              <FlowHealthPanel title={row.title} />
              <p>{t("flow.noMetrics")}</p>
              <Button onClick={() => setUnmeasuredFiles(row)}>
                {t("torrent.files")}
              </Button>
            </section>
          ))}
        </Suspense>
      ) : activity.isPending ? (
        <section
          className="panel overview-start min-h-52 flex items-center"
          role="status"
        >
          {t("Loading")}
        </section>
      ) : (
        <section className="panel overview-start min-h-52 space-y-3">
          <Link
            className="wave-art"
            onPointerMove={(event) => {
              if (
                event.pointerType !== "mouse" ||
                document.documentElement.dataset.motion === "reduce" ||
                matchMedia("(prefers-reduced-motion: reduce)").matches
              )
                return;
              const el = event.currentTarget;
              const box = el.getBoundingClientRect();
              el.style.setProperty(
                "--drift",
                `${(event.clientX - box.left - box.width / 2) * 0.05}px ${(event.clientY - box.top - box.height / 2) * 0.08}px`,
              );
            }}
            onPointerLeave={(event) =>
              event.currentTarget.style.removeProperty("--drift")
            }
            aria-label={t("torrent.files")}
            to={
              show("added") && latest.data?.items[0]
                ? "/torrents?prepare=" + latest.data.items[0].hash
                : "/torrents"
            }
          >
            <svg aria-hidden="true" viewBox="0 0 420 210" fill="none">
              <g className="wave-halo">
                <circle
                  cx="262"
                  cy="101"
                  r="126"
                  fill="currentColor"
                  opacity=".09"
                />
                <circle
                  cx="262"
                  cy="101"
                  r="97"
                  fill="currentColor"
                  opacity=".14"
                />
              </g>
              <g className="wave-lines">
                {Array.from({ length: 13 }, (_, n) => (
                  <path
                    key={n}
                    d={
                      "M0 " +
                      (99 + n * 8) +
                      " C105 " +
                      (98 + n * 12) +
                      " 105 " +
                      (6 + n * 5) +
                      " 229 " +
                      (64 + n * 9) +
                      " S370 " +
                      (163 + n * 3) +
                      " 438 " +
                      (8 + n * 8)
                    }
                    stroke="currentColor"
                    strokeWidth="2"
                    opacity=".35"
                  />
                ))}
              </g>
              <circle cx="262" cy="101" r="60" fill="currentColor" />
              <path
                d="M249 77Q249 72 254 75L291 98Q296 101 291 104L254 127Q249 130 249 125Z"
                fill="var(--flow-on-primary)"
              />
            </svg>
          </Link>
          <h2 className="text-xl">{t("dashboard.idle")}</h2>
          <p className="text-slate-300">{t("dashboard.idleHint")}</p>
          <div className="actions">
            <Link
              className="inline-flex items-center min-h-11 px-4 bg-blue-600 rounded-xl"
              to="/add"
              onClick={(event) => immediateNavigation(event, "/add", navigate)}
            >
              {t("Add")}
            </Link>
            <Link
              className="inline-flex items-center min-h-11 px-4 border rounded-xl"
              to="/torrents"
              onClick={(event) =>
                immediateNavigation(event, "/torrents", navigate)
              }
            >
              {t("nav.torrents")}
            </Link>
          </div>
        </section>
      )}
      {show("recent") && (
        <Suspense
          fallback={
            <section className="panel recent-playback">
              <Loading />
            </section>
          }
        >
          <RecentPlayback />
        </Suspense>
      )}
      {show("added") && latest.isPending && (
        <section className="shelf-placeholder" aria-busy="true">
          <h2>{t("studio.added")}</h2>
          <div className="recent-strip">
            {Array.from({ length: 6 }, (_, n) => (
              <div key={n} className="shelf-link" aria-hidden="true">
                <span />
              </div>
            ))}
          </div>
        </section>
      )}
      {show("added") && !!latest.data?.items.length && (
        <section className="space-y-3">
          <h2>{t("studio.added")}</h2>
          <div className="recent-strip">
            {latest.data.items.map((item) => (
              <ShelfLink
                className="shelf-link"
                key={item.hash}
                to={"/series/" + item.hash}
              >
                {item.poster ? (
                  <img
                    alt=""
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    src={item.poster}
                    onError={(e) => {
                      e.currentTarget.hidden = true;
                    }}
                  />
                ) : (
                  <span aria-hidden="true">▶</span>
                )}
                <strong>{item.title || item.name || item.hash}</strong>
              </ShelfLink>
            ))}
          </div>
        </section>
      )}
      <section className="panel space-y-4">
        <h2 className="font-semibold">
          <Button
            aria-expanded={diagnosticsOpen}
            onClick={() => setDiagnosticsOpen((value) => !value)}
          >
            {t("reliability.diagnostics")}
          </Button>
        </h2>
        {diagnosticsOpen && (
          <Suspense fallback={<Loading />}>
            <RecentSessions />
          </Suspense>
        )}
      </section>
      {show("server") && (
        <section className="panel space-y-4">
          <h2 className="font-semibold">{t("dashboard.server")}</h2>
          <ResourceStatus status={runtime.data} />
          <dl className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              ["torrents", bt?.torrent_count],
              ["activeStreams", bt?.active_streams],
              ["download", humanizeSpeed(bt?.download_speed)],
              ["upload", humanizeSpeed(bt?.upload_speed)],
              ["loaded", humanizeBytes(bt?.loaded_size)],
              ["total", humanizeBytes(bt?.total_size)],
              ["capacity", humanizeBytes(settings.data?.CacheSize)],
              ["peers", bt?.active_peers],
              ["seeders", bt?.connected_seeders],
              ["listenPort", bt?.listen_port],
            ].map(([key, value]) => (
              <div key={key}>
                <dt className="text-sm text-slate-400">
                  {key === "capacity"
                    ? t("SettingsDialog.CacheSize")
                    : t(`runtime.${key}`)}
                </dt>
                <dd className="font-mono">{value ?? "—"}</dd>
              </div>
            ))}
          </dl>
          {bt && (
            <details>
              <summary>{t("dashboard.fullRuntime")}</summary>
              <dl className="grid sm:grid-cols-2 gap-3">
                {Object.entries(bt)
                  .filter(([key]) => key !== "raw_stat" && key !== "torrents")
                  .map(([key, value]) => (
                    <div key={key}>
                      <dt>
                        {t(`metrics.${key}`, {
                          defaultValue: key.replaceAll("_", " "),
                        })}
                      </dt>
                      <dd>{String(value)}</dd>
                    </div>
                  ))}
              </dl>
              <div className="overflow-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr>
                      <th>{t("torrent.title")}</th>
                      <th>{t("flow.download")}</th>
                      <th>{t("flow.peers")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bt.torrents.map((row) => (
                      <tr key={row.hash}>
                        <td className="p-2">{row.title}</td>
                        <td>{humanizeSpeed(row.download_speed)}</td>
                        <td>{row.active_peers}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <details>
                <summary>{t("ShowRawStat")}</summary>
                <pre className="overflow-auto text-xs max-h-96">
                  {redactDiagnostic(bt.raw_stat)}
                </pre>
              </details>
            </details>
          )}
        </section>
      )}
      {show("network") && (
        <section className="panel space-y-3">
          <h2>{t("dashboard.network")}</h2>
          {network.error ? (
            <RequestError
              error={network.error}
              retry={() => network.refetch()}
            />
          ) : (
            <>
              <p>{t(`status.${networkStatus(network.data)}`)}</p>
              {networkStatus(network.data) === "trackerWait" && (
                <p className="text-sm text-slate-300">
                  {t("dashboard.trackerHint")}
                </p>
              )}
              <p className="break-all">{network.data?.addresses?.join(", ")}</p>
            </>
          )}
        </section>
      )}
      {show("integrations") && runtime.data && (
        <section className="panel space-y-3">
          <h2>{t("settings.integrationStatus")}</h2>
          <dl className="grid sm:grid-cols-2 gap-3">
            {[
              ["DLNA", runtime.data.dlna_enabled],
              ["Bonjour", runtime.data.bonjour_enabled],
              ["WebDAV", runtime.data.webdav_enabled],
              ["FUSE", runtime.data.fuse_enabled],
            ].map(([name, enabled]) => (
              <div key={String(name)}>
                <dt>{name}</dt>
                <dd>{t(enabled ? "status.enabled" : "status.disabled")}</dd>
              </div>
            ))}
          </dl>
          {runtime.data.webdav_enabled && (
            <a
              className="inline-flex min-h-11 items-center underline"
              href={runtime.data.webdav_path}
            >
              WebDAV
            </a>
          )}
          {runtime.data.fuse_enabled && (
            <p className="break-all">{runtime.data.fuse_path}</p>
          )}
          <details onToggle={(event) => setGstOpen(event.currentTarget.open)}>
            <summary>GStreamer</summary>
            {gstOpen && (
              <Suspense fallback={<Loading />}>
                <GstRuntime />
              </Suspense>
            )}
          </details>
        </section>
      )}
      {unmeasuredFiles && (
        <Suspense fallback={<Loading />}>
          <Files
            isOpen
            torrent={unmeasuredFiles}
            onClose={() => setUnmeasuredFiles(undefined)}
          />
        </Suspense>
      )}
    </div>
  );
}
