import { it, expect, vi, afterEach } from "vitest";
import { api } from "../api/client";
import {
  autoMatch,
  conflictsWithEnglish,
  likelyEnglish,
  captionTarget,
  onlineCaption,
  assessCaption,
  searchCaptions,
} from "./autoCaptions";
const match = (name: string, language = "English") => ({
  name,
  language,
  id: "track1",
  forced: false,
  hi: false,
  provider: "subdl",
});
it("checks provider release labels independently of filenames", () => {
  const file = "Night.S01E02.mkv";
  for (const release of [
    "Night_S01E02_Dub_SDH",
    "Night_S01E02_Signs_only",
    "Night.S01E03",
    "Night.S02",
    "Night_S01E02_Commentary",
  ]) {
    expect(
      autoMatch(file, "en", [{ ...match("Night.S01E02.srt"), release }]),
    ).toBeUndefined();
  }
  expect(
    autoMatch(file, "en", [
      { ...match("Night.S01E02.srt"), release: "Night_S01E02_SDH", hi: true },
    ]),
  ).toBeDefined();
});
it("keeps dates in film titles separate from the release year", () => {
  expect(captionTarget("1917.2019.mkv")).toMatchObject({
    title: "1917",
    year: "2019",
  });
  expect(
    autoMatch("1917.2019.mkv", "en", [match("1917.2019.srt")]),
  ).toBeDefined();
  expect(
    autoMatch("1917.2019.mkv", "en", [match("1917.2025.srt")]),
  ).toBeUndefined();
  expect(
    autoMatch("Blade.Runner.2049.2017.mkv", "en", [
      match("Blade.Runner.2017.srt"),
    ]),
  ).toBeUndefined();
});
it("requires the same edition, episode span and unique member", () => {
  const path = "Dune.2021.Extended.mkv";
  expect(
    autoMatch(path, "en", [match("Dune.2021.Theatrical")]),
  ).toBeUndefined();
  expect(autoMatch(path, "en", [match("Dune.2021.Extended")])).toBeDefined();
  expect(
    autoMatch("Series 057-058.mkv", "en", [match("Series 057-058.srt")]),
  ).toBeDefined();
  const en = match("North.S01E02");
  expect(
    autoMatch("North.S01E02.mkv", "en", [en, { ...en, id: "b" }]),
  ).toBeUndefined();
  expect(
    autoMatch("North.S01E02.mkv", "en", [match("North.S01E02.Commentary")]),
  ).toBeUndefined();
  expect(conflictsWithEnglish("WEBVTT\\nДобро пожаловать домой")).toBe(true);
  expect(conflictsWithEnglish("WEBVTT\\nWelcome home")).toBe(false);
});
it("only accepts a substantial English sample from an unlabeled track", () => {
  expect(
    likelyEnglish(
      "WEBVTT\n\nWhat are you going to do? Where are they going? They have the book that you know about. They have the book.",
    ),
  ).toBe(true);
  expect(likelyEnglish("WEBVTT\n\nWhere are you?")).toBe(false);
  expect(likelyEnglish("WEBVTT\n\nГде же вы? Что случилось?")).toBe(false);
});
afterEach(() => {
  vi.restoreAllMocks();
});
it("uses a numbered folder range without confusing a sequel with the original", async () => {
  const path =
    "NARUTO Shippuuden RAW HDTV/15# Arc [321-348]/NARUTO Shippuuden 321 RAW.mp4";
  const wrong = match("Naruto.S02.English.Dub.SDH.CC.-.Ryanswan", "EN");
  const right = match("Naruto.Shippuden.S15E01.HDTV", "en");
  const target = captionTarget(path);
  expect(target).toMatchObject({
    title: "NARUTO Shippuuden",
    episode: 321,
    season: undefined,
    alternate: { season: 15, episode: 1 },
  });
  expect(assessCaption(path, "en", wrong).reason).toBe("captionTitle");
  expect(
    autoMatch(path, "en", [
      wrong,
      match("Naruto.Shippuden.S15E02"),
      match("Naruto.Shippuden.321", "ru"),
      match("Naruto.Shippuden.321.English.Dub"),
    ]),
  ).toBeUndefined();
  expect(autoMatch(path, "en", [right])).toEqual(right);
  expect(
    autoMatch(path, "en", [match("Naruto Shippūden - 321")]),
  ).toBeDefined();
  const post = vi
    .spyOn(api, "post")
    .mockResolvedValueOnce([wrong])
    .mockResolvedValueOnce([{ ...right, id: "track2" }]);
  const rows = await searchCaptions(
    path,
    "subdl",
    "en",
    new AbortController().signal,
  );
  expect(post.mock.calls[1]?.[1]).toMatchObject({
    season: 15,
    episode: 1,
    title: "NARUTO Shippuden",
    language: "en",
  });
  expect(autoMatch(path, "en", rows)?.id).toBe("track2");
  expect(
    captionTarget("Show/04# Arc [106-138]/Show 110.mp4").alternate,
  ).toEqual({ season: 4, episode: 5 });
  expect(
    captionTarget("Show/04# Arc [106-138]/Show 210.mp4").alternate,
  ).toBeUndefined();
});
it("selects the English archive member by season and absolute number, preserving dub warnings", async () => {
  const path =
    "NARUTO Shippuuden RAW HDTV/15# Arc [321-348]/NARUTO Shippuuden 321 RAW.mp4";
  const dub = {
    ...match("Naruto Shippuden - S15E321.English[SDH].ass"),
    release: "Naruto.Shippuden.S15.English.Dub.SDH.CC",
    hi: true,
  };
  const correct = {
    ...match("Naruto Shippuden S15E321 Reinforcements Arrive.srt", "EN"),
    id: "zip:pack:321",
  };
  const other = {
    ...match("Naruto Shippuden S15E322 Madara Uchiha.srt"),
    id: "zip:pack:322",
  };
  expect(assessCaption(path, "en", dub).reason).toBe("captionDub");
  expect(
    autoMatch(path, "en", [dub, other, match("Naruto Shippuden S14E321.srt")]),
  ).toBeUndefined();
  vi.spyOn(api, "post")
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([dub, other, correct]);
  const rows = await searchCaptions(
    path,
    "subdl",
    "en",
    new AbortController().signal,
  );
  expect(rows).toHaveLength(2);
  expect(autoMatch(path, "en", rows)).toEqual(correct);
  expect(
    autoMatch(path.replace("321 RAW", "322 RAW"), "en", [other, correct]),
  ).toBe(other);
});
it("recognizes films, seasons in folders and combined episodes", () => {
  expect(captionTarget("Dune.2021.1080p.BluRay.mkv")).toMatchObject({
    title: "Dune",
    year: "2021",
  });
  expect(captionTarget("Example Show/Season 2/S02E07.mkv")).toMatchObject({
    title: "Example Show",
    season: 2,
    episode: 7,
  });
  expect(
    autoMatch("Series 057-058.mkv", "en", [match("Series 057")]),
  ).toBeUndefined();
});
it("avoids wrong seasons, wrong cuts, languages and uncertain matches", () => {
  const path = "North.S02E03.WEB-DL.1080p.mkv";
  const exact = match("North.S02E03.WEB-DL.1080p.srt", "eng");
  const wrong = [
    match("South.S02E03"),
    match("North.S02E03", "ru"),
    match("North.S01E03"),
    match("North.S02E04"),
    { ...exact, forced: true },
  ];
  expect(autoMatch(path, "en", wrong)).toBeUndefined();
  expect(
    autoMatch(path, "en", [...wrong, match("North.S02E03.BluRay"), exact]),
  ).toBe(exact);
  expect(
    autoMatch("Dune.2021.mkv", "en", [match("Dune.1984")]),
  ).toBeUndefined();
  expect(
    autoMatch("Dune.mkv", "en", [match("Dune.1984"), match("Dune.2021")]),
  ).toBeUndefined();
  expect(
    autoMatch("Dune.2021.mkv", "en", [
      match("Dune.2021.A"),
      match("Dune.2021.B"),
    ]),
  ).toBeUndefined();
});
it("uses a configured fallback and sends no parent folder or media URL", async () => {
  const post = vi
    .spyOn(api, "post")
    .mockResolvedValueOnce({ configured: true })
    .mockResolvedValueOnce({ configured: true })
    .mockRejectedValueOnce(new Error("quota"))
    .mockResolvedValueOnce([match("North.S01E05")])
    .mockResolvedValueOnce("WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHi");
  const result = await onlineCaption(
    "private/North.S01E05.mkv",
    "en",
    "",
    new AbortController().signal,
  );
  expect(result?.name).toBe("North.S01E05");
  expect(post.mock.calls[3]?.[1]).toEqual({
    provider: "opensubtitles",
    title: "North",
    language: "en",
    season: 1,
    episode: 5,
  });
  expect(post.mock.calls[4]?.[1]).toEqual({
    provider: "opensubtitles",
    id: "track1",
  });
});

it("scores caption text independently of tags and malformed previous cues", () => {
  const words = "the you and what that this your with not are have they there where going was when would";
  expect(likelyEnglish("WEBVTT\n<" + words + ">")).toBe(false);
  expect(likelyEnglish("WEBVTT\n<i\n" + words)).toBe(true);
  expect(conflictsWithEnglish("WEBVTT\n<noise\nПример строки на другом языке")).toBe(true);
});
