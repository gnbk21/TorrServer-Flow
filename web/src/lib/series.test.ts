import { it, expect } from "vitest";
import { preferredAudio, preferredSubtitle, trackLanguage } from "./series";
const track = {
  file_index: 10,
  path: "episode.srt",
  size: 2048,
  language: "eng",
  forced: false,
  hearing_impaired: false,
  match: "exact" as const,
  format: "srt" as const,
};
it("matches a new audio order by language without assuming a numeric index", () => {
  expect(
    preferredAudio(
      [
        { Index: 4, Language: "eng" },
        { Index: 6, Language: "jpn" },
      ],
      "ja",
    ),
  ).toBe(6);
  expect(preferredAudio([{ Index: 0, Language: "rus" }], "ja")).toBe(-1);
  expect(trackLanguage("und")).toBeUndefined();
});
it("only selects safe and unambiguous captions of the preferred language", () => {
  expect(
    preferredSubtitle(
      [
        { ...track, forced: true },
        { ...track, match: "ambiguous" },
        { ...track, size: 5000000 },
      ],
      "en",
    ),
  ).toBeUndefined();
  expect(preferredSubtitle([track], "ru")).toBeUndefined();
  expect(
    preferredSubtitle(
      [{ ...track, file_index: 12, match: "episode" }, track],
      "en-US",
    ),
  ).toBe(10);
  expect(preferredSubtitle([track])).toBeUndefined();
});
