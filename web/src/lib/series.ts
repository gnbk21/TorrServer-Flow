import type { subtitlesApi } from "../api/subtitles";
export type SeriesTracks = {
  remember?: boolean;
  audio?: string;
  captions?: string;
  group?: string;
  openingStart?: number;
  openingEnd?: number;
  credits?: number;
};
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
export function subtitleGroup(path?: string) {
  if (!path) return;
  const segments = path.replace(/\\/g, "/").split("/");
  const file = segments.pop() || "";
  const folder = segments.pop();
  const group = file.match(/\[([^\]]{2,60})\]/)?.[1] || folder;
  return (
    group
      ?.normalize("NFKC")
      .toLowerCase()
      .replace(/\b(?:s\d+|season[ _-]*\d+|\d{2,4}-\d{2,4})\b/g, "")
      .trim()
      .slice(0, 60) || undefined
  );
}
export function preferredSubtitle(
  tracks: Tracks,
  language?: string,
  group?: string,
) {
  const wanted = trackLanguage(language);
  if (!wanted && !group) return;
  const options = tracks.filter(
    (item) =>
      item.match !== "ambiguous" &&
      !item.forced &&
      !/(?:^|[ _./\\-])(?:dub(?:bed)?|signs|commentary|forced)(?:[ _./\\-]|$)/i.test(
        item.path ?? "",
      ) &&
      item.size <= 4 * 1024 * 1024 &&
      (wanted
        ? trackLanguage(item.language) === wanted
        : subtitleGroup(item.path) === group),
  );
  const rank = (item: Tracks[number]) =>
    (group && subtitleGroup(item.path) === group ? 4 : 0) +
    (item.match === "exact" ? 2 : 0) +
    (item.hearing_impaired ? 0 : 1);
  options.sort((a, b) => rank(b) - rank(a));
  if (options[0] && options[1] && rank(options[0]) === rank(options[1])) return;
  return options[0]?.file_index;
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
