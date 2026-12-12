import type { subtitlesApi } from "../api/subtitles";
export type SeriesTracks = { audio?: string; captions?: string };
type Tracks = Awaited<ReturnType<typeof subtitlesApi.list>>["tracks"];
const aliases: Record<string, string> = {
  eng: "en",
  rus: "ru",
  jpn: "ja",
  ukr: "uk",
  fra: "fr",
  fre: "fr",
  spa: "es",
  deu: "de",
  ger: "de",
  ita: "it",
  zho: "zh",
  chi: "zh",
  ron: "ro",
  rum: "ro",
  bul: "bg",
  kor: "ko",
  por: "pt",
};
export function trackLanguage(value?: string) {
  const code = value?.trim().toLowerCase().split(/[-_]/)[0];
  if (
    !code ||
    !/^[a-z]{2,3}$/.test(code) ||
    ["und", "mul", "zxx"].includes(code)
  )
    return undefined;
  return aliases[code] ?? code;
}
export function preferredSubtitle(tracks: Tracks, language?: string) {
  const wanted = trackLanguage(language);
  if (!wanted) return;
  const options = tracks.filter(
    (item) =>
      item.match !== "ambiguous" &&
      !item.forced &&
      item.size <= 4 * 1024 * 1024 &&
      trackLanguage(item.language) === wanted,
  );
  const rank = (item: Tracks[number]) =>
    (item.match === "exact" ? 2 : 0) + (item.hearing_impaired ? 0 : 1);
  return options.sort((a, b) => rank(b) - rank(a))[0]?.file_index;
}
export function preferredAudio(
  tracks: { Index: number; Language?: string }[],
  language?: string,
) {
  const wanted = trackLanguage(language);
  if (!wanted) return -1;
  return (
    tracks.find((item) => trackLanguage(item.Language) === wanted)?.Index ?? -1
  );
}
