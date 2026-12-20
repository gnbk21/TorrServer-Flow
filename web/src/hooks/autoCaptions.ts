import { useMemo } from "react";
import { api } from "../api/client";
import { useQuery } from "@tanstack/react-query";
import { subtitlesApi } from "../api/subtitles";
import { onlineCaption, likelyEnglish } from "../lib/autoCaptions";
import { preferredSubtitle, trackLanguage } from "../lib/series";
import { useProfile } from "./profile";
import { isTorrentHash } from "../lib/torrentLink";
import { alignTimeline, onlineTimingKey } from "../lib/captionTiming";

export function useAutoCaptions(
  hash: string,
  index: number,
  path: string,
  requested: boolean,
) {
  const eligible = requested && isTorrentHash(hash) && index > 0 && !!path;
  const { shelf, login, choices } = useProfile(eligible);
  const lang = shelf?.autoCaptionLanguage
    ? trackLanguage(shelf.series[hash]?.captions) ||
      trackLanguage(shelf.autoCaptionLanguage)
    : undefined;
  const source = shelf?.autoCaptionSource || "";
  const saved = eligible
    ? choices?.[hash.toLowerCase() + ":" + index]
    : undefined;
  const enabled = eligible && (!!lang || !!saved);
  const tracks = useQuery({
    queryKey: ["subtitles", hash, index],
    enabled: enabled && !saved,
    queryFn: ({ signal }) => subtitlesApi.list(hash, index, signal),
    retry: false,
    staleTime: 30000,
  });
  const pref = shelf?.series[hash];
  const local =
    enabled && !saved && tracks.data
      ? preferredSubtitle(tracks.data.tracks, lang, pref?.group)
      : undefined;
  const lookup = enabled && (!!saved || (!!tracks.data?.known && !local));
  const online = useQuery({
    queryKey: [
      "auto-caption",
      login,
      hash,
      index,
      path,
      lang,
      source,
      saved?.id,
    ],
    enabled: lookup,
    queryFn: async ({ signal }) => {
      if (saved) {
        const text = await api.get<string>(
          "/flow/v1/captions/choice?" +
            new URLSearchParams({ hash, index: String(index), id: saved.id }),
          signal,
        );
        if (!text.startsWith("WEBVTT"))
          throw new Error("Invalid saved captions");
        return { ...saved, text, changes: [] };
      }
      // Only sample exact, small sidecars with no language label. Avoid starting
      // an embedded extraction or delaying playback while waiting on a peer.
      if (lang === "en") {
        const unknown =
          tracks.data?.tracks
            .filter(
              (t) =>
                !trackLanguage(t.language) &&
                !t.embedded &&
                !t.forced &&
                t.match === "exact" &&
                t.size <= 256 * 1024 &&
                !/signs|commentary|dubbed|\bdub\b/i.test(t.path),
            )
            .slice(0, 2) ?? [];
        if (unknown.length) {
          const ctrl = new AbortController();
          const abort = () => ctrl.abort();
          signal.throwIfAborted();
          signal.addEventListener("abort", abort, { once: true });
          const timer = setTimeout(abort, 1500);
          try {
            const samples = await Promise.all(
              unknown.map(async (t) => {
                const text = await subtitlesApi
                  .text(hash, index, t.file_index, ctrl.signal)
                  .catch(() => "");
                return {
                  text,
                  name: t.path,
                  id: "local:" + t.file_index,
                  changes: [],
                };
              }),
            );
            signal.throwIfAborted();
            const english = samples.filter((s) => likelyEnglish(s.text));
            if (english.length === 1) return english[0]!;
          } finally {
            clearTimeout(timer);
            signal.removeEventListener("abort", abort);
          }
        }
      }
      const track = await onlineCaption(path, lang!, source, signal);
      if (!track) return null;
      const refs =
        tracks.data?.tracks
          .filter(
            (t) =>
              t.match === "exact" &&
              !t.embedded &&
              !t.forced &&
              t.size <= 512 * 1024,
          )
          .slice(0, 2) ?? [];
      if (refs.length) {
        const controller = new AbortController();
        const cancel = () => controller.abort();
        signal.throwIfAborted();
        signal.addEventListener("abort", cancel, { once: true });
        const timer = setTimeout(cancel, 2000);
        try {
          const times = await Promise.all(
            refs.map((t) =>
              subtitlesApi
                .text(hash, index, t.file_index, controller.signal)
                .catch(() => ""),
            ),
          );
          signal.throwIfAborted();
          const result = alignTimeline(track.text, times);
          if (result)
            return {
              ...track,
              ...result,
              id: track.id + JSON.stringify(result.changes),
            };
        } finally {
          clearTimeout(timer);
          signal.removeEventListener("abort", cancel);
        }
      }
      return { ...track, changes: [] };
    },
    staleTime: Infinity,
    gcTime: 120000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  return {
    enabled,
    local,
    data: lookup ? online.data : undefined,
    timingKey: useMemo(
      () =>
        lookup && online.data
          ? onlineTimingKey(hash, index, online.data.id + online.data.text)
          : undefined,
      [lookup, online.data, hash, index],
    ),
    pending:
      enabled && ((!saved && tracks.isPending) || (lookup && online.isPending)),
    failed:
      enabled && ((!saved && tracks.isError) || (lookup && online.isError)),
    missing: lookup && online.data === null,
  };
}
