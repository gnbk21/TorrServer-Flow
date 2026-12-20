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
    preferredSubtitle([track, { ...track, file_index: 22 }], "en"),
  ).toBeUndefined();
  expect(
    preferredSubtitle([{ ...track, path: "show.english.dub.srt" }], "en"),
  ).toBeUndefined();
  expect(
    preferredSubtitle(
      [{ ...track, file_index: 12, match: "episode" }, track],
      "en-US",
    ),
  ).toBe(10);
  expect(preferredSubtitle([track])).toBeUndefined();
});

it("remembers the group across episodes even when the tracks change", () => {
  const other = { ...track, path: "Other/show.srt" };
  const group = {
    ...track,
    file_index: 57,
    path: "Subs/Team A/show.srt",
    match: "episode" as const,
  };
  expect(preferredSubtitle([other, group], "en", "team a")).toBe(57);
  expect(
    preferredSubtitle([other, { ...group, forced: true }], "en", "team a"),
  ).toBe(10);
});
