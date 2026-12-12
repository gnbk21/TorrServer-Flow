import type { ViewedItem } from "../api/viewed";
import type { TorrentFile } from "../types/torrent";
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
export function resumeTarget(files: TorrentFile[], viewed: ViewedItem[]) {
  const ids = new Set(files.map((v) => v.id));
  const history = viewed
    .filter(
      (row) =>
        ids.has(row.file_index) && (row.completed || (row.timecode ?? 0) > 0),
    )
    .sort((a, b) =>
      (b.position_updated_at || "").localeCompare(a.position_updated_at || ""),
    );
  const last = history[0];
  if (!last) return files[0];
  const index = files.findIndex((v) => v.id === last.file_index);
  if (!last.completed) return files[index];
  const completed = new Set(
    history.filter((v) => v.completed).map((v) => v.file_index),
  );
  return (
    files.slice(index + 1).find((v) => !completed.has(v.id)) ??
    files.find((v) => !completed.has(v.id)) ??
    files[0]
  );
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
