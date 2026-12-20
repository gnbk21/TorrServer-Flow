import { mediaEpisode, presentation, orderedVideos } from "../../lib/episodes";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { flowApi } from "../../api/flow";
import { useSettings } from "../../hooks/queries";
import { pollingDelay } from "../../api/client";
import {
  useEffect,
  useState,
  useMemo,
  lazy,
  Suspense,
  useDeferredValue,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Modal } from "../common/Modal";
import { Button } from "../common/Button";
import { PlaybackLinks } from "../common/PlaybackLinks";
import { PrepareEpisode } from "./PrepareEpisode";
import { WebSeeds } from "./WebSeeds";
import { MediaInformation } from "./MediaInformation";
import { useProfile } from "../../hooks/profile";
const CaptionPanel = lazy(() => import("./CaptionPanel"));
import { RequestError, Loading } from "../common/RequestState";
import { torrentsApi } from "../../api/torrents";
import { viewedApi } from "../../api/viewed";
import type { Torrent, TorrentFile } from "../../types/torrent";
import {
  humanizeBytes,
  parseEpisodeInfo,
  formatDuration,
} from "../../lib/format";
const CacheMap = lazy(() =>
  import("./CacheMap").then((m) => ({ default: m.CacheMap })),
);
const VideoPlayer = lazy(() => import("./ProfilePlayer"));
export interface TorrentFilesDialogProps {
  isOpen: boolean;
  onClose: () => void;
  torrent: Torrent;
  focusFileIndex?: number;
}
export function TorrentFilesDialog({
  isOpen,
  onClose,
  torrent,
  focusFileIndex,
}: TorrentFilesDialogProps) {
  const { t } = useTranslation();
  const settings = useSettings();
  const { shelf, save } = useProfile();
  const [active, setActive] = useState<number>();
  const [extras, setExtras] = useState(false);
  const [caption, setCaption] = useState<string>();
  useEffect(
    () => () => {
      if (caption) URL.revokeObjectURL(caption);
    },
    [caption],
  );
  const [cacheOpen, setCacheOpen] = useState(false);
  const [player, setPlayer] = useState<{
    url: string;
    title: string;
    hash: string;
    index: number;
    path: string;
    subtitleIndex?: number;
    startSeconds?: number;
    followUp?: boolean;
  }>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [fileFilter, setFileFilter] = useState("");
  const deferredFilter = useDeferredValue(fileFilter)
    .normalize("NFKC")
    .toLocaleLowerCase();
  const [resumeFile, setResumeFile] = useState<number>();
  const [page, setPage] = useState(0);
  const [subtitles, setSubtitles] = useState<
    Record<number, number | undefined>
  >({});
  const info = useQuery({
    queryKey: ["torrent", torrent.hash],
    queryFn: ({ signal }) => torrentsApi.get(torrent.hash, signal),
    enabled: isOpen,
    refetchInterval: (q) =>
      isOpen && !document.hidden && !q.state.data?.file_stats?.length
        ? pollingDelay(2000)
        : false,
  });
  const viewed = useQuery({
    queryKey: ["viewed", torrent.hash],
    queryFn: ({ signal }) => viewedApi.list(torrent.hash, signal),
    enabled: isOpen,
  });
  useEffect(() => {
    setError(undefined);
    setPlayer(undefined);
    setFileFilter("");
    setPage(0);
    let last = 0;
    try {
      last = Number(sessionStorage.getItem("episode:" + torrent.hash));
    } catch {
      /* Optional device preferences. */
    }
    setActive(focusFileIndex ?? (last || undefined));
    setSubtitles({});
    setResumeFile(undefined);
  }, [torrent.hash, focusFileIndex]);
  const files = useMemo(
    () => info.data?.file_stats || torrent.file_stats || [],
    [info.data?.file_stats, torrent.file_stats],
  );
  const ordered = useMemo(() => {
    const videos = orderedVideos(files);
    if (videos.length) return videos;
    const sorter = new Intl.Collator(undefined, { numeric: true });
    return files.slice().sort((a, b) => sorter.compare(a.path, b.path));
  }, [files]);
  const playable = useMemo(() => presentation(ordered), [ordered]);
  const byID = useMemo(
    () => new Map(ordered.map((file, i) => [file.id, i])),
    [ordered],
  );
  // Parse once per catalog, not on every key press and row render.
  const episodes = useMemo(
    () => new Map(files.map((file) => [file.id, mediaEpisode(file.path)])),
    [files],
  );
  const matches = useMemo(() => {
    const pool = extras ? files.filter((v) => !byID.has(v.id)) : ordered;
    if (!deferredFilter) return pool;
    if (!extras && /^\d{1,3}$/.test(deferredFilter)) {
      const episode = Number(deferredFilter);
      const exact = pool.filter((file) => {
        const parsed = episodes.get(file.id)!;
        const end = parsed.endEpisode;
        return (
          parsed.episode === episode ||
          (end && episode > Number(parsed.episode) && episode <= Number(end))
        );
      });
      if (exact.length) return exact;
    }
    return pool.filter((file) =>
      file.path.normalize("NFKC").toLocaleLowerCase().includes(deferredFilter),
    );
  }, [files, extras, ordered, byID, deferredFilter, episodes]);
  const groups = new Map<string, TorrentFile[]>();
  const selected =
    active ?? (matches.length === 1 ? matches[0]?.id : undefined);
  const selectedAt = matches.findIndex((v) => v.id === selected);
  const pageSize = 100;
  const pages = Math.ceil(matches.length / pageSize);
  const current =
    selectedAt >= 0
      ? Math.floor(selectedAt / pageSize)
      : Math.max(0, Math.min(page, pages - 1));
  const pageStart = current * pageSize;
  function changePage(value: number) {
    setActive(undefined);
    setCaption(undefined);
    setPage(value);
  }
  for (const file of matches.slice(pageStart, pageStart + pageSize)) {
    const directory = file.path.split(/[\\/]/).slice(0, -1).join("/") || "/";
    const season = episodes.get(file.id)!.season;
    const group =
      season == null
        ? directory
        : directory + " · S" + String(season).padStart(2, "0");
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(file);
  }
  function openFile(id: number) {
    setCaption(undefined);
    setActive(id);
    try {
      sessionStorage.setItem("episode:" + torrent.hash, String(id));
    } catch {
      /* Optional device preferences. */
    }
  }
  const adjacent = (direction: number) => {
    if (!player) return undefined;
    if (playable.kind !== "series") return;
    const cursor = playable.main.findIndex((v) => v.id === player.index);
    if (cursor < 0) return;
    const target = playable.main[cursor + direction];
    if (!target) return undefined;
    return async () => {
      if (busy) return;
      setBusy(true);
      try {
        const track =
          subtitles[target.id] ??
          shelf?.subtitles[torrent.hash + ":" + target.id];
        const url =
          settings.data?.Flow?.RequirePlaybackToken || track
            ? (
                await flowApi.playbackLink(
                  torrent.hash,
                  target.id,
                  undefined,
                  track || undefined,
                  "player",
                  true,
                )
              ).path
            : torrentsApi.getStreamUrl(torrent.hash, target.id);
        const progress = viewed.data?.find((v) => v.file_index === target.id);
        openFile(target.id);
        setPlayer({
          url,
          hash: torrent.hash,
          index: target.id,
          title: parseEpisodeInfo(target.path).displayTitle,
          path: target.path,
          subtitleIndex: track,
          startSeconds: progress?.completed ? 0 : progress?.timecode,
          followUp: true,
        });
        setFileFilter(target.path);
        setResumeFile(undefined);
      } catch (err) {
        setPlayer(undefined);
        setError(err);
      } finally {
        setBusy(false);
      }
    };
  };
  const toggle = async (id: number, marked: boolean) => {
    setBusy(true);
    try {
      await viewedApi.complete(torrent.hash, id, !marked);
      await viewed.refetch();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        (torrent.title !== torrent.hash && torrent.title) ||
        (info.data?.title !== torrent.hash && info.data?.title) ||
        files[0]?.path.split(/[\\/]/).find(Boolean) ||
        torrent.hash
      }
      maxWidth="4xl"
    >
      <div className="space-y-4">
        <a
          className="inline-flex min-h-11 items-center underline"
          href={torrentsApi.getPlaylistUrl(torrent.hash)}
        >
          {t("torrent.playlist")}
        </a>
        {(info.isPending || viewed.isPending) && <Loading />}
        {info.error && (
          <RequestError error={info.error} retry={() => info.refetch()} />
        )}{" "}
        {viewed.error && (
          <RequestError error={viewed.error} retry={() => viewed.refetch()} />
        )}{" "}
        {!!error && <RequestError error={error} />}
        {files.length > ordered.length && (
          <Button
            aria-pressed={extras}
            onClick={() => {
              setExtras(!extras);
              setPage(0);
              setCaption(undefined);
              setActive(undefined);
              setFileFilter("");
            }}
          >
            {extras ? t("studio.play") : t("studio.extras")} ·{" "}
            {extras ? ordered.length : files.length - ordered.length}
          </Button>
        )}
        {!!files.length && (
          <label className="field">
            {t("Search")}
            <input
              maxLength={1024}
              value={fileFilter}
              onChange={(e) => {
                setFileFilter(e.target.value);
                setCaption(undefined);
                setActive(undefined);
                setPage(0);
              }}
            />
          </label>
        )}
        {!info.isPending && !files.length && <p>{t("torrent.waitMetadata")}</p>}
        {pages > 1 && (
          <div className="episode-range">
            <Button
              disabled={!current}
              onClick={() => changePage(current - 1)}
              title={t("torrent.previousPage")}
              aria-label={t("torrent.previousPage")}
            >
              <ChevronLeft size={20} />
            </Button>
            <label className="field">
              {t("studio.range")}
              <select
                value={current}
                onChange={(e) => changePage(Number(e.target.value))}
              >
                {Array.from({ length: pages }, (_, i) => (
                  <option key={i} value={i}>
                    {i * pageSize + 1}–
                    {Math.min(matches.length, (i + 1) * pageSize)} /{" "}
                    {matches.length}
                  </option>
                ))}
              </select>
            </label>
            <Button
              aria-label={t("torrent.nextPage")}
              title={t("torrent.nextPage")}
              disabled={current + 1 >= pages}
              onClick={() => changePage(current + 1)}
            >
              <ChevronRight size={20} />
            </Button>
          </div>
        )}
        {[...groups].map(([directory, items]) => (
          <details
            key={directory}
            open={
              !!deferredFilter ||
              items.some((f) => f.id === selected) ||
              (() => {
                try {
                  return (
                    sessionStorage.getItem(torrent.hash + directory) !==
                    "closed"
                  );
                } catch {
                  return true;
                }
              })()
            }
            onToggle={(e) => {
              if (!deferredFilter)
                try {
                  sessionStorage.setItem(
                    torrent.hash + directory,
                    e.currentTarget.open ? "open" : "closed",
                  );
                } catch {
                  /*Optional preference*/
                }
            }}
            className="space-y-2"
          >
            <summary className="break-words">
              {directory} · {items.length}
            </summary>
            {items.map((file) => {
              const episode = episodes.get(file.id)!;
              const itemKey = torrent.hash + ":" + file.id;
              const chosen = subtitles[file.id] ?? shelf?.subtitles[itemKey];
              if (selected !== file.id)
                return (
                  <button
                    key={file.id}
                    className="episode-line"
                    onClick={() => openFile(file.id)}
                  >
                    <span>{episode.code || "▶"}</span>
                    <strong>{episode.displayTitle}</strong>
                    <small>{humanizeBytes(file.length)}</small>
                  </button>
                );
              const mark = viewed.data?.find((v) => v.file_index === file.id);
              const url = torrentsApi.getStreamUrl(torrent.hash, file.id);
              return (
                <article
                  key={file.id}
                  className="panel space-y-3 episode-active"
                  ref={(el) => {
                    if (
                      el &&
                      (active === file.id || matches.length === 1) &&
                      !el.dataset.focused
                    ) {
                      el.dataset.focused = "1";
                      el.scrollIntoView?.({ block: "nearest" });
                    }
                  }}
                >
                  <div className="actions">
                    <Button
                      onClick={() => {
                        setActive(undefined);
                        setCaption(undefined);
                        setFileFilter("");
                      }}
                    >
                      {t("studio.all")}
                    </Button>
                    {shelf && !extras && (
                      <Button
                        disabled={
                          save.isPending ||
                          shelf.queue.some(
                            (v) =>
                              v.hash === torrent.hash && v.index === file.id,
                          )
                        }
                        onClick={() =>
                          save.mutate({
                            queue: [
                              ...shelf.queue,
                              {
                                hash: torrent.hash,
                                index: file.id,
                                title: episode.displayTitle,
                              },
                            ],
                          })
                        }
                      >
                        + {t("studio.queue")}
                      </Button>
                    )}
                  </div>
                  <div className="flex justify-between gap-3">
                    <div className="min-w-0">
                      {episode.code && (
                        <span className="text-blue-300">{episode.code} · </span>
                      )}
                      <strong className="break-words">
                        {episode.displayTitle}
                      </strong>
                      <p className="text-sm text-slate-400 break-all">
                        {file.path} · {humanizeBytes(file.length)}
                      </p>
                    </div>
                    <Button
                      disabled={busy || !!viewed.error}
                      onClick={() => toggle(file.id, !!mark?.completed)}
                    >
                      {t(
                        mark?.completed
                          ? "recent.complete"
                          : mark?.timecode
                            ? "recent.position"
                            : mark
                              ? "recent.legacyMark"
                              : "torrent.unwatched",
                      )}
                      {mark?.timecode
                        ? ` · ${formatDuration(mark.timecode)}`
                        : ""}
                    </Button>
                  </div>
                  {!!mark?.timecode && (
                    <label className="field">
                      <span>
                        {t(
                          mark.position_source === "legacy_saved" ||
                            !mark.position_source
                            ? "recent.legacyPosition"
                            : "recent.position",
                        )}{" "}
                        · {formatDuration(mark.timecode)}
                      </span>
                      <span>
                        <input
                          type="checkbox"
                          checked={resumeFile === file.id}
                          onChange={(e) =>
                            setResumeFile(
                              e.target.checked ? file.id : undefined,
                            )
                          }
                        />{" "}
                        {t("recent.resume")}
                      </span>
                    </label>
                  )}
                  <PlaybackLinks
                    key={itemKey}
                    title={episode.displayTitle}
                    mediaPath={file.path}
                    customCaption={caption}
                    url={url}
                    startSeconds={
                      resumeFile === file.id ? mark?.timecode : undefined
                    }
                    subtitleIndex={chosen}
                    onInternal={(playbackURL) =>
                      setPlayer({
                        url: playbackURL,
                        title: episode.displayTitle,
                        hash: torrent.hash,
                        index: file.id,
                        path: file.path,
                        subtitleIndex: chosen,
                        startSeconds:
                          resumeFile === file.id ? mark?.timecode : undefined,
                      })
                    }
                  />
                  <Suspense fallback={<Loading />}>
                    <CaptionPanel
                      hash={torrent.hash}
                      index={file.id}
                      path={file.path}
                      value={caption ? undefined : chosen}
                      videos={ordered}
                      onStored={() => {
                        setCaption(undefined);
                        setSubtitles((old) => ({
                          ...old,
                          [file.id]: undefined,
                        }));
                      }}
                      onAuto={() => {
                        if (!shelf) return;
                        const next = { ...shelf.subtitles };
                        delete next[itemKey];
                        save.mutate(
                          { subtitles: next },
                          {
                            onSuccess: () => {
                              setCaption(undefined);
                              setSubtitles((old) => ({
                                ...old,
                                [file.id]: undefined,
                              }));
                            },
                          },
                        );
                      }}
                      onChange={(value) => {
                        setSubtitles((old) => ({
                          ...old,
                          [file.id]: value || 0,
                        }));
                        setCaption(undefined);
                        if (shelf)
                          save.mutate({
                            subtitles: {
                              ...shelf.subtitles,
                              [itemKey]: value || 0,
                            },
                          });
                      }}
                      onImport={(url) => {
                        setCaption(url);
                        // This temporary choice must not persist as "subtitles off".
                        setSubtitles((old) => ({ ...old, [file.id]: 0 }));
                      }}
                    />
                  </Suspense>
                  <PrepareEpisode hash={torrent.hash} index={file.id} />
                  <MediaInformation hash={torrent.hash} index={file.id} />
                </article>
              );
            })}
          </details>
        ))}
        {!!files.length && <WebSeeds hash={torrent.hash} />}
        <details onToggle={(e) => setCacheOpen(e.currentTarget.open)}>
          <summary>{t("Cache")}</summary>
          {cacheOpen && (
            <Suspense fallback={<Loading />}>
              <CacheMap hash={torrent.hash} />
            </Suspense>
          )}
        </details>
      </div>
      {player && (
        <Suspense fallback={<Loading />}>
          <VideoPlayer
            key={player.index}
            {...player}
            next={adjacent(1)}
            previous={adjacent(-1)}
            customCaption={caption}
            onClose={() => setPlayer(undefined)}
          />
        </Suspense>
      )}
    </Modal>
  );
}
