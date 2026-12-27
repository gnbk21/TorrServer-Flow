import type { ViewedItem } from "../api/viewed";
import type { TorrentFile } from "../types/torrent";
import { parseEpisodeInfo } from "./format";
export function mediaEpisode(path: string) {
  const ep = parseEpisodeInfo(path);
  if (ep.season !== undefined) return ep;
  const match = path.match(
    /(?:^|[\\/])(?:s|season|сезон)[._ -]*(\d{1,2})[\\/]/i,
  );
  const episode =
    ep.episode ?? Number(ep.displayTitle.match(/^(\d{1,3})(?:\D|$)/)?.[1]);
  if (!match || !Number.isInteger(episode)) return ep;
  const season = Number(match[1]);
  return {
    ...ep,
    isEpisode: true,
    season,
    episode,
    code:
      "S" +
      String(season).padStart(2, "0") +
      "E" +
      String(episode).padStart(2, "0"),
  };
}
const extra =
  /(?:^|[\\/. _-])(?:samples?|trailers?|featurettes?|extras?|bonus|deleted scenes|behind the scenes|interviews?|ncop|nced)(?=$|[\\/. _-])/i;
export function presentation(files: TorrentFile[]) {
  const primary = files.filter((v) => !extra.test(v.path));
  const titles = primary.length ? primary : files;
  const parsed = titles.map((f) => ({ f, ep: mediaEpisode(f.path) }));
  const shows = parsed.filter(
    ({ f, ep }) =>
      ep.isEpisode &&
      (ep.season != null ||
        /(?:^|[\s._-])(?:episode|ep|e)[\s._-]*\d/i.test(ep.displayTitle) ||
        (titles.length > 1 && !/\b(?:19|20)\d{2}\b/.test(f.path))),
  );
  const numbered = shows.some(
    ({ ep }) =>
      ep.season != null ||
      /(?:^|[\s._-])(?:episode|ep|e)[\s._-]*\d/i.test(ep.displayTitle),
  );
  const series =
    shows.length > 0 &&
    shows.length === titles.length &&
    (numbered || new Set(shows.map((v) => v.ep.episode)).size > 1);
  const kind: "series" | "movie" | "collection" = series
    ? "series"
    : titles.length === 1
      ? "movie"
      : "collection";
  const main = series
    ? shows
        .sort(
          (a, b) =>
            (a.ep.season ?? 0) - (b.ep.season ?? 0) ||
            (a.ep.episode ?? 0) - (b.ep.episode ?? 0),
        )
        .map((v) => v.f)
    : titles;
  const ids = new Set(main.map((f) => f.id));
  return { kind, main, extras: files.filter((f) => !ids.has(f.id)) };
}

export function orderedVideos(files: TorrentFile[]) {
  const collator = new Intl.Collator(undefined, { numeric: true });
  return files
    .filter(
      (f) =>
        /\.(mp4|mkv|m4v|avi|webm|mov|ts|m2ts|mpg|mpeg|flv|wmv|ogv|3gp|vob|mts)$/i.test(
          f.path,
        ) && !/(?:^|[\\/ ._-])sample(?:[\\/ ._-]|$)/i.test(f.path),
    )
    .sort((a, b) => collator.compare(a.path, b.path));
}
export function resumeTarget(
  files: TorrentFile[],
  viewed: ViewedItem[],
  queue: number[] = [],
) {
  const ids = new Set(files.map((v) => v.id));
  const history = viewed
    .filter(
      (row) =>
        ids.has(row.file_index) && (row.completed || (row.timecode ?? 0) > 0),
    )
    .sort(
      (a, b) =>
        (Date.parse(b.position_updated_at || "") || 0) -
          (Date.parse(a.position_updated_at || "") || 0) ||
        b.file_index - a.file_index,
    );
  const active = history.find((v) => !v.completed);
  if (active) return files.find((v) => v.id === active.file_index);
  const last = history[0];
  const completed = new Set(
    history.filter((v) => v.completed).map((v) => v.file_index),
  );
  const queued = queue.find((id) => ids.has(id) && !completed.has(id));
  if (queued !== undefined) return files.find((v) => v.id === queued);
  if (!last) return files[0];
  const index = files.findIndex((v) => v.id === last.file_index);
  // At the end, keep Restart on the title just watched. Never wrap.
  return (
    files.slice(index + 1).find((v) => !completed.has(v.id)) ?? files[index]
  );
}
export function adjacentEpisode(
  files: TorrentFile[],
  current: TorrentFile,
  delta: number,
) {
  const from = mediaEpisode(current.path);
  if (from.episode == null || Math.abs(delta) !== 1) return;
  const next = files[files.indexOf(current) + delta];
  if (!next) return;
  const to = mediaEpisode(next.path);
  if (to.episode == null || to.season !== from.season) return;
  if (
    delta > 0
      ? to.episode !== (from.endEpisode ?? from.episode) + 1
      : from.episode !== (to.endEpisode ?? to.episode) + 1
  )
    return;
  const matches = files.filter((f) => {
    const ep = mediaEpisode(f.path);
    return (
      ep.season === to.season &&
      (ep.episode === to.episode || ep.episode === from.episode)
    );
  });
  return matches.length === 2 ? next : undefined;
}
export function artworkQuery(name: string) {
  return name
    .replace(/\[[^\]]+\]/g, " ")
    .replace(/[._]/g, " ")
    .replace(
      /\b(?:s\d+(?:e\d+)?|season|raw|hdtv|bluray|web[- ]?dl|\d{3,4}p|x26[45])\b.*/i,
      "",
    )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 96);
}
