import { api } from "../api/client";
import { parseEpisodeInfo } from "./format";
import { mediaEpisode } from "./episodes";
import { trackLanguage } from "./series";

export type Match = {
  name: string;
  release?: string;
  language: string;
  id: string;
  forced: boolean;
  hi: boolean;
  provider: string;
};
export const providers = ["subdl", "opensubtitles"] as const;
export async function configuredProviders(signal: AbortSignal) {
  return Promise.all(
    providers.map(async (provider) => {
      const { configured } = await api.post<object, { configured: boolean }>(
        "/flow/captions/status",
        { provider },
        signal,
      );
      return configured ? provider : "";
    }),
  );
}

export function captionTarget(path: string) {
  const parsed = mediaEpisode(path);
  const parts = path.split(/[\\/]/);
  // A season directory can give a second numbering scheme, e.g. 15# Arc [321-348].
  // Bare folder numbers or a season without an explicit range aren't enough to convert.
  const folder = parts.at(-2)?.trim() || "";
  const range =
    /^(?:(?:season|s|сезон)\s*(\d{1,2})\b|(\d{1,2})\s*#).*?\[(\d{1,4})\s*[-–]\s*(\d{1,4})\]/i.exec(
      folder,
    );
  const start = Number(range?.[3]),
    last = Number(range?.[4]);
  const number = Number(range?.[1] || range?.[2]);
  const fileInfo = parseEpisodeInfo(parsed.displayTitle);
  const absolute = !!(
    range &&
    number > 0 &&
    start > 0 &&
    last >= start &&
    !fileInfo.season &&
    parsed.episode &&
    parsed.episode >= start &&
    parsed.episode <= last
  );
  const alternate = absolute
    ? { season: number, episode: parsed.episode! - start + 1 }
    : undefined;
  const clean = (name: string) =>
    name
      .replace(/^\[[^\]]+\]\s*/, "")
      .replace(/[._]/g, " ")
      .replace(
        /\b(?:s\d{1,2}(?:\s*e\d+)?|\d{1,2}x\d+|season|сезон|(?:ep(?:isode)?|e)\s*\d+|\d{3}(?:-\d{3})?|(?:19|20)\d{2}|hdtv|480p|720p|1080p|2160p|web[ -]?(?:dl|rip)|blu[ -]?ray|x26[45]|raw)\b.*/i,
        "",
      )
      .replace(/[-\s[(]+$/, "")
      .trim();
  const leaf = parsed.displayTitle.replace(
    /\.(mkv|mp4|avi|webm|mov|m4v|ts|m2ts|srt|ass|ssa|vtt)$/i,
    "",
  );
  // In film names like "1917 (2019)" the final date is the release
  // year. Keep earlier numbers in the title to distinguish remakes.
  const dates = [...leaf.replaceAll("_", " ").matchAll(/\b(?:19|20)\d{2}\b/g)];
  const numericFilm = dates.length > 1 && !parsed.isEpisode;
  const year = (numericFilm ? dates.at(-1) : dates[0])?.[0];
  const filmTitle = numericFilm
    ? leaf
        .slice(0, dates.at(-1)!.index)
        .replace(/^\[[^\]]+\]\s*/, "")
        .replace(/[._]/g, " ")
        .replace(/[-\s[(]+$/, "")
        .trim()
    : "";
  const title =
    filmTitle ||
    clean(leaf.replace(/^\d{1,3}(?:\s*-.*)?$/, "")) ||
    parts
      .slice(-3, -1)
      .reverse()
      .filter((v) => !/^\d+\s*#/.test(v))
      .map(clean)
      .find((v) => v && !/^\d+$/.test(v)) ||
    "";
  return {
    title,
    year,
    alternate,
    seasonLength: absolute ? last - start + 1 : undefined,
    season: absolute ? undefined : parsed.season,
    episode: parsed.episode,
    end: parsed.endEpisode,
    leaf,
  };
}

function words(name: string) {
  return (
    name
      .normalize("NFKC")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}
const languages: Record<string, string> = {
  english: "en",
  russian: "ru",
  french: "fr",
  romanian: "ro",
  ukrainian: "uk",
  chinese: "zh",
  bulgarian: "bg",
  spanish: "es",
  german: "de",
  italian: "it",
  portuguese: "pt",
  japanese: "ja",
  korean: "ko",
};
export function identity(title: string) {
  return words(title.normalize("NFD").replace(/\p{M}/gu, ""))
    .join(" ")
    .replace(/uu/g, "u");
}
function titleAlias(title: string) {
  return title.replace(/([a-z])uu(?=[a-z])/gi, "$1u");
}
function cut(label: string) {
  const hit = label.toLowerCase().split(/[._-]+/).join(" ").match(
    /\b(director['’]?s cut|extended|theatrical|unrated|final cut|special edition|redux)\b/u,
  )?.[1];
  return hit?.startsWith("director") ? "directors cut" : hit;
}

// This sample is only for language scoring. Never pass it to an HTML sink.
// Reset at newlines so malformed markup cannot swallow the rest of a cue file.
function cueSample(text: string) {
  let sample = "";
  let tag = false;
  for (const char of text.slice(0, 12000)) {
    if (char === "<") tag = true;
    else if (char === ">" || char === "\n" || char === "\r") {
      tag = false;
      sample += " ";
    } else if (!tag) sample += char;
  }
  return sample;
}
export function likelyEnglish(text: string) {
  if (!text.startsWith("WEBVTT") || conflictsWithEnglish(text)) return false;
  const words =
    cueSample(text)
      .toLowerCase()
      .match(
        /\b(?:the|you|and|what|that|this|your|with|not|are|have|they|there|where|going|was|when|would|because|from|here|could|for|know|will|why|about)\b/g,
      ) ?? [];
  return words.length >= 16 && new Set(words).size >= 8;
}
export function conflictsWithEnglish(vtt: string) {
  const sample = cueSample(vtt);
  const letters = sample.match(/\p{L}/gu)?.length ?? 0;
  const other =
    sample.match(
      /[\p{Script=Cyrillic}\p{Script=Han}\p{Script=Arabic}\p{Script=Hiragana}\p{Script=Hangul}]/gu,
    )?.length ?? 0;
  return other >= 12 && other > letters * 0.5;
}
export function assessCaption(path: string, lang: string, row: Match) {
  const target = captionTarget(path),
    candidate = captionTarget(row.name);
  const language = row.language.trim().toLowerCase();
  const alt = target.alternate;
  const labels = [row.name, row.release]
    .filter(Boolean)
    .join(" ")
    .replaceAll("_", " ");
  // A provider can return a plausible member from a differently labelled
  // release. Conflicting numbering requires review, even for an exact name.
  const releaseInfo = row.release ? captionTarget(row.release) : undefined;
  const packSeason = row.release?.match(
    /(?:^|[ ._-])s(\d{1,2})(?=$|[ ._-])/i,
  )?.[1];
  const season =
    releaseInfo?.season ?? (packSeason ? Number(packSeason) : undefined);
  const differentEpisode =
    (season !== undefined &&
      season !== target.season &&
      season !== alt?.season) ||
    (releaseInfo?.episode !== undefined &&
      releaseInfo.episode !== target.episode &&
      releaseInfo.episode !== alt?.episode) ||
    (releaseInfo?.end !== undefined && releaseInfo.end !== target.end);
  const sameNumber =
    (candidate.season === target.season &&
      candidate.episode === target.episode) ||
    (!!alt &&
      alt.season === candidate.season &&
      (alt.episode === candidate.episode ||
        // Some packs use the season with the absolute episode number.
        // Require the folder range and exclude ambiguous in-season numbers.
        (target.episode === candidate.episode &&
          target.episode! > target.seasonLength!)));
  const matchLanguage =
    (languages[language] ?? trackLanguage(language)) === trackLanguage(lang);
  const normalized = identity(target.title);
  const other = identity(candidate.title);
  const dub = /\bdub(?:bed)?\b/i;
  let reason:
    | "captionTitle"
    | "captionEpisode"
    | "captionDub"
    | "captionVersion"
    | "captionLanguage"
    | "captionMatch"
    | "captionUnknown";
  if (!matchLanguage) reason = "captionLanguage";
  else if (!normalized || !other) reason = "captionUnknown";
  else if (normalized !== other) reason = "captionTitle";
  else if (
    target.year &&
    ((candidate.year && candidate.year !== target.year) ||
      (releaseInfo?.year && releaseInfo.year !== target.year))
  )
    reason = "captionVersion";
  else if (
    cut(target.leaf) !== cut(labels) ||
    (cut(row.release ?? "") !== undefined &&
      cut(row.release ?? "") !== cut(target.leaf)) ||
    (target.episode == null && (!target.year || candidate.year !== target.year))
  )
    reason = "captionVersion";
  else if (!sameNumber || differentEpisode || target.end !== candidate.end)
    reason = "captionEpisode";
  else if (dub.test(labels)) reason = "captionDub";
  else if (
    row.forced ||
    /\b(?:forced|commentary|signs(?:[._ -]+(?:and[._ -]+songs|only))?)\b/i.test(
      labels,
    )
  )
    reason = "captionVersion";
  else reason = "captionMatch";
  const release = new Set<string>(words(target.leaf));
  const score =
    (reason === "captionMatch" ? 1000 : 0) +
    (normalized === other ? 100 : 0) +
    (sameNumber ? 50 : 0) +
    (matchLanguage ? 25 : 0) +
    (target.year && candidate.year === target.year ? 10 : 0) +
    new Set(words(candidate.leaf).filter((v) => release.has(v))).size +
    (row.hi ? 0 : 20);
  return { reason, score, year: candidate.year };
}
export function autoMatch(path: string, lang: string, rows: Match[]) {
  const target = captionTarget(path);
  if (!target.title) return;
  const matches = rows
    .map((row) => ({ row, ...assessCaption(path, lang, row) }))
    .filter((v) => v.reason === "captionMatch")
    .sort((a, b) => b.score - a.score);
  if (
    !target.year &&
    new Set(matches.map((m) => m.year).filter(Boolean)).size > 1
  )
    return;
  if (
    matches.length > 1 &&
    matches[0]!.score === matches[1]!.score &&
    (matches[0]!.row.name !== matches[1]!.row.name ||
      matches[0]!.row.id !== matches[1]!.row.id ||
      matches[0]!.row.provider !== matches[1]!.row.provider)
  )
    return;
  return matches[0]?.row;
}

export async function searchCaptions(
  path: string,
  provider: string,
  language: string,
  signal: AbortSignal,
  manual?: { title: string; season?: number; episode?: number },
) {
  const target = captionTarget(path);
  const query = manual ?? {
    title: target.title,
    season: target.season,
    episode: target.episode,
  };
  const variants = [query];
  const alias = titleAlias(query.title);
  if (!manual && target.alternate)
    variants.push({ ...target.alternate, title: alias });
  else if (!manual && alias !== query.title)
    variants.push({ ...query, title: alias });
  const found = new Map<string, Match>();
  for (const variant of variants) {
    signal.throwIfAborted();
    try {
      const rows = await api.post<object, Match[]>(
        "/flow/captions/search",
        { provider, language, ...variant },
        signal,
      );
      for (const row of rows) {
        // Keep the requested episode and its alternate numbering, not
        // every other episode in the same archive.
        if (row.id.startsWith("zip:") && query.episode) {
          const member = captionTarget(row.name);
          if (
            member.episode &&
            member.episode !== query.episode &&
            (manual || member.episode !== target.alternate?.episode)
          )
            continue;
        }
        found.set(row.id, { ...row, provider });
      }
    } catch (error) {
      if (signal.aborted || (variants.at(-1) === variant && !found.size))
        throw error;
    }
    if (autoMatch(path, language, [...found.values()])) break;
  }
  return [...found.values()];
}

export async function onlineCaption(
  path: string,
  language: string,
  source: string,
  signal: AbortSignal,
) {
  const { title } = captionTarget(path);
  if (!title || title.length > 300) return null;
  const sources = (await configuredProviders(signal)).filter(
    (v) => v && (!source || source === v),
  );
  if (!sources.length) throw new Error("No subtitle source");
  let failed = false;
  const candidates: Match[] = [];
  for (const provider of sources) {
    signal.throwIfAborted();
    try {
      const results = await searchCaptions(path, provider, language, signal);
      candidates.push(...results);
    } catch {
      signal.throwIfAborted();
      failed = true;
    }
  }
  const match = autoMatch(path, language, candidates);
  if (match) {
    const provider = match.provider;
    try {
      signal.throwIfAborted();
      const text = await api.post<object, string>(
        "/flow/captions/download",
        { provider, id: match.id },
        signal,
      );
      if (language === "en" && conflictsWithEnglish(text)) return null;
      if (text.startsWith("WEBVTT") && text.includes("-->"))
        return { text, name: match.name, id: provider + ":" + match.id };
      failed = true;
    } catch {
      signal.throwIfAborted();
      failed = true;
    }
  }
  if (failed) throw new Error("Subtitle provider unavailable");
  return null;
}
