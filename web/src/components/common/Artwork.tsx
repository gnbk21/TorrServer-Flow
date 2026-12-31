import { Clapperboard, Layers, Tv } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { artworkQuery } from "../../lib/episodes";
import type { Torrent } from "../../types/torrent";

type Item = Pick<Torrent, "hash" | "title" | "poster" | "name" | "category">;
type Kind = "series" | "movie" | "collection";
const pref = (kind: Kind) =>
  kind === "series" ? "flow.tvmaze.enabled" : "flow.tmdb.enabled";
const changed = "flow-artwork-change";
function subscribe(fn: () => void) {
  window.addEventListener(changed, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(changed, fn);
    window.removeEventListener("storage", fn);
  };
}
const memory = new Map<string, boolean>();
function allowed(kind: Kind) {
  if (kind === "collection") return false;
  try {
    return localStorage.getItem(pref(kind)) === "yes";
  } catch {
    return memory.get(pref(kind)) === true;
  }
}
const kindKey = "flow.artwork.kinds";
function remembered() {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(kindKey) || "{}");
    if (v && typeof v === "object" && !Array.isArray(v))
      return v as Record<string, unknown>;
  } catch {
    /* optional */
  }
  return {};
}
function infer(row: Item): Kind {
  const prior = remembered()[row.hash];
  if (prior === "series" || prior === "movie" || prior === "collection")
    return prior;
  if (/^(tv|series|serial|anime)$/i.test(row.category || "")) return "series";
  if (/^(movie|movies|film)$/i.test(row.category || "")) return "movie";
  const title = (row.title || row.name || "").replace(/[._]/g, " ");
  if (/\b(s\d{1,3}(e\d+)?|season|episode|hdtv)\b|сезон/i.test(title))
    return "series";
  if (/\b(?:19|20)\d{2}\b/.test(title)) return "movie";
  return "collection";
}
export function useArtwork(
  row: Item,
  kind: Kind,
  visible: boolean,
  details = false,
) {
  const { i18n } = useTranslation();
  const consent = useSyncExternalStore(subscribe, () => allowed(kind));
  const search = artworkQuery(row.title || row.name || "");
  const [failed, markFailed] = useState<string[]>([]);
  const setFailed = (url: string) =>
    markFailed((old) => [...old.slice(-3), url]);
  const saved =
    row.poster && !failed.includes(row.poster) ? row.poster : undefined;
  const need =
    consent &&
    visible &&
    !!search &&
    !/^[a-f0-9]{40,64}$/i.test(search) &&
    !saved;
  useEffect(() => {
    if (!details || !visible || !row.hash || !consent) return;
    const records = new Map(Object.entries(remembered()));
    if (records.get(row.hash) === kind) return;
    records.set(row.hash, kind);
    try {
      localStorage.setItem(
        kindKey,
        JSON.stringify(Object.fromEntries([...records].slice(-512))),
      );
    } catch {
      /* unavailable */
    }
  }, [details, visible, row.hash, kind, consent]);
  const artwork = useQuery({
    queryKey: ["series-art", kind, search, i18n.language],
    enabled: need,
    queryFn: async ({ signal }) => {
      const { resolveArtwork } = await import("../../lib/resolveArtwork");
      signal.throwIfAborted();
      return resolveArtwork(kind, search, i18n.language, signal);
    },
    retry: false,
    staleTime: 3600000,
    gcTime: 900000,
    refetchOnWindowFocus: false,
  });
  const art = need ? artwork.data : undefined;
  const url =
    saved ||
    (!details &&
      art?.thumbnail &&
      !failed.includes(art.thumbnail) &&
      art.thumbnail) ||
    art?.url;
  function setConsent(value: boolean) {
    memory.set(pref(kind), value);
    try {
      localStorage.setItem(pref(kind), value ? "yes" : "no");
    } catch {
      /* in memory */
    }
    window.dispatchEvent(new Event(changed));
  }
  return {
    consent,
    setConsent,
    search,
    artwork,
    poster: url && !failed.includes(url) ? url : undefined,
    setFailed,
    art,
  };
}

export function Artwork({
  item,
  className,
  empty = false,
}: {
  item: Item;
  className?: string;
  empty?: boolean;
}) {
  const [node, setNode] = useState<HTMLSpanElement | null>(null);
  const [visible, setVisible] = useState(
    () => typeof IntersectionObserver === "undefined",
  );
  useEffect(() => {
    if (visible || !node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setVisible(true);
      },
      { rootMargin: "120px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [node, visible]);
  const kind = infer(item);
  const { poster, setFailed, art } = useArtwork(item, kind, visible);
  if (!poster) {
    const Symbol =
      kind === "series" ? Tv : kind === "movie" ? Clapperboard : Layers;
    const variation =
      (Number.parseInt(item.hash?.slice(-4) ?? "", 16) || 0) % 4;
    return (
      <span
        ref={setNode}
        aria-hidden="true"
        className={className}
        data-cover={empty ? undefined : variation}
      >
        {!empty && <Symbol size="45%" strokeWidth={1.65} />}
      </span>
    );
  }
  return (
    <img
      src={poster}
      onError={() => setFailed(poster)}
      alt=""
      className={className}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      title={
        art
          ? (kind === "series" ? "TVmaze" : "TMDB") + " · " + art.name
          : undefined
      }
    />
  );
}
