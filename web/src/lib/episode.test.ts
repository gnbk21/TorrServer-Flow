import { expect, it } from "vitest";
import { parseEpisodeInfo } from "./format";
it.each([
  "Show 057-058.mkv",
  "Show Episode 057-058 RAW.mp4",
  "Show S01E057-E058.mkv",
])("keeps both episode numbers in %s", (name) => {
  expect(parseEpisodeInfo(name)).toMatchObject({ episode: 57, endEpisode: 58 });
});
it("keeps the episode distinct from the year and resolution", () => {
  expect(parseEpisodeInfo("Show (2025) S02E03 - 1080p.mkv")).toMatchObject({
    season: 2,
    episode: 3,
  });
  expect(parseEpisodeInfo("Show (2025) 1080p.mkv").isEpisode).toBe(false);
});
