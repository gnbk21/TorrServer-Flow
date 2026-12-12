import { expect, it } from "vitest";
import { resumeTarget, orderedVideos, artworkQuery } from "./episodes";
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
it("removes release markers before a consented title lookup", () => {
  expect(artworkQuery("[Fansub] NARUTO Shippuuden RAW HDTV")).toBe(
    "NARUTO Shippuuden",
  );
});
