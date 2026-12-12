import { useState, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { api, apiClient } from "../../api/client";
import { useProfile } from "../../hooks/profile";
import { parseEpisodeInfo } from "../../lib/format";
import { Button } from "../common/Button";
import { RequestError } from "../common/RequestState";
import { SubtitlePicker } from "./SubtitlePicker";

type Match = {
  name: string;
  language: string;
  id: string;
  forced: boolean;
  hi: boolean;
  provider: string;
};
const providers = ["subdl", "opensubtitles"];
function rank(match: Match, name: string, language: string) {
  const ep = parseEpisodeInfo(name).episode,
    candidate = parseEpisodeInfo(match.name).episode;
  const words = match.name.toLowerCase().split(/[\s._-]+/);
  return (
    (ep && candidate ? (ep === candidate ? 25 : -25) : 0) +
    words.filter((v) => v.length > 1 && name.toLowerCase().includes(v)).length +
    (match.language.toLowerCase() === language ? 10 : 0)
  );
}

export default function CaptionPanel({
  hash,
  index,
  path,
  value,
  onChange,
  onImport,
}: {
  hash: string;
  index: number;
  path: string;
  value?: number;
  onChange: (v?: number) => void;
  onImport: (url: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const { shelf, save } = useProfile();
  const parsed = parseEpisodeInfo(path);
  const year = /\b(?:19|20)\d{2}\b/.exec(parsed.displayTitle)?.[0];
  const title = parsed.displayTitle
    .replace(/^\[[^\]]+\]\s*/, "")
    .replace(/\.[^.]+$/, "")
    .replace(/[._]/g, " ")
    .replace(
      /\b(s\d+e\d+|\d{1,2}x\d+|\d{3}(-\d{3})?|1080p|720p|2160p|raw)\b.*/i,
      "",
    )
    .split(year || "\u0000")[0]!
    .replace(/[-\s(]+$/, "")
    .trim();
  const [query, setQuery] = useState(
    (title || path.split(/[\\/]/).at(-2) || "") + (year ? " " + year : ""),
  );
  const [episode, setEpisode] = useState(parsed.episode?.toString() || "");
  const [season, setSeason] = useState(parsed.season?.toString() || "");
  const [language, setLanguage] = useState("");
  const lang =
    language ||
    shelf?.language ||
    i18n.resolvedLanguage?.replace("ua", "uk") ||
    "en";
  const [online, setOnline] = useState(false);
  const [matches, setMatches] = useState<Match[]>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>();
  const [text, setText] = useState("");
  const [provider, setProvider] = useState("");
  const [key, setKey] = useState("");
  const request = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => request.current?.abort(), []);
  const status = useQuery({
    queryKey: ["caption-providers"],
    enabled: online,
    retry: false,
    queryFn: async ({ signal }) =>
      Promise.all(
        providers.map(async (source) => {
          const info = await api.post<object, { configured: boolean }>(
            "/flow/captions/status",
            { provider: source },
            signal,
          );
          return info.configured ? source : "";
        }),
      ),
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
  const search = () =>
    run(async (signal) => {
      setMatches(undefined);
      const sources = (status.data || []).filter(
        (v) => v && (!provider || provider === v),
      );
      const results = await Promise.allSettled(
        sources.map(async (source) => {
          const rows = await api.post<object, Match[]>(
            "/flow/captions/search",
            {
              provider: source,
              title: query,
              language: lang,
              season: Number(season),
              episode: Number(episode),
            },
            signal,
          );
          return rows.map((row) => ({ ...row, provider: source }));
        }),
      );
      if (signal.aborted) return;
      const all = results.flatMap((result) =>
        result.status === "fulfilled" ? result.value : [],
      );
      setMatches(
        all.sort(
          (a, b) =>
            rank(b, parsed.displayTitle, lang) -
            rank(a, parsed.displayTitle, lang),
        ),
      );
      const failed = results.find((v) => v.status === "rejected");
      if (failed) setError(failed.reason);
      if (shelf && lang !== shelf.language) save.mutate({ language: lang });
    });
  return (
    <details>
      <summary>{t("studio.captions")}</summary>
      <SubtitlePicker
        hash={hash}
        index={index}
        value={value}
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
        <label className="field">
          {t("Search")}
          <input value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <div className="actions">
          <label>
            S
            <input
              type="number"
              min={0}
              value={season}
              onChange={(e) => setSeason(e.target.value)}
            />
          </label>
          <label>
            E
            <input
              type="number"
              min={0}
              value={episode}
              onChange={(e) => setEpisode(e.target.value)}
            />
          </label>
          <label>
            {t("Language")}
            <input
              maxLength={5}
              value={lang}
              onChange={(e) => setLanguage(e.target.value)}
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
        {!status.data?.some(Boolean) && <small>{t("studio.key")}</small>}
        {matches?.length === 0 && <p>{t("torrent.noMatches")}</p>}
        {matches?.map((m) => (
          <Button
            key={m.provider + m.id}
            disabled={pending}
            onClick={() =>
              void run(async (signal) =>
                setText(
                  await api.post<object, string>(
                    "/flow/captions/download",
                    { provider: m.provider, id: m.id },
                    signal,
                  ),
                ),
              )
            }
          >
            {m.name} · {m.language} · {m.provider} {m.hi ? "SDH" : ""}{" "}
            {m.forced ? t("torrent.sidecars.forced") : ""}
          </Button>
        ))}
      </details>
      {pending && <progress />}
      {!!(error || status.error) && (
        <RequestError error={error || status.error} />
      )}
      {text && (
        <>
          <pre className="caption-preview">{text.slice(0, 450)}</pre>
          <Button
            onClick={() => {
              onChange(undefined);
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
        </>
      )}
    </details>
  );
}
