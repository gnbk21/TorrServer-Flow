import { Diagnostics } from "../components/flow/diagnosticsModule";
import { Organizer, type Filters } from "../components/torrent/Organizer";
import { useProfile } from "../hooks/profile";
import { torrentMagnet } from "../lib/torrentLink";
import {
  useCallback,
  useState,
  useEffect,
  useMemo,
  useRef,
  lazy,
  Suspense,
} from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  useLibraryPage,
  useActive,
  useActiveTorrent,
  refreshLibrary,
} from "../hooks/queries";
import { usePreference, isString, isPage } from "../hooks/preferences";
import { useLibraryScroll } from "../hooks/libraryScroll";
import {
  loadLibraryExport,
  formatLibraryExport,
  type LibraryExportFormat,
} from "../lib/libraryExport";
import { torrentsApi } from "../api/torrents";
import type { Torrent } from "../types/torrent";
import {
  TorrentCard,
  type TorrentCardProps,
} from "../components/torrent/TorrentCard";
import { AddTorrentModal } from "../components/torrent/AddTorrentModal";
import { TorrentFilesDialog } from "../components/torrent/TorrentFilesDialog";
import { Button } from "../components/common/Button";
import { Modal } from "../components/common/Modal";
import { Loading, RequestError } from "../components/common/RequestState";
import { copyText } from "../lib/clipboard";
import { useFlow } from "../hooks/queries";
const PosterSearch = lazy(() =>
  import("../components/torrent/PosterSearch").then((m) => ({
    default: m.PosterSearch,
  })),
);

