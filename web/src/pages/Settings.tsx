import { SettingsSwitch } from "../components/settings/SettingsSwitch";
import i18n from "../i18n";
import settingsStrings from "virtual:flow-en-settings";
import { api } from "../api/client";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { getSettingsMetadata } from "../api/settingsMetadata";
import { useEffect, useState, useCallback, lazy, Suspense } from "react";

import type { BTSettings, TorznabConfig } from "../types/settings";
import { useForm, type RegisterOptions } from "react-hook-form";
import { useTranslation } from "react-i18next";
import {
  useSettings,
  useRuntime,
  useConfiguration,
  queryClient,
} from "../hooks/queries";
import { useDirty } from "../hooks/dirty";
import { settingsApi } from "../api/settings";
import { torrentsApi } from "../api/torrents";
import { runtimeApi } from "../api/runtime";
import {
  flattenSettings,
  mergeSettings,
  validateSettings,
  flowBounds,
  commonSettings,
  settingsUnit,
  type SettingsValue,
} from "../lib/settings";
import { Button } from "../components/common/Button";
import { Modal } from "../components/common/Modal";
import { Loading, RequestError } from "../components/common/RequestState";
// Install the fallback before the lazy route renders, including on deep links.
i18n.addResourceBundle("en", "translation", settingsStrings, true, false);
const IntegrationSettings = lazy(
  () => import("../components/settings/IntegrationSettings"),
);
const MaintenancePanel = lazy(() =>
  import("../components/settings/MaintenancePanel").then((m) => ({
    default: m.MaintenancePanel,
  })),
);
const LANTest = lazy(() =>
  import("../components/settings/LANTest").then((m) => ({
    default: m.LANTest,
  })),
);
const Certificates = lazy(() =>
  import("../components/settings/Certificates").then((m) => ({
    default: m.Certificates,
  })),
);
const groups: Record<string, string[]> = {
  general: [
    "CacheSize",
    "ReaderReadAHead",
    "PreloadCache",
    "UseDisk",
    "TorrentsSavePath",
    "RemoveCacheOnDrop",
    "FriendlyName",
    "TrackTimecode",
    "MergeAllM3U",
  ],
  network: [
    "ForceEncrypt",
    "RetrackersMode",
    "TrackersListURL",
    "DefaultTrackers",
    "TorrentDisconnectTimeout",
    "EnableIPv6",
    "DisableTCP",
    "DisableUTP",
    "DisableUPNP",
    "DisableDHT",
    "DisablePEX",
    "DisableUpload",
    "DisableEndGame",
    "DownloadRateLimit",
    "UploadRateLimit",
    "ConnectionsLimit",
    "DHTConnectionsLimit",
    "PeersListenPort",
    "EnableLPD",
    "TrustedProxies",
    "Flow.TorrentInterface",
    "Flow.RequireTorrentInterface",
  ],
  integrations: [
    "EnableDLNA",
    "EnableBonjour",
    "EnableRutorSearch",
    "EnableTorznabSearch",
    "TorznabUrls",
    "EnableJacRedSearch",
    "JacRedUrl",
    "JacRedKey",
  ],
  security: [
    "SslPort",
    "Flow.ManagementOrigins",
    "Flow.ManagementRateLimit",
    "Flow.RequirePlaybackToken",
    "Flow.PlaybackTokenTTL",
    "Flow.MSXAllowLAN",
    "Flow.PublicTorrentImportsOnly",
  ],
  advanced: [
    "Flow.PlaybackWaitDiagnostics",
    "Flow.IncidentFlightRecorder",
    "Flow.StreamTransportBufferKiB",
    "PadTailPartial",
    "EnableDebug",
    "ShowFSActiveTorr",
    "StoreSettingsInJson",
    "StoreViewedInJson",
  ],
};
export default function Settings() {
  const actionsRef = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const navigation = document.querySelector(".flow-shell > nav");
    const update = () => {
      const bounds = navigation?.getBoundingClientRect();
      const clearance =
        bounds && bounds.width > innerWidth / 2 ? bounds.height : 0;
      // Match the top toolbar's space rule. In a short/high-zoom viewport,
      // fixed actions must not cover the form that the user is editing.
      element.style.position =
        element.getBoundingClientRect().height + clearance < innerHeight / 2
          ? "sticky"
          : "static";
    };
    const observer = new ResizeObserver(update);
    observer.observe(element);
    if (navigation) observer.observe(navigation);
    window.addEventListener("resize", update);
    update();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      element.style.removeProperty("position");
    };
  }, []);
  const { t } = useTranslation();
  const query = useSettings();
  const runtime = useRuntime();
  const configuration = useConfiguration();
  const metadata = useQuery({
    queryKey: ["settings-metadata-v1"],
    queryFn: ({ signal }) => getSettingsMetadata(signal),
    retry: false,
    staleTime: 300000,
  });
  const [draftRevision, setDraftRevision] = useState("");
  const [draftBase, setDraftBase] = useState<BTSettings>();
  const [plan, setPlan] = useState<{
    restart_required: boolean;
    active_work: boolean;
    cache_preview?: {
      budget_bytes: number;
      warm_budget_bytes: number;
      memory_pressure: boolean;
    };
  }>();
  const { setDirty } = useDirty();
  const [searchParams, setSearchParams] = useSearchParams();
  const review = searchParams.get("review") || "";
  const presets = useQuery({
    queryKey: ["presets"],
    queryFn: ({ signal }) =>
      api.get<Record<string, Record<string, SettingsValue>>>(
        "/flow/presets",
        signal,
      ),
    staleTime: Infinity,
    retry: false,
  });
  useEffect(() => {
    if (review) {
      setTab("security");
      setVisited((old) => new Set([...old, "security"]));
    }
  }, [review]);
  const [tab, setTab] = useState(() => {
    const tab = searchParams.get("tab");
    return tab && Object.hasOwn(groups, tab) ? tab : "general";
  });
  const [visited, setVisited] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    setVisited((previous) =>
      previous.has(tab) ? previous : new Set([...previous, tab]),
    );
  }, [tab]);
  const [search, setSearch] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [error, setError] = useState<unknown>();
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<
    "save" | "reset" | "wipe" | "shutdown"
  >();
  const [pending, setPending] = useState<Record<string, SettingsValue>>();
  const [notice, setNotice] = useState("");
  const [integrationDirty, setIntegrationDirty] = useState(false);
  const [certificateDirty, setCertificateDirty] = useState(false);
  const {
    register: rawRegister,
    handleSubmit,
    reset: rawReset,
    watch,
    setValue: rawSetValue,
    setError: rawFieldError,
    formState,
  } = useForm<Record<string, SettingsValue>>();
  const field = (key: string) => key.replaceAll(".", "__");
  const register = (
    key: string,
    options?: RegisterOptions<Record<string, SettingsValue>>,
  ) => rawRegister(field(key), options);
  const setValue = (
    key: string,
    value: SettingsValue,
    options: { shouldDirty: boolean },
  ) => rawSetValue(field(key), value, options);
  const fieldError = (key: string, error: { message: string }) =>
    rawFieldError(field(key), error);
  const decode = (data: Record<string, SettingsValue>) =>
    Object.fromEntries(
      Object.entries(data).map(([key, value]) => [
        key.replaceAll("__", "."),
        value,
      ]),
    );
  const reset = useCallback(
    (data: Record<string, SettingsValue>) =>
      rawReset(
        Object.fromEntries(
          Object.entries(data).map(([key, value]) => [
            key.replaceAll(".", "__"),
            value,
          ]),
        ),
      ),
    [rawReset],
  );
  const values = decode(watch());
  useEffect(() => {
    const saved = (configuration.data?.saved ?? query.data) as
      BTSettings | undefined;
    if (saved && !formState.isDirty) {
      reset(flattenSettings(saved));
      setDraftBase(saved);
      setDraftRevision(configuration.data?.revision ?? "");
    }
  }, [query.data, configuration.data, reset, formState.isDirty]);
  const dirty = formState.isDirty || integrationDirty || certificateDirty;
  useEffect(() => {
    setDirty(dirty);
    const before = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", before);
    return () => {
      window.removeEventListener("beforeunload", before);
      setDirty(false);
    };
  }, [dirty, setDirty]);
  if (query.isPending || configuration.isPending) return <Loading />;
  if (!query.data)
    return <RequestError error={query.error} retry={() => query.refetch()} />;
  const original = (configuration.data?.saved ?? query.data) as BTSettings;
  const conflict =
    formState.isDirty &&
    !!draftRevision &&
    !!configuration.data?.revision &&
    draftRevision !== configuration.data.revision;
  const discard = () => {
    reset(flattenSettings(original));
    setDraftBase(original);
    setDraftRevision(configuration.data?.revision ?? "");
    setPending(undefined);
    setConfirm(undefined);
    setError(undefined);
  };
  const submit = async (raw: Record<string, SettingsValue>) => {
    if (conflict || integrationDirty || certificateDirty) return;
    const data = decode(raw);
    const errors = validateSettings(data, metadata.data ?? undefined);
    if (Object.keys(errors).length) {
      for (const [name, message] of Object.entries(errors))
        fieldError(name, { message: t(message, { defaultValue: message }) });
      setNotice(t("settings.fixErrors"));
      const first = Object.keys(errors)[0]!;
      setTab(
        first.startsWith("Flow.SwarmCustom.")
          ? "advanced"
          : first.startsWith("Flow.")
            ? "flow"
            : Object.keys(groups).find((group) =>
                groups[group]?.includes(first),
              ) || "integrations",
      );
      setShowAdvanced(true);
      requestAnimationFrame(() =>
        document.getElementById(field(first))?.focus(),
      );
      return;
    }
    setError(undefined);
    try {
      setPlan(
        await settingsApi.plan(mergeSettings(draftBase ?? original, data)),
      );
      setPending(data);
      setConfirm("save");
    } catch (e) {
      setError(e);
    }
  };
  const apply = async (when: "now" | "idle" = "now") => {
    if (confirm === "save" && conflict) return;
    setSaving(true);
    setError(undefined);
    try {
      if (confirm === "save" && pending) {
        await settingsApi.apply(
          mergeSettings(draftBase ?? original, pending),
          draftRevision,
          when,
        );
        const fresh = await settingsApi.get();
        queryClient.setQueryData(["settings"], fresh);
        const state = await configuration.refetch();
        reset(flattenSettings((state.data?.saved ?? fresh) as BTSettings));
        setDraftRevision(state.data?.revision ?? "");
        setNotice(
          t(
            when === "idle" && plan?.restart_required
              ? "settings.queued"
              : "settings.saved",
          ),
        );
      }
      if (confirm === "reset") {
        await settingsApi.reset(draftRevision);
        const fresh = await settingsApi.get();
        queryClient.setQueryData(["settings"], fresh);
        reset(flattenSettings(fresh));
        await configuration.refetch();
      }
      if (confirm === "wipe") {
        await torrentsApi.wipe();
        await queryClient.invalidateQueries({ queryKey: ["torrents"] });
      }
      if (confirm === "shutdown") await runtimeApi.shutdown();
      setConfirm(undefined);
      await queryClient.invalidateQueries({ queryKey: ["runtime"] });
    } catch (e) {
      setError(e);
      await configuration.refetch();
    } finally {
      setSaving(false);
    }
  };
  const labelFor = (key: string) =>
    t([`settings.fields.${key}`, `SettingsDialog.${key}`], {
      defaultValue: key
        .replace(/^Flow\.|^TMDBSettings\./, "")
        .replace(/([a-z])([A-Z])/g, "$1 $2"),
    });
  const hintFor = (key: string) =>
    [
      t(`SettingsDialog.${key}Hint`, { defaultValue: "" }),
      key === "Flow.MSXAllowLAN" ? t("flowHelp.MSXAllowLAN") : "",
      key === "Flow.ManagementOrigins"
        ? t("settings.managementOriginsHelp")
        : "",
      key.startsWith("Flow.")
        ? t(`settings.fieldHints.${key.slice(5)}`, { defaultValue: "" })
        : "",
      (
        {
          "Flow.DiagnosticHistory": t("settings.historyHint"),
          "Flow.RecentPlaybackHistory": t("recent.settingsHint"),
          "Flow.PrometheusEnabled": t("recent.monitoringHint"),
          "Flow.DHTStatePersistence": t("settings.dhtHint"),
          "Flow.PeerResumeHints": t("settings.peerHintsHelp"),
          "Flow.MetadataFallback": t("settings.metadataFallbackHelp"),
          "Flow.PublicMetadataCache": t("settings.publicMetadataCacheHelp"),
          "Flow.ScarcePieceHints": t("settings.scarceHintsHelp"),
          "Flow.RateAwareDeadlines": t("settings.rateDeadlinesHelp"),
          "Flow.CapacityAwareRequests": t("settings.highBitrateExperimentHelp"),
          "Flow.FrontierRecovery": t("settings.streamRecoveryHelp"),
          "Flow.AdaptivePeerRequests": t("settings.streamRequestsHelp"),
          "Flow.AdaptiveUrgentHorizon": t("settings.highBitrateExperimentHelp"),
          "Flow.ContainerBurstHints": t("settings.highBitrateExperimentHelp"),
          "Flow.StreamTransportBufferKiB": t("settings.transportHelp"),
          "Flow.NextEpisodeWarmup": t("flow.warmupHint"),
        } as Record<string, string>
      )[key] || "",
    ]
      .filter(Boolean)
      .join(" ");
  const originalFields = flattenSettings(draftBase ?? original);
  const effectiveFields = configuration.data?.effective
    ? flattenSettings(configuration.data.effective as BTSettings)
    : {};
  const changed = Object.keys(values).filter(
    (key) => values[key] !== originalFields[key],
  );
  const groupKeys = Object.keys(values).filter(
    (key) =>
      key !== "Flow.SchemaVersion" &&
      key !== "Flow.SecurityProfile" &&
      !metadata.data?.fields[key]?.deprecated &&
      !metadata.data?.fields[key]?.read_only &&
      (search.trim()
        ? `${key} ${labelFor(key)} ${hintFor(key)}`
            .toLocaleLowerCase()
            .includes(search.trim().toLocaleLowerCase())
        : tab === "flow"
          ? key.startsWith("Flow.") &&
            key !== "Flow.SchemaVersion" &&
            !groups.security!.includes(key) &&
            !groups.network!.includes(key) &&
            !groups.advanced!.includes(key) &&
            !key.startsWith("Flow.SwarmCustom.")
          : tab === "advanced"
            ? groups.advanced!.includes(key) ||
              key.startsWith("Flow.SwarmCustom.")
            : tab === "integrations"
              ? groups.integrations!.includes(key) ||
                key.startsWith("TMDBSettings.")
              : groups[tab]?.includes(key)),
  );
  const keys = groupKeys.filter(
    (key) =>
      search.trim() ||
      showAdvanced ||
      tab === "advanced" ||
      commonSettings.has(key) ||
      key.startsWith("TMDBSettings."),
  );
  const hiddenCount = groupKeys.length - keys.length;
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">{t("nav.settings")}</h1>
      {metadata.error && (
        <RequestError error={metadata.error} retry={() => metadata.refetch()} />
      )}
      {metadata.data === null && (
        <p className="text-sm text-slate-400">
          {t("settings.metadata.fallback")}
        </p>
      )}
      <label className="field max-w-xl">
        {t("settings.search")}
        <input
          type="search"
          value={search}
          maxLength={256}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      <div className="panel space-y-2" aria-live="polite">
        <p>{t(dirty ? "settings.unsaved" : "settings.savedState")}</p>
        {conflict && (
          <div role="alert" className="space-y-2">
            <p>{t("settings.draftConflict")}</p>
            <Button onClick={discard} disabled={saving}>
              {t("settings.reloadSaved")}
            </Button>
          </div>
        )}
        {!!changed.length && (
          <details>
            <summary>
              {t("settings.changedFields", { count: changed.length })}
            </summary>
            <ul className="list-disc pl-5">
              {changed.map((key) => (
                <li key={key}>
                  {labelFor(key)}
                  {(typeof values[key] === "number" ||
                    typeof values[key] === "boolean") && (
                    <span>
                      {" "}
                      · {String(originalFields[key])} → {String(values[key])}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}
        <p className="text-sm">
          {t("settings.cacheState", {
            draft: (Number(values.CacheSize) / 1048576).toFixed(0),
            saved: (original.CacheSize / 1048576).toFixed(0),
            effective: configuration.data?.effective
              ? (
                  Number(configuration.data.effective.CacheSize) / 1048576
                ).toFixed(0)
              : "—",
          })}
        </p>

        {configuration.data && (
          <details className="text-xs break-all">
            <summary>{t("settings.identity")}</summary>
            <p className="text-sm text-slate-400 break-normal">
              {t("settings.metadata.interactions")}
            </p>
            <p>{configuration.data.executable}</p>
            <p>{configuration.data.data_path}</p>
            <p>{configuration.data.revision}</p>
          </details>
        )}
        {configuration.data?.recovery.issue && (
          <p role="alert">
            {t("settings.recovered", {
              source: configuration.data.recovery.source,
            })}
          </p>
        )}
        {configuration.data?.error && (
          <p role="alert">{configuration.data.error}</p>
        )}
        {configuration.data?.pending && (
          <div className="actions">
            <span>{t("settings.queued")}</span>
            <Button
              onClick={async () => {
                try {
                  await settingsApi.cancelPending(configuration.data!.revision);
                  await configuration.refetch();
                } catch (e) {
                  setError(e);
                }
              }}
            >
              {t("Cancel")}
            </Button>
          </div>
        )}
      </div>
      <div
        className="actions"
        role="tablist"
        aria-label={t("settings.groups")}
        onKeyDown={(event) => {
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
            return;
          const tabs = Array.from(
            event.currentTarget.querySelectorAll<HTMLButtonElement>(
              '[role="tab"]',
            ),
          );
          const current = tabs.indexOf(event.target as HTMLButtonElement);
          if (current < 0) return;
          event.preventDefault();
          const next =
            event.key === "Home"
              ? 0
              : event.key === "End"
                ? tabs.length - 1
                : (current +
                    (event.key === "ArrowRight" ? 1 : -1) +
                    tabs.length) %
                  tabs.length;
          tabs[next]?.click();
          tabs[next]?.focus();
        }}
      >
        {[
          "general",
          "flow",
          "network",
          "integrations",
          "security",
          "advanced",
        ].map((name) => (
          <Button
            role="tab"
            aria-selected={tab === name}
            tabIndex={tab === name ? 0 : -1}
            key={name}
            variant={tab === name ? "primary" : "secondary"}
            onClick={() => {
              setTab(name);
              setSearch("");
            }}
          >
            {t(`settings.tabs.${name}`)}
          </Button>
        ))}
      </div>
      {!search.trim() && tab !== "advanced" && (
        <label className="settings-switch-row w-fit">
          <SettingsSwitch
            checked={showAdvanced}
            onChange={(event) => setShowAdvanced(event.target.checked)}
          />
          <span>
            {t("settings.showAdvanced")}{" "}
            {hiddenCount > 0 && (
              <span className="text-sm">
                {t("settings.hiddenFields", { count: hiddenCount })}
              </span>
            )}
          </span>
        </label>
      )}
      {search.trim() && keys.length === 0 && (
        <p role="status">{t("settings.noMatches")}</p>
      )}
      {query.error && (
        <RequestError error={query.error} stale retry={() => query.refetch()} />
      )}{" "}
      {!!error && <RequestError error={error} />}{" "}
      {configuration.error && (
        <RequestError
          error={configuration.error}
          retry={() => configuration.refetch()}
        />
      )}
      {configuration.data?.applying && (
        <p role="status">{t("settings.applying")}</p>
      )}
      {notice && <p role="status">{notice}</p>}
      <div hidden={tab !== "security"}>
        {visited.has("security") && (
          <Suspense fallback={<Loading />}>
            <Certificates
              visible={tab === "security"}
              onDirty={setCertificateDirty}
              disabled={
                formState.isDirty ||
                integrationDirty ||
                !!configuration.data?.pending ||
                !!configuration.data?.applying
              }
            />
          </Suspense>
        )}
      </div>
      {review && /^https?:\/\/[^\s/?#@,]+$/.test(review) && (
        <section className="panel space-y-3">
          <h2>{t("studio.review")}</h2>
          <strong>{review}</strong>
          <p>{t("settings.managementOriginsHelp")}</p>
          <Button
            onClick={() => {
              const origins = String(values["Flow.ManagementOrigins"] || "")
                .split(/[\s,]+/)
                .filter(Boolean);
              setValue(
                "Flow.ManagementOrigins",
                [...new Set([...origins, review])].join(","),
                { shouldDirty: true },
              );
              setSearchParams({ tab: "security" });
              setSearch("ManagementOrigins");
            }}
          >
            {t("studio.allow")}
          </Button>
        </section>
      )}
      <form
        id="flow-settings-form"
        onSubmit={handleSubmit(submit)}
        className="space-y-5"
      >
        {keys.some((k) => changed.includes(k)) && (
          <Button
            onClick={() =>
              keys.forEach((k) =>
                setValue(k, originalFields[k]!, { shouldDirty: true }),
              )
            }
          >
            {t("studio.resetGroup")}
          </Button>
        )}
        {tab === "flow" && (
          <div className="space-y-3">
            <p className="panel text-sm">{t("settings.flowHint")}</p>
            <div className="actions" aria-label={t("settings.presets.label")}>
              <span className="text-xs text-slate-400">
                {t("settings.presets.label")}:
              </span>
              {presets.data &&
                !Object.values(presets.data).some((fields) =>
                  Object.entries(fields).every(([key, v]) => values[key] === v),
                ) && <strong>{t("settings.profiles.custom")}</strong>}
              {presets.error && <RequestError error={presets.error} />}
              {Object.entries(presets.data || {})
                .map(([id, fields]) => ({
                  id,
                  label:
                    "settings.presets." +
                    (id === "high-bitrate-4k" ? "highBitrate4k" : id),
                  values: fields,
                }))
                .map((preset) => (
                  <Button
                    key={preset.id}
                    aria-pressed={Object.entries(preset.values).every(
                      ([key, v]) => values[key] === v,
                    )}
                    onClick={() => {
                      for (const [k, v] of Object.entries(preset.values)) {
                        setValue(k, v as SettingsValue, { shouldDirty: true });
                      }
                    }}
                  >
                    {t(preset.label)}
                  </Button>
                ))}
            </div>
          </div>
        )}
        {tab === "network" && (
          <Suspense fallback={<Loading />}>
            <LANTest />
          </Suspense>
        )}
        {tab === "general" && (
          <div className="actions">
            {[256, 512, 1024, 2048, 4096].map((mib) => (
              <Button
                key={mib}
                onClick={() =>
                  setValue("CacheSize", mib * 1048576, { shouldDirty: true })
                }
              >
                {mib} MiB
              </Button>
            ))}
          </div>
        )}
        <div className="grid md:grid-cols-2 gap-4">
          {keys.map((key) => {
            const value = values[key];
            const label = labelFor(key);
            const rule = metadata.data?.fields[key];
            const bounds =
              rule?.min !== undefined && rule.max !== undefined
                ? [rule.min, rule.max]
                : flowBounds[key.replace("Flow.", "")];
            const unit =
              key === "CacheSize" ? "MiB" : (rule?.unit ?? settingsUnit(key));
            return (
              <div
                className={`field panel content-start ${key === "DefaultTrackers" || key === "TorznabUrls" ? "md:col-span-2" : ""}`}
                key={key}
              >
                {typeof value === "boolean" ? (
                  <label className="settings-switch-row">
                    <span>{label}</span>
                    <SettingsSwitch id={field(key)} {...register(key)} />
                  </label>
                ) : (
                  <label htmlFor={field(key)}>{label}</label>
                )}
                {changed.includes(key) && (
                  <div className="actions">
                    <Button
                      size="sm"
                      onClick={() =>
                        setValue(key, originalFields[key]!, {
                          shouldDirty: true,
                        })
                      }
                    >
                      {t("studio.undo")}
                    </Button>
                    <span className="text-xs text-primary">
                      {t("settings.changed")}
                    </span>
                  </div>
                )}
                {typeof value === "number" && unit && (
                  <span className="text-xs text-slate-400">
                    {key === "Flow.ManagementRateLimit"
                      ? t("settings.requestsPerMinute")
                      : unit}
                  </span>
                )}
                {rule && (
                  <span className="text-xs text-slate-400 [overflow-wrap:anywhere]">
                    {t(
                      rule.restart_required
                        ? "settings.metadata.restart"
                        : "settings.metadata.live",
                    )}
                    {rule.experimental
                      ? ` · ${t("settings.metadata.experimental")}`
                      : ""}
                    {" · "}
                    {t("settings.metadata.default", {
                      value:
                        key === "CacheSize"
                          ? `${Number(rule.default) / 1048576} MiB`
                          : String(rule.default),
                    })}
                  </span>
                )}
                {!!search.trim() && (
                  <button
                    type="button"
                    className="text-xs text-primary underline"
                    onClick={() => {
                      const group =
                        Object.keys(groups).find((group) =>
                          groups[group]?.includes(key),
                        ) ||
                        (key.startsWith("TMDBSettings.")
                          ? "integrations"
                          : key.startsWith("Flow.SwarmCustom.")
                            ? "advanced"
                            : "flow");
                      setTab(group);
                      setSearch("");
                      requestAnimationFrame(() =>
                        document.getElementById(field(key))?.focus(),
                      );
                    }}
                  >
                    {t(
                      `settings.tabs.${Object.keys(groups).find((group) => groups[group]?.includes(key)) || (key.startsWith("TMDBSettings.") ? "integrations" : key.startsWith("Flow.SwarmCustom.") ? "advanced" : "flow")}`,
                    )}
                  </button>
                )}
                {!!hintFor(key) && (
                  <span className="text-xs text-slate-400">{hintFor(key)}</span>
                )}
                {typeof value === "number" && configuration.data?.effective && (
                  <span className="text-xs text-slate-400">
                    {t("settings.effectiveValue", {
                      value:
                        key === "CacheSize"
                          ? `${Number(configuration.data.effective.CacheSize) / 1048576} MiB`
                          : (effectiveFields[key] ?? "—"),
                    })}
                  </span>
                )}
                {key === "CacheSize" ? (
                  <input
                    id={field(key)}
                    type="number"
                    min={
                      rule?.min !== undefined
                        ? Math.max(1, Math.ceil(rule.min / 1048576))
                        : 1
                    }
                    max={rule?.max !== undefined ? rule.max / 1048576 : 16384}
                    step={1}
                    value={Number(value) / 1048576}
                    onChange={(e) =>
                      setValue(key, Number(e.target.value) * 1048576, {
                        shouldDirty: true,
                      })
                    }
                  />
                ) : key === "Flow.StreamTransportBufferKiB" ? (
                  <select
                    id={field(key)}
                    {...register(key, { valueAsNumber: true })}
                  >
                    {(
                      rule?.choices?.filter(
                        (v): v is number => typeof v === "number",
                      ) ?? [0, 64, 256, 1024]
                    ).map((size) => (
                      <option key={size} value={size}>
                        {size === 0
                          ? t("settings.transportDirect")
                          : `${size} KiB`}
                      </option>
                    ))}
                  </select>
                ) : typeof value === "boolean" ? null : key ===
                  "Flow.SwarmProfile" ? (
                  <>
                    <select id={field(key)} {...register(key)}>
                      {(
                        rule?.choices?.filter(
                          (v): v is string => typeof v === "string",
                        ) ?? [
                          "legacy",
                          "adaptive",
                          "conservative",
                          "balanced",
                          "aggressive",
                          "custom",
                        ]
                      ).map((profile) => (
                        <option key={profile} value={profile}>
                          {t(`settings.profiles.${profile}`)}
                        </option>
                      ))}
                    </select>
                    <span className="text-sm text-slate-400">
                      {t(`settings.profileHints.${String(values[key])}`)}
                    </span>
                  </>
                ) : key === "Flow.BootstrapTailMode" ? (
                  <select id={field(key)} {...register(key)}>
                    <option value="upstream-auto">
                      {t("settings.tailMode")}
                    </option>
                  </select>
                ) : key === "DefaultTrackers" ? (
                  <TrackerRows
                    value={String(value)}
                    onChange={(next) =>
                      setValue(key, next, { shouldDirty: true })
                    }
                  />
                ) : key === "TorznabUrls" ? (
                  <IndexerRows
                    value={String(value)}
                    onChange={(next) =>
                      setValue(key, next, { shouldDirty: true })
                    }
                  />
                ) : ["TrustedProxies", "SslCert", "SslKey"].includes(key) ? (
                  <textarea id={field(key)} rows={4} {...register(key)} />
                ) : (
                  <input
                    id={field(key)}
                    type={
                      typeof value === "number"
                        ? "number"
                        : /Key$/.test(key) || key === "TrackersListURL"
                          ? "password"
                          : "text"
                    }
                    step={typeof value === "number" ? 1 : undefined}
                    min={bounds?.[0]}
                    max={bounds?.[1]}
                    {...register(key, {
                      valueAsNumber: typeof value === "number",
                    })}
                  />
                )}
                {bounds && (
                  <span className="text-xs text-slate-400">
                    {bounds[0]}–{bounds[1]}
                  </span>
                )}
                {formState.errors[field(key)] && (
                  <span role="alert" className="text-rose-300">
                    {formState.errors[field(key)]?.message}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </form>
      {(formState.isDirty || saving) && (
        <div
          ref={actionsRef}
          data-settings-actions
          className="actions sticky bottom-20 lg:bottom-3 panel"
        >
          <Button
            type="submit"
            form="flow-settings-form"
            variant="primary"
            disabled={
              !formState.isDirty ||
              saving ||
              !draftRevision ||
              !!configuration.data?.applying ||
              conflict ||
              integrationDirty ||
              certificateDirty
            }
          >
            {t("settings.apply")}
          </Button>
          <Button disabled={!formState.isDirty || saving} onClick={discard}>
            {t("settings.discard")}
          </Button>
          <p className="text-xs text-slate-400" role="status">
            {t(dirty ? "settings.unsaved" : "settings.savedState")}
          </p>
        </div>
      )}
      {(visited.has("integrations") ||
        visited.has("advanced") ||
        visited.has("security")) && (
        <Suspense fallback={<Loading />}>
          <IntegrationSettings tab={tab} onDirty={setIntegrationDirty} />
        </Suspense>
      )}
      {tab === "advanced" && (
        <Suspense fallback={<Loading />}>
          <MaintenancePanel dirty={dirty} />
        </Suspense>
      )}
      {tab === "advanced" && (
        <section className="panel border-rose-900 space-y-3">
          <h2>{t("settings.danger")}</h2>
          <div className="actions">
            {(["reset", "wipe", "shutdown"] as const).map((action) => (
              <Button
                key={action}
                variant="danger"
                onClick={() => setConfirm(action)}
              >
                {t(`settings.${action}`)}
              </Button>
            ))}
          </div>
        </section>
      )}
      <Modal
        isOpen={!!confirm}
        onClose={() => {
          if (!saving) setConfirm(undefined);
        }}
        title={t(`settings.confirm.${confirm || "save"}`)}
      >
        <p>
          {t(
            confirm === "save" &&
              plan?.restart_required &&
              Number(runtime.data?.bt?.active_streams) > 0
              ? "settings.activeRestart"
              : "settings.confirmHint",
          )}
        </p>
        {confirm === "save" && (
          <div className="space-y-2">
            {plan?.cache_preview && (
              <p>
                {t("settings.metadata.cachePreview", {
                  budget: Math.round(plan.cache_preview.budget_bytes / 1048576),
                  warm: Math.round(
                    plan.cache_preview.warm_budget_bytes / 1048576,
                  ),
                })}
              </p>
            )}
            <p>
              {t(
                plan?.restart_required
                  ? "settings.needsRestart"
                  : "settings.hotApply",
              )}
            </p>
            <details>
              <summary>
                {t("settings.changedFields", { count: changed.length })}
              </summary>
              <ul className="list-disc pl-5">
                {changed.map((key) => (
                  <li key={key}>{labelFor(key)}</li>
                ))}
              </ul>
            </details>
            {conflict && <p role="alert">{t("settings.draftConflict")}</p>}
          </div>
        )}
        <div className="actions mt-4">
          <Button onClick={() => setConfirm(undefined)} disabled={saving}>
            {t("Cancel")}
          </Button>
          <Button
            variant="danger"
            isLoading={saving}
            disabled={confirm === "save" && conflict}
            onClick={() => void apply()}
          >
            {t("settings.confirmAction")}
          </Button>
          {confirm === "save" && plan?.restart_required && (
            <Button
              isLoading={saving}
              disabled={conflict}
              onClick={() => void apply("idle")}
            >
              {t("settings.applyIdle")}
            </Button>
          )}
        </div>
        {!!error && <RequestError error={error} />}
      </Modal>
    </div>
  );
}
function TrackerRows({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const rows = value ? value.split(/\r?\n/) : [""];
  return (
    <div className="space-y-2">
      {rows.map((url, index) => (
        <label className="field" key={index}>
          {t("Tracker")} {index + 1}
          <div className="actions">
            <input
              className="min-w-0 flex-1"
              type="password"
              autoComplete="off"
              value={url}
              onChange={(event) =>
                onChange(
                  rows
                    .map((row, i) => (i === index ? event.target.value : row))
                    .join("\n"),
                )
              }
            />
            <Button
              onClick={() =>
                onChange(rows.filter((_row, i) => i !== index).join("\n"))
              }
            >
              {t("Delete")}
            </Button>
          </div>
        </label>
      ))}
      <Button onClick={() => onChange([...rows, ""].join("\n"))}>
        {t("Add")} {t("Tracker")}
      </Button>
    </div>
  );
}
function IndexerRows({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const rows: TorznabConfig[] = JSON.parse(value);
  const updateRow = (index: number, patch: Partial<TorznabConfig>) =>
    onChange(
      JSON.stringify(
        rows.map((r, i) => (i === index ? { ...r, ...patch } : r)),
      ),
    );
  return (
    <div className="space-y-3">
      {rows.map((row, index) => (
        <div key={index} className="grid sm:grid-cols-3 gap-2">
          {(["Name", "Host", "Key"] as const).map((key) => (
            <label className="field" key={key}>
              {t(`settings.indexer.${key}`)}
              <input
                type={key === "Key" ? "password" : "text"}
                value={row[key]}
                onChange={(e) => updateRow(index, { [key]: e.target.value })}
              />
            </label>
          ))}
          <label className="field">
            {t("settings.indexer.CatType")}
            <select
              value={row.CatType || "default"}
              onChange={(e) =>
                updateRow(index, {
                  CatType: e.target.value as TorznabConfig["CatType"],
                })
              }
            >
              <option value="default">
                {t("settings.indexer.CatDefault")}
              </option>
              <option value="manual">{t("settings.indexer.CatManual")}</option>
              <option value="all">{t("settings.indexer.CatAll")}</option>
            </select>
          </label>
          {(row.CatType || "default") === "manual" && (
            <label className="field">
              {t("settings.indexer.Categories")}
              <input
                type="text"
                placeholder="5000,2000"
                value={row.Categories || ""}
                onChange={(e) =>
                  updateRow(index, { Categories: e.target.value })
                }
              />
            </label>
          )}
          <Button
            onClick={() =>
              onChange(JSON.stringify(rows.filter((_r, i) => i !== index)))
            }
          >
            {t("torrent.remove")}
          </Button>
        </div>
      ))}
      <Button
        onClick={() =>
          onChange(
            JSON.stringify([
              ...rows,
              {
                Name: "",
                Host: "",
                Key: "",
                CatType: "default",
                Categories: "",
              },
            ]),
          )
        }
      >
        {t("settings.addIndexer")}
      </Button>
    </div>
  );
}
