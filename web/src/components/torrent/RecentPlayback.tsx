import { Artwork } from "../common/Artwork";
import { useState, lazy, Suspense } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ApiError, pollingDelay } from "../../api/client";
import { recentApi } from "../../api/recent";
import { torrentsApi } from "../../api/torrents";
import { correct, validIdentity } from "../../api/continuity";
import { viewedApi } from "../../api/viewed";
import { useVisibilityGate } from "../../hooks/queries";
import { formatDuration } from "../../lib/format";
import { Button } from "../common/Button";
import { Loading, RequestError } from "../common/RequestState";
const PlaybackLinks = lazy(() =>
  import("../common/PlaybackLinks").then((m) => ({ default: m.PlaybackLinks })),
);
const Modal = lazy(() =>
  import("../common/Modal").then((module) => ({ default: module.Modal })),
);
const Player = lazy(() => import("./ProfilePlayer"));
export function RecentPlayback() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const visible = useVisibilityGate(["recent"]);
  const recent = useQuery({
    queryKey: ["recent"],
    queryFn: ({ signal }) => recentApi.get(signal),
    enabled: visible,
    retry: false,
    refetchInterval: visible ? pollingDelay(15000) : false,
  });
  const [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  const [player, setPlayer] = useState<{
    url: string;
    hash: string;
    index: number;
    path: string;
    title: string;
    startSeconds?: number;
  }>();
  const [all, setAll] = useState(false);
  const [restart, setRestart] = useState<string>();
  const seen = new Set<string>();
  const [limit, setLimit] = useState(10);
  const mutate = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(undefined);
    try {
      await work();
      await Promise.all(
        ["recent", "viewed", "library"].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      );
      setConfirm(false);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  const unsupported =
    recent.error instanceof ApiError && recent.error.status === 404;
  return (
    <section className="panel recent-playback space-y-4">
      <h2 className="text-xl">
        {t(
          recent.data?.items.some(
            (row) => row.viewed?.timecode && !row.viewed.completed,
          )
            ? "studio.continue"
            : "recent.title",
        )}
      </h2>
      {recent.data?.items.length ? (
        <details className="text-sm">
          <summary>{t("torrent.compatibility.title")}</summary>
          {t("recent.hint")} {t("recent.handoff")}
        </details>
      ) : null}
      {recent.isPending && <Loading />}
      {unsupported && <p role="status">{t("recent.unavailable")}</p>}
      {recent.error && !unsupported && (
        <RequestError error={recent.error} retry={() => recent.refetch()} />
      )}
      {!!error && <RequestError error={error} />}
      {recent.data && !recent.data.enabled && <p>{t("recent.disabled")}</p>}
      {recent.data?.enabled && !recent.data.items.length && (
        <p>{t("recent.empty")}</p>
      )}
      {recent.data?.items
        .slice()
        .sort(
          (a, b) =>
            Number(!!b.viewed?.timecode && !b.viewed.completed) -
            Number(!!a.viewed?.timecode && !a.viewed.completed),
        )
        .filter((row) => {
          if (all) return true;
          if (seen.has(row.hash)) return false;
          seen.add(row.hash);
          return true;
        })
        .slice(0, limit)
        .map((row) => {
          const key = `${row.hash}:${row.file_index}`;
          const saved = row.viewed?.completed ? 0 : row.viewed?.timecode || 0;
          const position = restart === key ? 0 : saved;
          return (
            <article key={key} className="panel space-y-3 continue-item">
              <Artwork item={row} empty />
              <h3 className="font-semibold break-words">
                <a href={"#/series/" + row.hash}>{row.title} →</a>
              </h3>
              <p title={row.file_path} className="text-sm break-all">
                {row.file_path.split(/[\\/]/).pop()}
              </p>
              <p>
                {t("recent.opened")}:{" "}
                {new Date(row.last_opened_at).toLocaleString()}
              </p>
              {saved > 0 && (
                <p>
                  {t(
                    row.viewed?.position_source === "legacy_saved" ||
                      !row.viewed?.position_source
                      ? "recent.legacyPosition"
                      : "recent.position",
                  )}
                  : {formatDuration(saved)}
                  {row.viewed?.position_updated_at
                    ? ` · ${new Date(row.viewed.position_updated_at).toLocaleString()}`
                    : ""}
                </p>
              )}
              {saved > 0 && !!row.viewed?.duration && (
                <progress
                  className="watch-progress"
                  value={saved}
                  max={row.viewed.duration}
                  aria-label={t("recent.position")}
                />
              )}
              {row.viewed?.completed !== undefined && (
                <p>
                  {t(
                    row.viewed.completed
                      ? "recent.complete"
                      : "recent.notComplete",
                  )}
                </p>
              )}
              <Suspense fallback={<Loading />}>
                <PlaybackLinks
                  primaryLabel={
                    position
                      ? t("studio.resume") + " · " + formatDuration(position)
                      : undefined
                  }
                  title={row.file_path.split(/[\\/]/).pop()}
                  url={torrentsApi.getStreamUrl(row.hash, row.file_index)}
                  mediaPath={row.file_path}
                  startSeconds={position || undefined}
                  onInternal={(url) =>
                    setPlayer({
                      url,
                      hash: row.hash,
                      index: row.file_index,
                      path: row.file_path,
                      title: row.title,
                      startSeconds: position,
                    })
                  }
                />
              </Suspense>
              {saved > 0 && (
                <Button
                  variant="ghost"
                  aria-pressed={restart === key}
                  onClick={() => setRestart(restart === key ? undefined : key)}
                >
                  {t(restart === key ? "recent.resume" : "studio.restart")}
                </Button>
              )}
              <details>
                <summary>{t("Actions")}</summary>
                <div className="actions">
                  {validIdentity(row.hash) &&
                    (["restart", "clear", "rewatch", "undo"] as const).map(
                      (action) => (
                        <Button
                          key={action}
                          disabled={busy || recent.data?.read_only}
                          onClick={() =>
                            void mutate(() =>
                              correct(row.hash, row.file_index, action),
                            )
                          }
                        >
                          {t(("sync." + action) as "sync.restart")}
                        </Button>
                      ),
                    )}
                  <Button
                    disabled={busy || recent.data?.read_only}
                    onClick={() =>
                      void mutate(() =>
                        viewedApi.complete(
                          row.hash,
                          row.file_index,
                          !row.viewed?.completed,
                        ),
                      )
                    }
                  >
                    {t(
                      row.viewed?.completed
                        ? "recent.uncomplete"
                        : "recent.markComplete",
                    )}
                  </Button>
                  <Button
                    disabled={busy || recent.data?.read_only}
                    onClick={() =>
                      void mutate(() =>
                        recentApi.remove(row.hash, row.file_index),
                      )
                    }
                  >
                    {t("Delete")}
                  </Button>
                </div>
              </details>
            </article>
          );
        })}
      {!!recent.data?.items.length &&
        new Set(recent.data.items.map((row) => row.hash)).size <
          recent.data.items.length && (
          <Button aria-pressed={all} onClick={() => setAll(!all)}>
            {t(all ? "studio.series" : "studio.all")}
          </Button>
        )}
      {recent.data && (all ? recent.data.items.length : seen.size) > limit && (
        <Button onClick={() => setLimit((value) => value + 10)}>
          {t("torrent.moreFiles")} ({recent.data.items.length - limit})
        </Button>
      )}
      {!!recent.data?.items.length && (
        <Button
          disabled={busy || recent.data.read_only}
          onClick={() => setConfirm(true)}
        >
          {t("recent.clear")}
        </Button>
      )}
      {confirm && (
        <Suspense fallback={<Loading />}>
          <Modal
            isOpen
            onClose={() => setConfirm(false)}
            title={t("recent.clear")}
          >
            <p>{t("recent.clearHint")}</p>
            <div className="actions">
              <Button
                disabled={busy}
                variant="danger"
                onClick={() => void mutate(recentApi.clear)}
              >
                {t("recent.clear")}
              </Button>
              <Button onClick={() => setConfirm(false)}>{t("Cancel")}</Button>
            </div>
          </Modal>
        </Suspense>
      )}
      {player && (
        <Suspense fallback={<Loading />}>
          <Player {...player} onClose={() => setPlayer(undefined)} />
        </Suspense>
      )}
    </section>
  );
}