function DiagnosticsView({
  torrent,
  onClose,
}: {
  torrent: Torrent;
  onClose: () => void;
}) {
  const status = useFlow(torrent.hash);
  return (
    <Suspense fallback={<Loading />}>
      {status.error && <RequestError error={status.error} />}
      <Diagnostics
        isOpen
        onClose={onClose}
        status={status.data}
        torrentTitle={torrent.title}
      />
    </Suspense>
  );
}
const selectNoActivityData = () => null;
function LiveTorrentCard(props: TorrentCardProps) {
  const live = useActiveTorrent(props.torrent.hash).data;
  const torrent = live
    ? {
        ...props.torrent,
        ...live.torrent,
        // The active projection only includes files with a playback session.
        file_stats: props.torrent.file_stats,
        poster: props.torrent.poster || live.torrent.poster,
        flow_playback: (live.status.sessions || [])
          .filter((session) => session.active_readers > 0)
          .map((session) => ({
            file_index: session.file_index,
            buffer_seconds:
              session.playback_consumption_rate > 0
                ? session.buffer_ahead_seconds
                : null,
            sustainability:
              session.playback_consumption_rate > 0
                ? session.sustainability_ratio
                : null,
            buffer_warning: session.buffer_warning,
          })),
      }
    : props.torrent;
  return (
    <TorrentCard
      {...props}
      torrent={torrent}
      isActiveStream={(torrent.active_readers ?? 0) > 0}
    />
  );
}
export default function Torrents() {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const prepareHash = searchParams.get("prepare")?.trim() || "";
  const prepareFileRaw = searchParams.get("file");
  const prepareFileIndex =
    prepareFileRaw !== null &&
    prepareFileRaw !== "" &&
    Number.isInteger(Number(prepareFileRaw)) &&
    Number(prepareFileRaw) >= 0
      ? Number(prepareFileRaw)
      : undefined;
  const [filter, setFilter] = usePreference("library.filter", "", isString);
  const [category, setCategory] = usePreference(
    "library.category",
    "",
    isString,
  );
  const [sort, setSort] = usePreference(
    "library.sort",
    "recent",
    (v): v is string =>
      typeof v === "string" && ["recent", "title", "size"].includes(v),
  );
  const [page, setPage] = usePreference("library.page", 1, isPage);
  const [density, setDensity] = usePreference(
    "library.density",
    17,
    (v): v is number => typeof v === "number" && v >= 14 && v <= 24,
  );
  const [mode, setMode] = usePreference(
    "library.mode",
    "cards",
    (v): v is string => v === "cards" || v === "list" || v === "posters",
  );
  const [search, setSearch] = useState(filter);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(filter), 250);
    return () => clearTimeout(timer);
  }, [filter]);
  const { shelf, save } = useProfile();
  const [selected, setSelected] = useState<string[]>([]);
  const [extra, setExtra] = useState<Filters>({
    scope: "",
    extension: "",
    resolution: "",
  });
  const [ordered, setOrdered] = useState(false);
  const order = ordered ? sort : shelf?.sort || sort;
  const query = useLibraryPage({
    q: search,
    category,
    sort: order,
    page,
    limit: 50,
    ...extra,
  });
  const apply = (
    v: Partial<Filters> & { q?: string; sort?: string; category?: string },
  ) => {
    if (v.q !== undefined) setFilter(v.q);
    if (v.sort) {
      setOrdered(true);
      setSort(v.sort);
    }
    if (v.category !== undefined) setCategory(v.category);
    setExtra((old) => ({
      scope: v.scope ?? old.scope,
      resolution: v.resolution ?? old.resolution,
      extension: v.extension ?? old.extension,
    }));
    setPage(1);
  };
  const activity = useActive(selectNoActivityData);
  useLibraryScroll(!!query.data);
  const [add, setAdd] = useState(false);
  const [files, setFiles] = useState<Torrent>();
  const [diagnostic, setDiagnostic] = useState<Torrent>();
  const [edit, setEdit] = useState<Torrent>();
  const [editOpener, setEditOpener] = useState<HTMLElement | null>(null);
  const editRequest = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    const cancelHidden = () => {
      if (document.hidden) editRequest.current?.abort();
    };
    document.addEventListener("visibilitychange", cancelHidden);
    return () => {
      document.removeEventListener("visibilitychange", cancelHidden);
      editRequest.current?.abort();
    };
  }, []);
  const [error, setError] = useState<unknown>();
  const [manual, setManual] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const pages = Math.max(1, Math.ceil((query.data?.total || 0) / 50));
  const currentPage = query.data?.page || page;
  const visibleRows = useMemo(
    () => query.data?.items || [],
    [query.data?.items],
  );
  useEffect(() => {
    if (!prepareHash) return;
    setDiagnostic(undefined);
    const matched = visibleRows.find((row) => row.hash === prepareHash);
    if (matched) {
      setFiles(matched);
      return;
    }
    const request = new AbortController();
    void torrentsApi
      .get(prepareHash, request.signal)
      .then((detail) => {
        if (!request.signal.aborted) setFiles(detail);
      })
      .catch((e) => {
        if (!(e instanceof DOMException && e.name === "AbortError"))
          setError(e);
      });
    return () => request.abort();
  }, [prepareHash, visibleRows]);
  const act = useCallback(
    async (key: string, fn: () => Promise<unknown>, refresh = true) => {
      setError(undefined);
      setBusy((previous) => new Set(previous).add(key));
      try {
        await fn();
        if (refresh) await refreshLibrary();
      } catch (e) {
        if (!(e instanceof DOMException && e.name === "AbortError"))
          setError(e);
      } finally {
        setBusy((previous) => {
          const next = new Set(previous);
          next.delete(key);
          return next;
        });
      }
    },
    [],
  );
  const copy = useCallback(
    (value: string) =>
      act(
        "clipboard",
        async () => {
          setManual("");
          setNotice("");
          try {
            await copyText(value);
            setNotice(t("torrent.copied"));
          } catch {
            setManual(value);
          }
        },
        false,
      ),
    [act, t],
  );
  // Preserve the cards while typing, opening diagnostics or editing metadata.
  const renderedRows = useMemo(
    () =>
      visibleRows.map((row) => (
        <div key={row.hash} className="library-row">
          {shelf && (
            <label className="select-item">
              <input
                type="checkbox"
                checked={selected.includes(row.hash)}
                onChange={(e) =>
                  setSelected(
                    e.target.checked
                      ? [...selected, row.hash]
                      : selected.filter((v) => v !== row.hash),
                  )
                }
              />
              {shelf.favorites.includes(row.hash) ? "★ " : ""}
              {t("studio.select")}
            </label>
          )}
          <LiveTorrentCard
            busy={busy.has(row.hash)}
            compact={mode === "list"}
            key={row.hash}
            torrent={row}
            isActiveStream={(row.active_readers ?? 0) > 0}
            onOpenFiles={() => setFiles(row)}
            onOpenDiagnostics={() => setDiagnostic(row)}
            onEdit={() => {
              // Fetching detail disables the row's buttons and can blur the
              // focused opener before the asynchronous dialog is mounted.
              setEditOpener(
                document.activeElement instanceof HTMLElement
                  ? document.activeElement
                  : null,
              );
              editRequest.current?.abort();
              const request = new AbortController();
              editRequest.current = request;
              void act(
                row.hash,
                async () => {
                  const detail = await torrentsApi.get(
                    row.hash,
                    request.signal,
                  );
                  if (!request.signal.aborted) setEdit(detail);
                },
                false,
              );
            }}
            onDelete={() =>
              void act(row.hash, () => torrentsApi.remove(row.hash))
            }
            onDropCache={() =>
              void act(row.hash, () => torrentsApi.drop(row.hash))
            }
            onCopyMagnet={() => copy(torrentMagnet(row.hash))}
            onCopyPlaylist={() => copy(torrentsApi.getPlaylistUrl(row.hash))}
          />
        </div>
      )),
    [act, copy, busy, visibleRows, mode, selected, shelf, t],
  );
  const exportData = async (format: LibraryExportFormat) => {
    const body = formatLibraryExport(await loadLibraryExport(), format);
    const url = URL.createObjectURL(
      new Blob([body], {
        type: format === "json" ? "application/json" : "text/plain",
      }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `flow-library.${format === "json" ? "json" : "txt"}`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="space-y-5">
      <div className="actions">
        <h1 className="text-2xl font-semibold mr-auto">
          {t("studio.library")}
        </h1>
        <Button variant="primary" onClick={() => setAdd(true)}>
          {t("Add")}
        </Button>
        <details>
          <summary>{t("ExportLibrary")}</summary>
          <p className="text-sm text-slate-400 max-w-xl">
            {t("torrent.exportPrivacy")}
          </p>
          <div className="actions">
            {(["json", "magnets", "torrs"] as const).map((format) => (
              <Button
                disabled={busy.has("export")}
                key={format}
                onClick={() =>
                  void act("export", () => exportData(format), false)
                }
              >
                {format}
              </Button>
            ))}
          </div>
        </details>
      </div>
      <label className="field">
        {t("Search")}
        <input
          value={filter}
          maxLength={256}
          onChange={(e) => {
            setFilter(e.target.value);
            setPage(1);
          }}
        />
      </label>
      <button
        className="toggle-filters flow-button flow-button-tonal px-5 min-h-11"
        aria-expanded={expanded || !!selected.length}
        onClick={() => setExpanded(!expanded)}
      >
        {t("studio.filter")} · {t("studio.organize")}
      </button>
      <div
        className="library-options space-y-3"
        data-open={expanded || !!selected.length}
      >
        <Organizer
          filters={{ ...extra, q: filter, category, sort: order }}
          apply={apply}
          selected={selected}
        />
        <div className="grid sm:grid-cols-3 gap-3">
          <label className="field max-w-xs">
            {t("torrent.view")}
            <select value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="posters">{t("studio.posters")}</option>
              <option value="cards">{t("torrent.cards")}</option>
              <option value="list">{t("torrent.list")}</option>
            </select>
          </label>
          <label className="field">
            {t("Category")}
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
            >
              <option value="">{t("All")}</option>
              <option value="uncategorized">{t("Uncategorized")}</option>
              {(query.data?.categories || []).map((value) => (
                <option key={value} value={`category:${value}`}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            {t("torrent.sort")}
            <select
              value={order}
              onChange={(e) => {
                setOrdered(true);
                setSort(e.target.value);
                if (shelf) save.mutate({ sort: e.target.value });
                setPage(1);
              }}
            >
              {["recent", "title", "size"].map((value) => (
                <option key={value} value={value}>
                  {t(`torrent.${value}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>{" "}
      {query.isPending && <Loading />}
      {query.error && (
        <RequestError
          error={query.error}
          retry={() => query.refetch()}
          stale={!!query.data}
        />
      )}{" "}
      {activity.error && (
        <RequestError
          error={activity.error}
          retry={() => activity.refetch()}
          stale={!!query.data}
        />
      )}
      {!!error && <RequestError error={error} />}{" "}
      {notice && <p role="status">{notice}</p>}
      {manual && (
        <label className="field">
          {t("pairing.copyFailed")}
          <textarea
            autoFocus
            readOnly
            value={manual}
            onFocus={(e) => e.target.select()}
          />
        </label>
      )}
      {!query.isPending && !query.error && !visibleRows.length && (
        <div className="panel">
          {t(query.data?.library_total ? "torrent.noMatches" : "torrent.empty")}
        </div>
      )}
      {mode === "posters" && (
        <label className="player-option">
          {t("studio.posters")}{" "}
          <input
            type="range"
            min="14"
            max="24"
            value={density}
            onChange={(e) => setDensity(+e.target.value)}
          />
        </label>
      )}
      <div
        style={
          mode === "posters"
            ? {
                gridTemplateColumns:
                  "repeat(auto-fit,minmax(min(" + density + "rem,100%),1fr))",
              }
            : undefined
        }
        className={
          mode === "posters"
            ? "poster-grid"
            : mode === "cards"
              ? "grid xl:grid-cols-2 gap-4"
              : "space-y-3"
        }
      >
        {renderedRows}
      </div>
      {pages > 1 && (
        <nav className="actions" aria-label={t("torrent.pagination")}>
          <Button
            disabled={currentPage === 1}
            onClick={() => setPage(currentPage - 1)}
          >
            {t("torrent.previousPage")}
          </Button>
          <span role="status">
            {t("torrent.pageCount", { page: currentPage, pages })}
          </span>
          <Button
            disabled={currentPage === pages}
            onClick={() => setPage(currentPage + 1)}
          >
            {t("torrent.nextPage")}
          </Button>
        </nav>
      )}
      {add && (
        <AddTorrentModal
          isOpen
          onClose={() => setAdd(false)}
          onSuccess={() => void refreshLibrary()}
        />
      )}{" "}
      {files && (
        <TorrentFilesDialog
          isOpen
          torrent={files}
          focusFileIndex={
            files.hash === prepareHash ? prepareFileIndex : undefined
          }
          onClose={() => {
            setFiles(undefined);
            if (prepareHash) {
              const next = new URLSearchParams(searchParams);
              next.delete("prepare");
              next.delete("file");
              setSearchParams(next, { replace: true });
            }
          }}
        />
      )}{" "}
      {diagnostic && (
        <DiagnosticsView
          torrent={diagnostic}
          onClose={() => setDiagnostic(undefined)}
        />
      )}
      {edit && (
        <Modal
          isOpen
          onClose={() => {
            setEdit(undefined);
            setEditOpener(null);
          }}
          returnFocus={editOpener}
          title={t("torrent.edit")}
        >
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void act(edit.hash, async () => {
                await torrentsApi.set({
                  hash: edit.hash,
                  title: edit.title,
                  poster: edit.poster,
                  category: edit.category,
                  data: edit.data,
                });
                setEdit(undefined);
                setEditOpener(null);
              });
            }}
          >
            {(["title", "poster", "category"] as const).map((key) => (
              <label className="field" key={key}>
                {t(`torrent.${key}`)}
                <input
                  value={edit[key] || ""}
                  onChange={(e) => setEdit({ ...edit, [key]: e.target.value })}
                />
              </label>
            ))}
            <Suspense fallback={null}>
              <PosterSearch
                title={edit.title}
                onSelect={(poster) => setEdit({ ...edit, poster })}
              />
            </Suspense>
            <Button type="submit" disabled={busy.has(edit.hash)}>
              {t("Save")}
            </Button>
          </form>
        </Modal>
      )}
    </div>
  );
}
