import { integrationsApi } from "../api/integrations";
import { searchPosters } from "../api/tmdb";
import { identity } from "./autoCaptions";
async function fetchArt(name: string, signal: AbortSignal) {
  const response = await fetch(
    "https://api.tvmaze.com/singlesearch/shows?q=" + encodeURIComponent(name),
    { credentials: "omit", referrerPolicy: "no-referrer", signal },
  );
  if (!response.ok) throw new Error("No artwork");
  const item = await response.json();
  if (
    !/^https:\/\/static\.tvmaze\.com\/uploads\/images\//.test(
      item?.image?.original,
    ) ||
    !Number.isSafeInteger(item.id) ||
    typeof item.name !== "string" ||
    identity(item.name) !== identity(name)
  )
    throw new Error("Missing poster");
  return {
    url: String(item.image.original),
    thumbnail: /^https:\/\/static\.tvmaze\.com\/uploads\/images\//.test(
      item.image.medium,
    )
      ? String(item.image.medium)
      : undefined,
    credit: "https://www.tvmaze.com/shows/" + item.id,
    name: item.name as string,
  };
}

export async function resolveArtwork(
  kind: string,
  search: string,
  language: string,
  signal: AbortSignal,
) {
  if (kind === "series") return fetchArt(search, signal);
  const config = await integrationsApi.getTMDB(signal);
  if (!config.APIKey) throw new Error("TMDB");
  const [url] = await searchPosters(config, search, language, signal, true);
  if (!url) throw new Error("No match");
  return {
    url,
    thumbnail: undefined,
    credit: "https://www.themoviedb.org/",
    name: search,
  };
}
