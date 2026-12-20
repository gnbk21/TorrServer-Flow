import { useMemo, useState, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { api, apiClient } from "../../api/client";
import { useProfile } from "../../hooks/profile";

import { Button } from "../common/Button";
import { RequestError } from "../common/RequestState";
import { SubtitlePicker } from "./SubtitlePicker";

import {
  configuredProviders,
  assessCaption,
  autoMatch,
  searchCaptions,
  providers,
  type Match,
  captionTarget,
} from "../../lib/autoCaptions";
import { trackLanguage } from "../../lib/series";
export default function CaptionPanel({
  hash,
  index,
  path,
  value,
  onAuto,
  onChange,
  onImport,
  onStored,
  videos,
}: {
  hash: string;
  index: number;
  path: string;
  value?: number;
  onAuto?: () => void;
  onChange: (v?: number) => void;
  videos?: { path: string }[];
  onStored?: () => void;
  onImport: (url: string) => void;
}) {
  const { t } = useTranslation();
  const { shelf, save, choices, choose } = useProfile();
  const saved = choices?.[hash.toLowerCase() + ":" + index];
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const storeTrack = (clear: boolean) =>
    choose.mutate(
      { hash, index, ...(clear ? { clear } : { text, name }) },
      {
        onSuccess: () => {
          setText("");
          onStored?.();
        },
      },
    );
  const automatic =
    onAuto && (shelf?.autoCaptionLanguage || (saved && saved.name));

  const target = captionTarget(path);
  const [query, setQuery] = useState(target.title);
  const [episode, setEpisode] = useState(target.episode?.toString() || "");
  const [season, setSeason] = useState(target.season?.toString() || "");
  const [language, setLanguage] = useState("");
  const lang =
    language ||
    shelf?.series[hash]?.captions ||
    shelf?.autoCaptionLanguage ||
    shelf?.language ||
    "en";
  const [online, setOnline] = useState(false);
  const [matches, setMatches] = useState<Match[]>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>();
  const [provider, setProvider] = useState<string>(
    shelf?.autoCaptionSource || "",
  );
  const [key, setKey] = useState("");
  const request = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => request.current?.abort(), []);
  const status = useQuery({
    queryKey: ["caption-providers"],
    enabled: online,
    retry: false,
    queryFn: ({ signal }) => configuredProviders(signal),
  });
  async function run(work: (signal: AbortSignal) => Promise<void>) {
    request.current?.abort();
    const op = new AbortController();
    request.current = op;
    setPending(true);
    setError(undefined);
    try {
      await work(op.signal);
    } catch (e) {
      if (!op.signal.aborted) setError(e);
    } finally {
      if (!op.signal.aborted) setPending(false);
    }
  }
  const currentLanguage = trackLanguage(lang);
  const currentSource = providers.find((v) => v === provider) ?? "";
  const available = !!status.data?.some(
    (v) => v && (!provider || provider === v),
  );
  const modified =
    query !== target.title ||
    season !== (target.season?.toString() || "") ||
    episode !== (target.episode?.toString() || "");
  function resetResults() {
    request.current?.abort();
    setPending(false);
    setText("");
    setBatch(undefined);
    setMatches(undefined);
    setError(undefined);
  }
  const [batch, setBatch] = useState<{ done: number; matches: number }>();
  const seasonNumber = target.season ?? target.alternate?.season;
  const seasonPaths = useMemo(
    () =>
      online && seasonNumber != null && !modified
        ? (videos
            ?.filter((v) => {
              const c = captionTarget(v.path);
              return (
                (c.season ?? c.alternate?.season) === seasonNumber &&
                c.title === target.title &&
                c.episode != null
              );
            })
            .map((v) => v.path) ?? [])
        : [],
    [videos, seasonNumber, online, modified, target.title],
  );
  const sourcesToCheck =
    status.data?.filter((v) => v && (!provider || v === provider)) ?? [];
  const checkSeason = () =>
    run(async (signal) => {
      let done = 0,
        matches = 0;
      setBatch({ done, matches });
      for (const file of seasonPaths) {
        const rows: Match[] = [];
        for (const service of sourcesToCheck) {
          signal.throwIfAborted();
          rows.push(...(await searchCaptions(file, service, lang, signal)));
        }
        signal.throwIfAborted();
        if (autoMatch(file, lang, rows)) matches++;
        setBatch({ done: ++done, matches });
      }
    });
  const search = () =>
    run(async (signal) => {
      setText("");
      setMatches(undefined);
      const sources = (status.data || []).filter(
        (v) => v && (!provider || provider === v),
      );
      const results = await Promise.allSettled(
        sources.map((source) =>
          searchCaptions(
            path,
            source,
            currentLanguage || lang,
            signal,
            modified
              ? {
                  title: query,
                  season: Number(season) || undefined,
                  episode: Number(episode) || undefined,
                }
              : undefined,
          ),
        ),
      );
      if (signal.aborted) return;
      const all = results.flatMap((result) =>
        result.status === "fulfilled" ? result.value : [],
      );
      setMatches(
        all
          .map((row) => ({ row, score: assessCaption(path, lang, row).score }))
          .sort((a, b) => b.score - a.score)
          .map((item) => item.row),
      );
      const failed = results.find((v) => v.status === "rejected");
      if (failed) setError(failed.reason);
      if (shelf && lang !== shelf.language) save.mutate({ language: lang });
    });
  return (
    <details>
      <summary>{t("studio.captions")}</summary>
      {saved && (
        <div className="caption-context">
          <strong>
            {t("studio.savedCaption")} · {saved.name}
          </strong>
          <Button disabled={choose.isPending} onClick={() => storeTrack(true)}>
            {t("studio.forgetCaption")}
          </Button>
        </div>
      )}
      {choose.error && <RequestError error={choose.error} />}
      {automatic && value != null && (
        <div className="actions">
          {value === 0 && (
            <span>
              {t("studio.captions")} · {t("status.disabled")}
            </span>
          )}
          <Button disabled={save.isPending} onClick={onAuto}>
            {t("Auto")} · {automatic}
          </Button>
        </div>
      )}
      <SubtitlePicker
        hash={hash}
        index={index}
        value={value}
        automatic={automatic}
        onAuto={onAuto}
        onChange={onChange}
      />
      <p className="text-sm">{t("studio.proHint")}</p>
      <input
        aria-label={t("studio.captions")}
        type="file"
        accept=".vtt,.srt,.ass,.ssa"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file)
            void run(async (signal) => {
              setText("");
              setName(file.name);
              setText(
                await apiClient<string>(
                  "/flow/captions/import?format=" +
                    file.name.split(".").pop()?.toLowerCase(),
                  {
                    body: file,
                    method: "POST",
                    headers: { "Content-Type": "application/octet-stream" },
                    signal,
                  },
                ),
              );
            });
        }}
      />
      <details onToggle={(e) => setOnline(e.currentTarget.open)}>
        <summary>{t("studio.online")}</summary>
        <div className="actions">
          <select
            value={provider}
            aria-label={t("studio.online")}
            onChange={(e) => {
              resetResults();
              setProvider(e.target.value);
              setKey("");
            }}
          >
            <option value="">{t("studio.all")}</option>
            {providers.map((v) => (
              <option key={v} value={v}>
                {v === "subdl" ? "SubDL" : "OpenSubtitles"}{" "}
                {status.data?.includes(v) ? "✓" : ""}
              </option>
            ))}
          </select>
          {provider && (
            <details>
              <summary>API · {provider}</summary>
              <input
                type="password"
                autoComplete="off"
                placeholder="API key"
                aria-label="API key"
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
              <Button
                disabled={pending || !key.trim()}
                onClick={() =>
                  void run(async (signal) => {
                    await api.post(
                      "/flow/captions/configure",
                      { key, provider },
                      signal,
                    );
                    setKey("");
                    await status.refetch();
                  })
                }
              >
                {t("settings.apply")}
              </Button>
              <a
                href={
                  provider === "subdl"
                    ? "https://subdl.com/developers"
                    : "https://www.opensubtitles.com/en/consumers"
                }
                target="_blank"
                rel="noreferrer"
              >
                API ↗
              </a>
            </details>
          )}
        </div>
        {shelf && target.episode != null && currentLanguage && (
          <Button
            variant="outline"
            disabled={save.isPending}
            onClick={() => {
              const series = new Map(Object.entries(shelf.series));
              series.set(hash, {
                ...series.get(hash),
                captions: currentLanguage,
                remember: true,
              });
              save.mutate({ series: Object.fromEntries(series) });
            }}
          >
            {t("studio.useSeries")} · {currentLanguage}
          </Button>
        )}
        <div className="caption-context">
          <strong>
            {target.title} {target.year}{" "}
            {target.season ? "S" + target.season : ""}
            {target.episode ? " E" + target.episode : ""}
            {target.end ? "–" + target.end : ""}
          </strong>
          {target.alternate && (
            <small>
              {t("studio.folderMapping")} · S{target.alternate.season}E
              {String(target.alternate.episode).padStart(2, "0")}
            </small>
          )}
          {modified && (
            <Button
              variant="outline"
              onClick={() => {
                resetResults();
                setQuery(target.title);
                setSeason(target.season?.toString() || "");
                setEpisode(target.episode?.toString() || "");
              }}
            >
              {t("studio.useFilename")}
            </Button>
          )}
        </div>
        <label className="field">
          {t("Search")}
          <input
            value={query}
            onChange={(e) => {
              resetResults();
              setQuery(e.target.value);
            }}
          />
        </label>
        <div className="actions">
          <label>
            S
            <input
              type="number"
              min={0}
              value={season}
              onChange={(e) => {
                resetResults();
                setSeason(e.target.value);
              }}
            />
          </label>
          <label>
            E
            <input
              type="number"
              min={0}
              value={episode}
              onChange={(e) => {
                resetResults();
                setEpisode(e.target.value);
              }}
            />
          </label>
          <label>
            {t("Language")}
            <input
              maxLength={5}
              value={lang}
              onChange={(e) => {
                resetResults();
                setLanguage(e.target.value);
              }}
            />
          </label>
          <Button
            disabled={
              pending ||
              !query ||
              !status.data?.some((v) => v && (!provider || provider === v))
            }
            onClick={() => void search()}
          >
            {t("Search")}
          </Button>
        </div>
        {seasonPaths.length > 1 && available && (
          <details>
            <summary>{t("studio.checkSeason")}</summary>
            <p>
              {t("studio.estimateSearch", {
                count: seasonPaths.length * 2 * sourcesToCheck.length,
              })}
            </p>
            <Button
              disabled={pending || !currentLanguage}
              onClick={() => void checkSeason()}
            >
              {t("studio.checkSeason")}
            </Button>
            {batch && <p role="status">{t("studio.seasonMatches", batch)}</p>}
          </details>
        )}
        <label className="player-option">
          <input
            type="checkbox"
            checked={!!shelf?.autoCaptionLanguage}
            disabled={
              !shelf ||
              save.isPending ||
              (!shelf.autoCaptionLanguage && (!currentLanguage || !available))
            }
            onChange={(e) =>
              save.mutate({
                autoCaptionLanguage: e.target.checked ? currentLanguage : "",
                autoCaptionSource: currentSource,
              })
            }
          />
          {t("studio.autoCaptions")}
        </label>
        <small>{t("studio.autoDisclosure")}</small>
        {shelf?.autoCaptionLanguage && (
          <p>
            {t("studio.autoCaptions")} · {shelf.autoCaptionLanguage} ·{" "}
            {shelf.autoCaptionSource || t("studio.all")}
          </p>
        )}
        {shelf?.autoCaptionLanguage &&
          (currentLanguage !== shelf.autoCaptionLanguage ||
            currentSource !== shelf.autoCaptionSource) && (
            <Button
              disabled={save.isPending || !available || !currentLanguage}
              onClick={() =>
                save.mutate({
                  autoCaptionLanguage: currentLanguage,
                  autoCaptionSource: currentSource,
                })
              }
            >
              {t("settings.apply")}
            </Button>
          )}
        {save.error && <RequestError error={save.error} />}
        {!status.data?.some(Boolean) && <small>{t("studio.key")}</small>}
        {matches?.length === 0 && <p>{t("torrent.noMatches")}</p>}
        {matches?.map((m) => {
          const { reason } = assessCaption(path, lang, m);
          const description = (
            <>
              {m.name} · {m.language} · {m.provider} {m.hi ? "SDH" : ""}{" "}
              {m.forced ? t("torrent.sidecars.forced") : ""}
            </>
          );
          const preview = (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() =>
                void run(async (signal) => {
                  setText("");
                  setName(m.name);
                  const content = await api.post<object, string>(
                    "/flow/captions/download",
                    { provider: m.provider, id: m.id },
                    signal,
                  );
                  if (!signal.aborted) setText(content);
                })
              }
            >
              {t("studio.sample")}
            </Button>
          );
          return reason === "captionMatch" ? (
            <div className="caption-context" key={m.provider + m.id}>
              <strong>{t("studio.captionMatch")}</strong>
              <span>{description}</span>
              {preview}
            </div>
          ) : (
            <details className="caption-caution" key={m.provider + m.id}>
              <summary>
                {t("studio." + reason)} · {description}
              </summary>
              {preview}
            </details>
          );
        })}
      </details>
      {pending && (
        <>
          <progress />
          <Button
            onClick={() => {
              request.current?.abort();
              setPending(false);
            }}
          >
            {t("Cancel")}
          </Button>
        </>
      )}
      {!!(error || status.error) && (
        <RequestError error={error || status.error} />
      )}
      {text && (
        <>
          {shelf && onStored && (
            <Button
              disabled={choose.isPending || pending}
              onClick={() => storeTrack(false)}
            >
              {t("studio.saveCaption")}
            </Button>
          )}
          <pre className="caption-preview">{text.slice(0, 450)}</pre>
          <div className="actions">
            <Button
              onClick={() => {
                onImport(
                  URL.createObjectURL(new Blob([text], { type: "text/vtt" })),
                );
              }}
            >
              {t("settings.apply")}
            </Button>
            <Button
              onClick={() => {
                const a = document.createElement("a");
                a.href = URL.createObjectURL(
                  new Blob([text], { type: "text/vtt" }),
                );
                a.download = "captions.vtt";
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 30000);
              }}
            >
              {t("studio.download")}
            </Button>
          </div>
        </>
      )}
    </details>
  );
}
