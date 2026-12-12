import { useRef, useState, useMemo, lazy, Suspense, useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { flowApi } from "../api/flow";
import { torrentsApi } from "../api/torrents";
import { viewedApi } from "../api/viewed";
import { useProfile } from "../hooks/profile";
import { formatDuration, parseEpisodeInfo } from "../lib/format";
import { artworkQuery, orderedVideos, resumeTarget } from "../lib/episodes";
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
  return <SeriesContent key={hash} hash={hash} tv={tv} />;
}
function SeriesContent({ hash, tv }: { hash: string; tv: boolean }) {
  const { t } = useTranslation();
  const { shelf } = useProfile();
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
  const marks = useMemo(
    () => new Map(viewed.data?.map((item) => [item.file_index, item])),
    [viewed.data],
  );
  const target = useMemo(
    () => resumeTarget(files, viewed.data ?? []),
    [files, viewed.data],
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
  const [failed, setFailed] = useState("");
  const [limit, setLimit] = useState(36);
  const title = data?.title || data?.name || "";
  const search = artworkQuery(title);
  const artwork = useQuery({
    queryKey: ["series-art", search],
    enabled: art && !!search && !data?.poster,
    queryFn: ({ signal }) => fetchArt(search, signal),
    retry: false,
    staleTime: 3600000,
    gcTime: 900000,
    refetchOnWindowFocus: false,
  });
  const url = data?.poster || (art ? artwork.data?.url : undefined);
  const poster = failed !== url ? url : undefined;
  const picked = files.find((v) => v.id === selected) || target;
  const current = files.find((v) => v.id === playing?.id);
  const [nextFailed, setNextFailed] = useState(false);
  const nextRequest = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => nextRequest.current?.abort(), []);
  function adjacent(delta: number) {
    if (!current) return;
    const target = files[files.indexOf(current) + delta];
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
        );
        if (controller.signal.aborted) return;
        setSelected(target.id);
        setPlaying({
          url: grant.path,
          id: target.id,
          start: 0,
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
    () => files.map((f) => ({ f, ep: parseEpisodeInfo(f.path) })),
    [files],
  );
  const seasons = [
    ...new Set(entries.map((v) => v.ep.season).filter((v) => v != null)),
  ];
  const filtered = entries.filter(
    ({ f, ep }) =>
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
            FLOW · {t("torrent.fileCount", { count: files.length })}
          </small>
          <h1>{title}</h1>
          {artwork.data && art && !data.poster && (
            <a href={artwork.data.credit} target="_blank" rel="noreferrer">
              TVmaze · {artwork.data.name}
            </a>
          )}
          {picked && <p>{picked.path.split(/[\\/]/).pop()}</p>}
          {position > 0 && <strong>{formatDuration(position)}</strong>}
        </div>
      </section>
      {viewed.error && (
        <RequestError error={viewed.error} retry={() => viewed.refetch()} />
      )}
      <div className="cinema-controls">
        {picked && !viewed.isPending && (
          <PlaybackLinks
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
      {!data.poster && search && (
        <details className="art-options">
          <summary>{t("studio.artwork")}</summary>
          <label className="player-option">
            <input
              type="checkbox"
              checked={art}
              onChange={(e) => {
                const checked = e.currentTarget.checked;
                setArt(checked);
                try {
                  localStorage.setItem(preference, checked ? "yes" : "no");
                } catch {
                  /*Memory only*/
                }
              }}
            />
            {t("studio.artHint")} “{search}”
          </label>
          {art && artwork.isError && <p role="status">{t("search.empty")}</p>}
        </details>
      )}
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
      <div className="cinema-episodes">
        {filtered.slice(0, limit).map(({ f, ep }) => (
          <button
            key={f.id}
            aria-pressed={picked?.id === f.id}
            onClick={() => {
              setSelected(f.id);
              const el = document.querySelector<HTMLElement>(
                ".cinema-controls button,.cinema-controls a",
              );
              el?.focus();
              el?.scrollIntoView({ block: "center" });
            }}
          >
            <strong>
              {ep.code || "▶"} {marks.get(f.id)?.completed ? "✓" : ""}
            </strong>
            <span>{ep.displayTitle}</span>
          </button>
        ))}
      </div>
      {!filtered.length && (
        <p>{files.length ? t("search.empty") : t("torrent.waitMetadata")}</p>
      )}
      {filtered.length > limit && (
        <Button onClick={() => setLimit(limit + 36)}>
          {t("torrent.moreFiles")}
        </Button>
      )}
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
