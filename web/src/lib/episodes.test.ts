import { expect, it } from "vitest";
import {
  presentation,
  adjacentEpisode,
  resumeTarget,
  orderedVideos,
  artworkQuery,
} from "./episodes";
const files = orderedVideos(
  [
    "Episode 100.mkv",
    "Episode 2.mkv",
    "sample.mp4",
    "Episode 10.mkv",
    "Episode 2.srt",
  ].map((path, id) => ({ id: id + 1, path, length: 222 })),
);
it("uses the newest personal position and skips completed episodes", () => {
  expect(files.map((f) => f.id)).toEqual([2, 4, 1]);
  const latest = {
    hash: "series",
    file_index: 2,
    timecode: 93,
    position_updated_at: "2026-12-12",
  };
  const older = {
    hash: "series",
    file_index: 4,
    timecode: 60,
    position_updated_at: "2026-12-10",
  };
  expect(resumeTarget(files, [older, latest])?.id).toBe(2);
  expect(resumeTarget(files, [{ ...latest, completed: true }, older])?.id).toBe(
    4,
  );
  expect(
    resumeTarget(files, [
      { ...latest, completed: true },
      { ...older, completed: true },
    ])?.id,
  ).toBe(1);
  expect(resumeTarget(files, [])?.id).toBe(2);
});
it("prefers a bookmark to a queued episode, and never wraps at the end", () => {
  const seen = { file_index: 1, hash: "x", completed: true };
  expect(resumeTarget(files, [seen])?.id).toBe(1);
  expect(resumeTarget(files, [seen], [4])?.id).toBe(4);
  expect(
    resumeTarget(files, [seen, { file_index: 2, hash: "x", timecode: 52 }], [4])
      ?.id,
  ).toBe(2);
});
it("autoplays only an unambiguous adjacent episode in the same season", () => {
  const eps = ["Show.S01E01-02.mkv", "Show.S01E03.mkv", "Show.S02E01.mkv"].map(
    (path, id) => ({ path, id, length: 23 }),
  );
  expect(adjacentEpisode(eps, eps[0]!, 1)?.id).toBe(1);
  expect(adjacentEpisode(eps, eps[1]!, 1)).toBeUndefined();
  expect(
    adjacentEpisode([...eps, { ...eps[1]!, id: 5 }], eps[0]!, 1),
  ).toBeUndefined();
});
it("removes release markers before a consented title lookup", () => {
  expect(artworkQuery("[Fansub] NARUTO Shippuuden RAW HDTV")).toBe(
    "NARUTO Shippuuden",
  );
});

function library(...paths: string[]) {
  return presentation(
    orderedVideos(paths.map((path, i) => ({ path, id: i + 1, length: 4096 }))),
  );
}
it("keeps the feature ahead of trailers, extras and samples", () => {
  const film = library(
    "Extras/Trailer.mp4",
    "Film (2025) 2160p.mkv",
    "Film.sample.mkv",
    "Extras/Interview.webm",
  );
  expect(film.kind).toBe("movie");
  expect(film.main.map((v) => v.id)).toEqual([2]);
  expect(film.extras).toHaveLength(2);
});
it("does not auto-advance through unrelated movies or mixed libraries", () => {
  expect(library("Rome 1960.mkv", "Sky 2024 4K.mkv").kind).toBe("collection");
  expect(library("Pilot S01E01.mkv", "Film 2021.mkv").kind).toBe("collection");
  expect(library("300 (2006).mkv").kind).toBe("movie");
});
it("orders folder and tagged episodes numerically across seasons", () => {
  const show = library(
    "Season 2/04 - Coast.mp4",
    "Season 1/10 - Home.mp4",
    "S01E02.mkv",
    "Show S01E03-E04.mp4",
    "Extras/Interview.mp4",
  );
  expect(show.kind).toBe("series");
  expect(show.main.map((v) => v.id)).toEqual([3, 4, 2, 1]);
});
