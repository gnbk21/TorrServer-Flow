import { useRef, useState, useMemo, lazy, Suspense, useEffect } from "react";
import { isTorrentHash } from "../lib/torrentLink";
import { Link, Navigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { flowApi } from "../api/flow";
import { torrentsApi } from "../api/torrents";
import { viewedApi } from "../api/viewed";
import { useProfile } from "../hooks/profile";
import { formatDuration, parseEpisodeInfo } from "../lib/format";
import { api } from "../api/client";
import { searchPosters } from "../api/tmdb";
import { integrationsApi } from "../api/integrations";
import {
  mediaEpisode,
  artworkQuery,
  orderedVideos,
  presentation,
  resumeTarget,
} from "../lib/episodes";
import { Button } from "../components/common/Button";
import { PlaybackLinks } from "../components/common/PlaybackLinks";
import { Loading, RequestError } from "../components/common/RequestState";
import "../theme/cinema.css";
const Player = lazy(() => import("../components/torrent/ProfilePlayer"));
const Files = lazy(() =>
  import("../components/torrent/TorrentFilesDialog").then((m) => ({
    default: m.TorrentFilesDialog,
  })),
);
const preference = "flow.tvmaze.enabled";
function enabled() {
  try {
    return localStorage.getItem(preference) === "yes";
  } catch {
    return false;
  }
}
async function fetchArt(name: string, signal: AbortSignal) {
  const response = await fetch(
    "https://api.tvmaze.com/singlesearch/shows?q=" + encodeURIComponent(name),
    { credentials: "omit", referrerPolicy: "no-referrer", signal },
  );
  if (!response.ok) throw new Error("No artwork");
  const item = await response.json();
  if (
    !/^https:\/\/static\.tvmaze\.com\/uploads\/images\//.test(
      item?.image?.original,
    ) ||
    !Number.isSafeInteger(item.id) ||
    typeof item.name !== "string"
  )
    throw new Error("Missing poster");
  return {
    url: String(item.image.original),
    credit: "https://www.tvmaze.com/shows/" + item.id,
    name: item.name as string,
  };
}
export default function Series({ tv = false }: { tv?: boolean }) {
  const { hash = "" } = useParams();
  if (!isTorrentHash(hash))
    return <Navigate replace to={tv ? "/tv" : "/torrents"} />;
  return <SeriesContent key={hash} hash={hash} tv={tv} />;
}
function SeriesContent({ hash, tv }: { hash: string; tv: boolean }) {
  const { t, i18n } = useTranslation();
  const client = useQueryClient();
  const { shelf, login } = useProfile();
  const info = useQuery({
    queryKey: ["torrent", hash],
    queryFn: ({ signal }) => torrentsApi.get(hash, signal),
    refetchInterval: (q) =>
      !q.state.data?.file_stats?.length && !q.state.error ? 4000 : false,
  });
  const viewed = useQuery({
    queryKey: ["viewed", hash],
    queryFn: ({ signal }) => viewedApi.list(hash, signal),
  });
  const data = info.data;
  const files = useMemo(() => orderedVideos(data?.file_stats || []), [data]);
  const { main, extras, kind } = useMemo(() => presentation(files), [files]);
  const marks = useMemo(
    () => new Map(viewed.data?.map((item) => [item.file_index, item])),
    [viewed.data],
  );
  const target = useMemo(
    () => resumeTarget(main, viewed.data ?? []),
    [main, viewed.data],
  );
  const [file, setFile] = useState<number>();
  const [query, setQuery] = useState("");
  const [playing, setPlaying] = useState<{
    url: string;
    id: number;
    start: number;
    followUp?: boolean;
  }>();
  const [selected, setSelected] = useState<number>();
  const [art, setArt] = useState(enabled);
  const [filmArt, setFilmArt] = useState(() => {
    try {
      return localStorage.getItem("flow.tmdb.enabled") === "yes";
    } catch {
      return false;
    }
  });
  const consent = kind === "series" ? art : filmArt;
  const [failed, setFailed] = useState("");
  const [limit, setLimit] = useState(36);
  const title = data?.title || data?.name || "";
  const search = artworkQuery(title);
  const artwork = useQuery({
    queryKey: ["series-art", kind, search, i18n.language],
    enabled:
      consent &&
      !!search &&
      !!main.length &&
      kind !== "collection" &&
      !data?.poster,
    queryFn: async ({ signal }) => {
      if (kind === "series") return fetchArt(search, signal);
      const config = await integrationsApi.getTMDB(signal);
      if (!config.APIKey) throw new Error("TMDB");
      const [url] = await searchPosters(
        config,
        search,
        i18n.language,
        signal,
        true,
      );
      if (!url) throw new Error("No match");
      return { url, credit: "https://www.themoviedb.org/", name: search };
    },
    retry: false,
    staleTime: 3600000,
    gcTime: 900000,
    refetchOnWindowFocus: false,
  });
  const url = data?.poster || (consent ? artwork.data?.url : undefined);
  const poster = failed !== url ? url : undefined;
  const picked = files.find((v) => v.id === selected) || target;
  const current = files.find((v) => v.id === playing?.id);
  const [nextFailed, setNextFailed] = useState(false);
  const nextRequest = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => nextRequest.current?.abort(), []);
  function adjacent(delta: number) {
    if (!current || kind !== "series" || !main.includes(current)) return;
    const target = main[main.indexOf(current) + delta];
    if (!target) return;
    return async () => {
      if (nextRequest.current) return;
      const controller = new AbortController();
      nextRequest.current = controller;
      setNextFailed(false);
      try {
        const grant = await flowApi.playbackLink(
          hash,
          target.id,
          controller.signal,
          shelf?.subtitles[hash + ":" + target.id] || undefined,
          "player",
          true,
        );
        if (controller.signal.aborted) return;
        setSelected(target.id);
        setPlaying({
          url: grant.path,
          id: target.id,
          start: marks.get(target.id)?.completed
            ? 0
            : marks.get(target.id)?.timecode || 0,
          followUp: true,
        });
      } catch {
        if (!controller.signal.aborted) setNextFailed(true);
      } finally {
        nextRequest.current = undefined;
      }
    };
  }
  const mark = picked ? marks.get(picked.id) : undefined;
  const position = mark?.completed ? 0 : mark?.timecode || 0;
  const [season, setSeason] = useState("");
  const entries = useMemo(
    () => main.map((f) => ({ f, ep: mediaEpisode(f.path) })),
    [main],
  );
  const seasons = [
    ...new Set(entries.map((v) => v.ep.season).filter((v) => v != null)),
  ];
  const [hide, setHide] = useState(false);
  const [confirm, setConfirm] = useState<boolean>();
  const [notice, setNotice] = useState("");
  const seasonRows = entries.filter(
    (v) => !season || String(v.ep.season) === season,
  );
  const pending = seasonRows.find((v) => !marks.get(v.f.id)?.completed);
  const batch = useMutation({
    mutationFn: (completed: boolean) =>
      api.post("/flow/profile/completion", {
        hash,
        indices: seasonRows.map((v) => v.f.id),
        completed,
      }),
    onSuccess: async (_, completed) => {
      setNotice(t(completed ? "studio.completed" : "studio.unwatched"));
      setConfirm(undefined);
      setSelected(undefined);
      await Promise.all([
        viewed.refetch(),
        ...["recent", "library"].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      ]);
    },
  });
  const filtered = entries.filter(
    ({ f, ep }) =>
      (!hide || !marks.get(f.id)?.completed) &&
      (!season || String(ep.season) === season) &&
      (!query ||
        f.path.toLowerCase().includes(query.toLowerCase()) ||
        (+query >= Number(ep.episode) &&
          +query <= Number(ep.endEpisode ?? ep.episode))),
  );
  useEffect(() => {
    if (tv && picked)
      document.querySelector<HTMLElement>(".cinema-controls button")?.focus();
  }, [tv, picked]);
  const memory = "flow.browse." + (login || "local") + "." + hash;
  const restored = useRef(false);
  useEffect(() => {
    if (
      login === undefined ||
      !main.length ||
      viewed.isPending ||
      tv ||
      restored.current
    )
      return;
    restored.current = true;
    try {
      const state = JSON.parse(sessionStorage.getItem(memory) || "null");
      if (
        !state ||
        !main.some((v) => v.id === state.id) ||
        state.target !== target?.id ||
        state.at !== (target && marks.get(target.id)?.position_updated_at)
      )
        return;
      setSelected(state.id);
      setSeason(String(state.season || ""));
      setLimit(Math.min(main.length, Math.max(36, Number(state.limit) || 36)));
      requestAnimationFrame(() => window.scrollTo(0, Number(state.y) || 0));
    } catch {
      /* Private browsing */
    }
  }, [login, memory, main, marks, target, tv, viewed.isPending]);
  useEffect(() => {
    if (login === undefined || tv || !picked || viewed.isPending) return;
    function store() {
      try {
        sessionStorage.setItem(
          memory,
          JSON.stringify({
            id: picked?.id,
            target: target?.id,
            at: target && marks.get(target.id)?.position_updated_at,
            season,
            limit,
            y: window.scrollY,
          }),
        );
      } catch {
        /* Storage unavailable */
      }
    }
    window.addEventListener("pagehide", store);
    return () => {
      window.removeEventListener("pagehide", store);
      store();
    };
  }, [
    login,
    memory,
    tv,
    picked,
    season,
    limit,
    target,
    marks,
    viewed.isPending,
  ]);
  const pick = (id: number) => {
    setSelected(id);
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(
        ".cinema-controls button,.cinema-controls a",
      );
      el?.focus();
      el?.scrollIntoView({ block: "center" });
    });
  };
  if (info.error)
    return <RequestError error={info.error} retry={() => info.refetch()} />;
  if (!data) return <Loading />;
  return (
    <div className="series-page">
      <Link to={tv ? "/tv" : "/torrents"}>← {t("studio.library")}</Link>
      <section className="cinema-hero">
        {poster && (
          <img
            className="cinema-backdrop"
            src={poster}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setFailed(poster)}
          />
        )}
        <div className="cinema-art">
          {poster ? (
            <img src={poster} alt="" referrerPolicy="no-referrer" />
          ) : (
            <span aria-hidden="true">
              {(search || title).slice(0, 1).toUpperCase()}
            </span>
          )}
        </div>
        <div className="cinema-title">
          <small>
            {t("studio." + kind)} ·{" "}
            {kind === "movie" && picked
              ? picked.path.split(".").pop()?.toUpperCase()
              : t("torrent.fileCount", { count: main.length })}
          </small>
          <h1>{title}</h1>
          {artwork.data && consent && !data.poster && (
            <a href={artwork.data.credit} target="_blank" rel="noreferrer">
              {kind === "series" ? "TVmaze" : "TMDB"} · {artwork.data.name}
            </a>
          )}
          {picked && (kind !== "movie" || picked !== main[0]) && (
            <p>{picked.path.split(/[\\/]/).pop()}</p>
          )}
          {position > 0 && (
            <strong>
              {formatDuration(position)}
              {mark?.duration ? " / " + formatDuration(mark.duration) : ""}
            </strong>
          )}
          {position > 0 && !!mark?.duration && (
            <progress
              className="watch-progress"
              value={position}
              max={mark.duration}
              aria-label={t("recent.position")}
            />
          )}
        </div>
      </section>
      {viewed.error && (
        <RequestError error={viewed.error} retry={() => viewed.refetch()} />
      )}
      <div className="cinema-controls">
        {poster && (
          <div className="art-tint" aria-hidden="true">
            <img src={poster} referrerPolicy="no-referrer" alt="" />
          </div>
        )}
        {picked && !viewed.isPending && (
          <PlaybackLinks
            prepareSelected
            key={picked.id}
            url={torrentsApi.getStreamUrl(hash, picked.id)}
            title={picked.path.split(/[\\/]/).pop()}
            primaryLabel={
              position
                ? t("studio.resume")
                : mark?.completed
                  ? t("studio.restart")
                  : t("studio.play")
            }
            startSeconds={position}
            subtitleIndex={
              shelf?.subtitles[hash + ":" + picked.id] || undefined
            }
            onInternal={(url) =>
              setPlaying({ url, id: picked.id, start: position })
            }
          />
        )}
        <Button variant="outline" onClick={() => setFile(picked?.id ?? 0)}>
          {t("Actions")}
        </Button>
      </div>
      {!data.poster && search && main.length > 0 && kind !== "collection" && (
        <details className="art-options">
          <summary>{t("studio.artwork")}</summary>
          <label className="player-option">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => {
                const checked = e.currentTarget.checked;
                if (kind === "series") setArt(checked);
                else setFilmArt(checked);
                try {
                  localStorage.setItem(
                    kind === "series" ? preference : "flow.tmdb.enabled",
                    checked ? "yes" : "no",
                  );
                } catch {
                  /*Memory only*/
                }
              }}
            />
            {t(kind === "series" ? "studio.artHint" : "studio.filmArt")} “
            {search}”
          </label>
          {consent && artwork.isError && (
            <p role="status">{t("search.empty")}</p>
          )}
        </details>
      )}
      {extras.length > 0 && (
        <details className="art-options">
          <summary>
            {t("studio.extras")} · {extras.length}
          </summary>
          <div className="cinema-episodes">
            {extras.map((v) => (
              <button key={v.id} onClick={() => pick(v.id)}>
                {v.path.split(/[\\/]/).pop()}
              </button>
            ))}
          </div>
        </details>
      )}
      {main.length > 1 && (
        <>
          <div className="episode-tools">
            <label className="field">
              {t("Search")}
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLimit(36);
                }}
              />
            </label>
            {seasons.length > 0 && (
              <label className="field">
                {t("studio.season")}
                <select
                  value={season}
                  onChange={(e) => {
                    setConfirm(undefined);
                    setSeason(e.target.value);
                    setLimit(36);
                  }}
                >
                  <option value="">{t("studio.all")}</option>
                  {seasons.map((v) => (
                    <option key={v} value={v}>
                      S{v}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="actions season-actions">
            <Button aria-pressed={hide} onClick={() => setHide(!hide)}>
              {t("studio.unwatched")}
            </Button>
            {pending && (
              <Button onClick={() => pick(pending.f.id)}>
                {t("studio.jump")}
              </Button>
            )}
            {kind === "series" && seasonRows.length > 0 && (
              <details onToggle={() => setConfirm(undefined)}>
                <summary>
                  {t("studio.season")} · {season || t("studio.all")} (
                  {seasonRows.length})
                </summary>
                {confirm === undefined ? (
                  <div className="actions">
                    {[true, false].map((v) => (
                      <Button key={String(v)} onClick={() => setConfirm(v)}>
                        {t(v ? "studio.markAll" : "studio.resetAll")}
                      </Button>
                    ))}
                  </div>
                ) : (
                  <div className="actions">
                    <Button
                      variant="danger"
                      disabled={batch.isPending}
                      onClick={() => batch.mutate(confirm)}
                    >
                      {t(confirm ? "studio.markAll" : "studio.resetAll")} ·{" "}
                      {seasonRows.length}
                    </Button>
                    <Button onClick={() => setConfirm(undefined)}>
                      {t("Cancel")}
                    </Button>
                  </div>
                )}
                {notice && <p role="status">{notice}</p>}
                {batch.error && <p role="alert">{t("status.requestFailed")}</p>}
              </details>
            )}
          </div>
          <div className="cinema-episodes">
            {filtered.slice(0, limit).map(({ f, ep }) => (
              <button
                key={f.id}
                aria-pressed={picked?.id === f.id}
                onClick={() => pick(f.id)}
              >
                <strong>
                  {(kind === "series" && ep.code) || "▶"}{" "}
                  {marks.get(f.id)?.completed ? "✓" : ""}
                </strong>
                <span>{ep.displayTitle}</span>
                {marks.get(f.id)?.timecode &&
                marks.get(f.id)?.duration &&
                !marks.get(f.id)?.completed ? (
                  <progress
                    aria-label={t("recent.position")}
                    className="watch-progress"
                    value={marks.get(f.id)?.timecode}
                    max={marks.get(f.id)?.duration}
                  />
                ) : null}
                {!marks.get(f.id)?.completed && !!marks.get(f.id)?.timecode && (
                  <small className="position-chip">
                    ▶ {formatDuration(marks.get(f.id)!.timecode!)}
                  </small>
                )}
              </button>
            ))}
          </div>
          {!filtered.length && (
            <p>
              {files.length ? t("search.empty") : t("torrent.waitMetadata")}
            </p>
          )}
          {filtered.length > limit && (
            <Button onClick={() => setLimit(limit + 36)}>
              {t("torrent.moreFiles")}
            </Button>
          )}
        </>
      )}
      {!files.length && <p>{t("torrent.waitMetadata")}</p>}
      <Suspense fallback={<Loading />}>
        {file !== undefined && (
          <Files
            torrent={data}
            isOpen
            focusFileIndex={file || undefined}
            onClose={() => setFile(undefined)}
          />
        )}
        {current && playing && (
          <Player
            key={current.id}
            next={adjacent(1)}
            previous={adjacent(-1)}
            followUp={playing.followUp}
            navigationFailed={nextFailed}
            title={parseEpisodeInfo(current.path).displayTitle}
            url={playing.url}
            path={current.path}
            index={current.id}
            hash={hash}
            startSeconds={playing.start}
            onClose={() => {
              nextRequest.current?.abort();
              setNextFailed(false);
              setPlaying(undefined);
              void viewed.refetch();
            }}
          />
        )}
      </Suspense>
    </div>
  );
}
