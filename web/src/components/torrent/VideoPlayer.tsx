import {
  type CSSProperties,
  lazy,
  Suspense,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type Hls from "hls.js";
import { integrationsApi, type GstSettings } from "../../api/integrations";
import { Modal } from "../common/Modal";
import { Button } from "../common/Button";
import { subtitlesApi } from "../../api/subtitles";
import { browserAdvice } from "../../lib/compatibility";
import { api } from "../../api/client";
import {
  interruptedEnd,
  observePlayback,
  validIdentity,
} from "../../api/continuity";
import { viewedApi } from "../../api/viewed";
import { useSettings } from "../../hooks/queries";

import {
  subtitleGroup,
  preferredAudio,
  preferredSubtitle,
  trackLanguage,
  type SeriesTracks,
} from "../../lib/series";
import { flowApi } from "../../api/flow";
import { torrentsApi } from "../../api/torrents";
import { PlaybackLinks } from "../common/PlaybackLinks";
import { useAutoCaptions } from "../../hooks/autoCaptions";
import { isTorrentHash } from "../../lib/torrentLink";
type Timing = { at: number; delay: number; score: number };
import { ScreenControls } from "./ScreenControls";
const CaptionPanel = lazy(() => import("./CaptionPanel"));
export default function VideoPlayer({
  url,
  title,
  hash,
  index,
  path,
  onClose,
  startSeconds = 0,
  subtitleIndex: initialSubtitle,
  customCaption,
  navigationFailed,
  followUp = false,
  series,
  timing,
  onTiming,
  onRemember,
  saveFailed,
  next,
  previous,
}: {
  customCaption?: string;
  navigationFailed?: boolean;
  followUp?: boolean;
  timing?: Record<string, Timing>;
  onTiming?: (key: string, value?: Timing) => void;
  series?: SeriesTracks;
  onRemember?: (value?: SeriesTracks) => void;
  saveFailed?: boolean;
  next?: () => void;
  previous?: () => void;
  url: string;
  title: string;
  hash: string;
  index: number;
  path: string;
  onClose: () => void;
  startSeconds?: number;
  subtitleIndex?: number;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const settings = useSettings();
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [error, setError] = useState(false);
  const [subtitle, setSubtitle] = useState<string>();
  const [tracks, setTracks] = useState<{ id: number; name: string }[]>([]);
  const [selected, setSelected] = useState(-1);
  const [gstEnabled, setGstEnabled] = useState(false);
  const [gstConfig, setGstConfig] = useState<GstSettings["config"]>();
  const [localTrack, setLocalTrack] = useState(customCaption);
  function importTrack(url: string) {
    setSubtitleIndex(undefined);
    setLocalTrack(url);
  }
  const [chosenSubtitle, setSubtitleIndex] = useState<number>();
  const [overrideInitial, setOverrideInitial] = useState(false);
  const manualSubtitle = localTrack
    ? undefined
    : (chosenSubtitle ?? (overrideInitial ? undefined : initialSubtitle));
  const available = useQuery({
    queryKey: ["subtitles", hash, index],
    queryFn: ({ signal }) => subtitlesApi.list(hash, index, signal),
    enabled:
      !localTrack &&
      (((!!series?.captions || !!series?.group) &&
        manualSubtitle === undefined) ||
        (!!manualSubtitle && !!onRemember)),
    staleTime: 30000,
    retry: false,
  });
  const auto = useAutoCaptions(
    hash,
    index,
    path,
    !localTrack && manualSubtitle == null,
  );
  const subtitleIndex =
    manualSubtitle ??
    auto.local ??
    (!auto.enabled && !localTrack && available.data
      ? preferredSubtitle(
          available.data.tracks,
          series?.captions,
          series?.group,
        )
      : undefined);
  const [autoplay, setAutoplay] = useState(() => {
    try {
      return localStorage.getItem("flow.autoplay") !== "off";
    } catch {
      return true;
    }
  });
  const playWhenReady = useRef(followUp || startSeconds > 0);
  const [countdown, setCountdown] = useState<number>();
  const [captionSize, setCaptionSize] = useState(100);
  const [playingAudio, setPlayingAudio] = useState(-1);
  const [delay, setDelay] = useState(0);
  const [alignment, setAlignment] = useState<
    "busy" | "matched" | "uncertain" | "failed"
  >();
  const timingKey = subtitleIndex
    ? [hash, index, subtitleIndex, Math.max(0, playingAudio)].join(":")
    : auto.timingKey
      ? playingAudio > 0
        ? auto.timingKey + ":" + playingAudio
        : auto.timingKey
      : "";
  const prior = timing?.[timingKey];
  const [undoTiming, setUndoTiming] = useState<{
    key: string;
    value?: Timing;
  }>();
  function adjustHere(direction: number) {
    if (!video || !timingKey || !onTiming) return;
    const at = Math.max(0, Math.floor(origin.current + video.currentTime));
    const amount = Math.min(
      12,
      Math.max(-12, direction * (Math.abs(delay) || 0.5)),
    );
    setUndoTiming({ key: timingKey, value: prior });
    onTiming(timingKey, { at, score: 0, delay: amount });
  }
  const delayFrom = prior?.score === 0 ? prior.at : 0;
  const savedDelay = prior?.delay;
  const savedScore = prior?.score;
  const [score, setScore] = useState<number>();
  const [drift, setDrift] = useState(false);
  const [markers, setMarkers] = useState<number[]>();
  const [skip, setSkip] = useState<"intro" | "credits">();
  const [retry, setRetry] = useState(0);
  const [replacement, setReplacement] = useState("");
  const lastTime = useRef(startSeconds);
  const [failure, setFailure] = useState(0);
  const [recovering, setRecovering] = useState(false);
  const syncAbort = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    setAlignment(savedScore ? "matched" : undefined);
    setDrift(false);
    setScore(savedScore);
    setDelay(savedDelay ?? 0);
    return () => syncAbort.current?.abort();
  }, [subtitle, playingAudio, timingKey, savedDelay, savedScore]);
  async function align() {
    if (!video || alignment === "busy") return;
    const start = Math.max(
      0,
      Math.floor(origin.current + video.currentTime) - 30,
    );
    const cues = Array.from(video.querySelector("track")?.track.cues || [])
      .map(
        (c) =>
          (c as VTTCue & { original?: number[] }).original ?? [
            c.startTime + offset - delay,
            c.endTime + offset - delay,
          ],
      )
      .filter((c) => c[0]! < start + 102 && c[1]! > start - 12)
      .slice(0, 600);
    if (cues.length < 6) {
      setAlignment("uncertain");
      return;
    }
    const controller = new AbortController();
    syncAbort.current = controller;
    setAlignment("busy");
    try {
      const result = await api.post<
        object,
        { matched: boolean; delay: number; correlation?: number }
      >(
        "/flow/captions/sync",
        { hash, index, start, audio: Math.max(0, playingAudio), cues },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (
        result.matched &&
        Number.isFinite(result.delay) &&
        Math.abs(result.delay) <= 12
      ) {
        const score = Math.max(0, Math.min(1, result.correlation ?? 0));
        setScore(score);
        if (
          prior &&
          Math.abs(prior.at - start) >= 120 &&
          Math.abs(prior.delay - result.delay) >= 0.6
        ) {
          setDrift(true);
        } else if (timingKey && score > 0)
          onTiming?.(timingKey, { at: start, delay: result.delay, score });
        setDelay(result.delay);
        setAlignment("matched");
      } else setAlignment("uncertain");
    } catch {
      if (!controller.signal.aborted) setAlignment("failed");
    }
  }
  const [bottom, setBottom] = useState(90);
  const [font, setFont] = useState("sans-serif");
  const [outline, setOutline] = useState(true);
  const [background, setBackground] = useState(true);
  const [sid] = useState(() =>
    Array.from(crypto.getRandomValues(new Uint8Array(12)), (v) =>
      v.toString(16).padStart(2, "0"),
    ).join(""),
  );
  const origin = useRef(0);
  const [offset, setOffset] = useState(0);
  const [active, setActive] = useState("");
  const [reason, setReason] = useState("");
  const [audio, setAudio] = useState<number>();

  const resumeTime = useRef(startSeconds);
  const [mode, setMode] = useState<"direct" | "remux" | "gst" | "adaptive">(
    "direct",
  );
  const preflight = !!video && /^[a-f0-9]{40,64}$/i.test(hash);
  const gstAvailable = useQuery({
    queryKey: ["gst-settings"],
    queryFn: ({ signal }) => integrationsApi.getGst(signal),
    enabled: preflight,
    staleTime: 30000,
    retry: false,
  });
  const ffmpeg = useQuery({
    queryKey: ["remux-status"],
    queryFn: ({ signal }) => integrationsApi.getRemuxStatus(signal),
    enabled: preflight,
    staleTime: 30000,
    retry: false,
  });
  const cached = useQuery({
    queryKey: ["player-media", hash, index],
    queryFn: ({ signal }) =>
      api.get<{
        known: boolean;
        media?: {
          duration_seconds?: number;
          truncated?: boolean;
          tracks?: {
            type: string;
            codec: string;
            hdr?: string;
            bit_depth?: number;
            width?: number;
            height?: number;
            title?: string;
            language?: string;
          }[];
          container?: string;
        };
      }>("/flow/media/" + encodeURIComponent(hash) + "/" + index, signal),
    enabled: preflight,
    retry: false,
    staleTime: 10000,
  });
  const media = cached.data?.media;
  const runtime = useEffectEvent(() => media?.duration_seconds);
  const videoCodec = media?.tracks?.find((v) => v.type === "video")?.codec;
  const canPlay = (mime: string) => video?.canPlayType(mime) || "";
  const advice = browserAdvice(media?.container, videoCodec, canPlay);
  const noRemux =
    ffmpeg.data?.available === false ||
    browserAdvice("mp4", videoCodec, canPlay) === "unconfirmed";
  const probe = useQuery({
    queryKey: ["gst-probe", hash, index],
    queryFn: ({ signal }) => integrationsApi.getGstProbe(hash, index, signal),
    enabled: gstEnabled,
    retry: 3,
    retryDelay: 1500,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const audioTracks =
    active === "gst"
      ? probe.data?.Tracks?.filter((track) => track.Type === "audio") || []
      : active === "remux"
        ? media?.tracks
            ?.filter((v) => v.type === "audio")
            .map((v, i) => ({
              Index: i,
              Title: v.title,
              Language: v.language,
              Codec: v.codec,
            })) || []
        : [];
  const chooseAudio = useEffectEvent(
    (tracks?: { Index: number; Language?: string }[]) =>
      preferredAudio(
        tracks ??
          media?.tracks
            ?.filter((v) => v.type === "audio")
            .map((v, Index) => ({ Index, Language: v.language })) ??
          [],
        series?.audio,
      ),
  );
  const languageForAudio = (value: number) =>
    trackLanguage(audioTracks.find((track) => track.Index === value)?.Language);
  const groupFor = (value?: number) =>
    subtitleGroup(
      available.data?.tracks.find((v) => v.file_index === value)?.path,
    );
  const languageForCaption = (value?: number) =>
    trackLanguage(
      available.data?.tracks.find((track) => track.file_index === value)
        ?.language,
    );
  const remember = !!series && series.remember !== false;
  const [subtitleError, setSubtitleError] = useState<unknown>();
  const [subtitleAttempt, setSubtitleAttempt] = useState(0);
  const [conflict, setConflict] = useState(false);
  const [reconnect, setReconnect] = useState(0);
  const [positionError, setPositionError] = useState(false);
  useEffect(() => {
    if (!video || !settings.data?.TrackTimecode) return;
    if (validIdentity(hash))
      return observePlayback(
        video,
        hash,
        index,
        () => origin.current,
        () =>
          queryClient.getQueryData<{ TrackTimecode?: boolean }>(["settings"])
            ?.TrackTimecode !== false,
        (error, stale) => {
          setPositionError(error);
          setConflict(stale);
        },
        () => runtime(),
      );
    let pending = false,
      stopped = false;
    let queued:
      { position: number; closing: boolean; duration?: number } | undefined;
    const send = (sample: {
      position: number;
      closing: boolean;
      duration?: number;
    }) => {
      if (
        queryClient.getQueryData<{ TrackTimecode?: boolean }>(["settings"])
          ?.TrackTimecode === false
      )
        return;
      pending = true;
      void viewedApi
        .report(
          hash,
          index,
          sample.position,
          sample.closing,
          ...(sample.duration ? [sample.duration] : []),
        )
        .then(() => {
          if (!stopped) setPositionError(false);
        })
        .catch(() => {
          if (!stopped) setPositionError(true);
        })
        .finally(() => {
          pending = false;
          const next = queued;
          queued = undefined;
          if (next && (!stopped || next.closing)) send(next);
        });
    };
    const report = (closing = false) => {
      if (
        queryClient.getQueryData<{ TrackTimecode?: boolean }>(["settings"])
          ?.TrackTimecode === false ||
        video.seeking ||
        video.error ||
        video.readyState < 1 ||
        !Number.isFinite(video.currentTime) ||
        video.currentTime < 0
      )
        return;
      lastTime.current = origin.current + video.currentTime;
      const sample = {
        position: origin.current + video.currentTime,
        // Only direct media has a reliable total. A remux can report segment length.
        duration:
          video.dataset.mode === "direct" &&
          Number.isFinite(video.duration) &&
          video.duration > 0 &&
          video.duration >= video.currentTime &&
          video.duration <= 604800
            ? video.duration
            : undefined,
        closing: closing || queued?.closing === true,
      };
      // Coalesce newly observed positions behind the one in flight. This is
      // not a retry: each explicit pause/close keeps its latest actual position,
      // and an old response cannot overwrite the final report out of order.
      if (pending) queued = sample;
      else send(sample);
    };
    const timer = setInterval(() => {
      if (!video.paused) report();
    }, 5000);
    const pause = () => report();
    const close = () => report(true);
    video.addEventListener("pause", pause);
    window.addEventListener("pagehide", close);
    return () => {
      clearInterval(timer);
      video.removeEventListener("pause", pause);
      window.removeEventListener("pagehide", close);
      report(true);
      stopped = true;
    };
  }, [
    video,
    hash,
    index,
    settings.data?.TrackTimecode,
    queryClient,
    reconnect,
  ]);
  useEffect(() => {
    setSubtitleError(undefined);
    setSubtitle(
      subtitleIndex
        ? undefined
        : (localTrack ??
            (auto.data
              ? URL.createObjectURL(
                  new Blob([auto.data.text], { type: "text/vtt" }),
                )
              : undefined)),
    );
    if (!subtitleIndex) return;
    const controller = new AbortController();
    setSubtitleError(undefined);
    void subtitlesApi
      .text(hash, index, subtitleIndex, controller.signal)
      .then((text) => {
        if (!controller.signal.aborted)
          setSubtitle(
            URL.createObjectURL(new Blob([text], { type: "text/vtt" })),
          );
      })
      .catch((error) => {
        if (!controller.signal.aborted) setSubtitleError(error);
      });
    return () => controller.abort();
  }, [hash, index, subtitleIndex, subtitleAttempt, localTrack, auto.data]);
  useEffect(() => {
    const controller = new AbortController();
    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    if (!video) return;
    setError(false);
    setActive("");
    setReason("");
    setGstEnabled(false);
    setTracks([]);
    setSelected(-1);
    const start = async () => {
      let source = replacement || url;
      let sourceStart = 0;
      let actual = mode;
      try {
        if (mode === "adaptive") {
          source =
            "/flow/adaptive/" +
            encodeURIComponent(hash) +
            "/" +
            index +
            "/master.m3u8";
        } else if (mode === "remux") {
          const remux = await integrationsApi.getRemuxStatus(controller.signal);
          if (stopped) return;
          if (remux.available) {
            let ss: string | undefined;
            try {
              ss =
                new URL(url, window.location.origin).searchParams.get("ss") ||
                undefined;
            } catch {
              /* ignore invalid base URL in tests */
            }
            const startAt = resumeTime.current;
            if (startAt > 0) {
              const measured = await integrationsApi.remuxOrigin(
                hash,
                index,
                startAt,
                controller.signal,
              );
              if (stopped) return;
              if (
                !Number.isFinite(measured.origin) ||
                measured.origin < 0 ||
                measured.origin > startAt
              )
                throw new Error("ffprobe");
              sourceStart = measured.origin;
            }
            const selectedAudio = audio ?? chooseAudio();
            setPlayingAudio(selectedAudio);
            source = integrationsApi.getRemuxPlayUrl(
              hash,
              index,
              selectedAudio,
              startAt,
              ss,
            );
          } else {
            setReason("FFmpeg");
            actual = "direct";
          }
        } else if (mode === "gst") {
          const gst = await integrationsApi.getGst(controller.signal);
          if (stopped) return;
          if (gst.built_in) {
            setGstConfig(gst.config);
            const gstMedia = await queryClient.fetchQuery({
              queryKey: ["gst-probe", hash, index],
              queryFn: ({ signal }) =>
                integrationsApi.getGstProbe(hash, index, signal),
              staleTime: Infinity,
              retry: false,
            });
            if (stopped) return;
            setGstEnabled(true);
            const selectedAudio =
              audio ??
              chooseAudio(
                gstMedia.Tracks.filter((track) => track.Type === "audio"),
              );
            setPlayingAudio(selectedAudio);
            source = integrationsApi.getGstMasterUrl(
              hash,
              index,
              selectedAudio,
              sid,
            );
            let heartbeatPending = false;
            heartbeat = setInterval(() => {
              if (heartbeatPending) return;
              heartbeatPending = true;
              void integrationsApi
                .getGstHeartbeat(hash + "." + sid, controller.signal)
                .catch(() => {})
                .finally(() => {
                  heartbeatPending = false;
                });
            }, 30000);
          } else {
            setReason("GStreamer");
            actual = "direct";
          }
        }
      } catch {
        if (stopped) return;
        actual = "direct";
        sourceStart = 0;
        setReason(mode === "gst" ? "GStreamer" : "FFmpeg / ffprobe");
      }
      if (stopped) return;
      if (actual === "remux") resumeTime.current -= sourceStart;
      origin.current = sourceStart;
      setOffset(sourceStart);
      if (actual === "direct") setPlayingAudio(-1);
      video.dataset.mode = actual;
      if (
        /\.m3u8(?:\?|$)/.test(source) &&
        !video.canPlayType("application/vnd.apple.mpegurl")
      ) {
        const { default: Hls } = await import("hls.js");
        if (stopped) return;
        if (!Hls.isSupported()) {
          setError(true);
          return;
        }
        const hls = new Hls({
          fragLoadPolicy: {
            default: {
              maxTimeToFirstByteMs: 30000,
              maxLoadTimeMs: 120000,
              timeoutRetry: {
                maxNumRetry: 4,
                retryDelayMs: 1000,
                maxRetryDelayMs: 8000,
              },
              errorRetry: {
                maxNumRetry: 6,
                retryDelayMs: 1000,
                maxRetryDelayMs: 8000,
              },
            },
          },
        });
        hlsRef.current = hls;
        let manifestRetries = 0;
        let recoveryAttempts = 0;
        hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_event, data) =>
          setTracks(
            data.subtitleTracks.map((track) => ({
              id: track.id,
              name: track.name || track.lang || String(track.id + 1),
            })),
          ),
        );
        hls.on(Hls.Events.SUBTITLE_TRACK_SWITCH, (_event, data) =>
          setSelected(data.id),
        );
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal || stopped) return;
          if (actual === "adaptive") {
            if (video.readyState >= 1) resumeTime.current = video.currentTime;
            setMode("direct");
            setFailure(4);
            setError(true);
            return;
          }
          if (
            data.details === Hls.ErrorDetails.MANIFEST_LOAD_ERROR &&
            data.response?.code === 502 &&
            manifestRetries++ < 15
          ) {
            clearTimeout(retry);
            retry = setTimeout(() => {
              if (!stopped) hls.loadSource(source);
            }, 2000);
            return;
          }
          if (recoveryAttempts++ < 3) {
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
              hls.startLoad();
              return;
            }
            if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
              hls.recoverMediaError();
              return;
            }
          }
          setError(true);
        });
        hls.loadSource(source);
        hls.attachMedia(video);
      } else video.src = source;
    };
    void start().catch(() => {
      if (!stopped) setError(true);
    });
    return () => {
      stopped = true;
      controller.abort();
      clearTimeout(retry);
      clearInterval(heartbeat);
      hlsRef.current?.destroy();
      hlsRef.current = null;
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [
    url,
    retry,
    replacement,
    hash,
    index,
    path,
    video,
    audio,
    queryClient,
    mode,
    sid,
  ]);
  useEffect(
    () => () => {
      if (subtitle && subtitle !== customCaption) URL.revokeObjectURL(subtitle);
    },
    [subtitle, customCaption],
  );
  const advance = useEffectEvent(() => next?.());
  useEffect(() => {
    if (countdown === undefined || !autoplay) return;
    const timer = setTimeout(() => {
      if (countdown <= 1) {
        setCountdown(undefined);
        advance();
      } else setCountdown(countdown - 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [countdown, autoplay]);
  useEffect(() => {
    if (!video) return;
    const key = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("input,video,select,textarea,button,a")
      )
        return;
      if (event.key === " ") {
        event.preventDefault();
        if (video.paused) void video.play().catch(() => setError(true));
        else video.pause();
      }
      if (event.key === "ArrowRight" || event.key === "ArrowLeft")
        video.currentTime = Math.max(
          0,
          video.currentTime + (event.key === "ArrowRight" ? 10 : -10),
        );
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [video]);
  const recovery = useQuery({
    queryKey: ["recovery", hash],
    queryFn: ({ signal }) => torrentsApi.get(hash, signal),
    enabled: error && preflight,
    retry: false,
    staleTime: 5000,
  });
  async function recover(renew = false) {
    setRecovering(true);
    try {
      if (renew && (replacement || url).includes("/flow/play/")) {
        const grant = await flowApi.playbackLink(
          hash,
          index,
          undefined,
          subtitleIndex || undefined,
          "player",
          true,
        );
        setReplacement(grant.path);
      }
      resumeTime.current = lastTime.current;
      playWhenReady.current = true;
      setRetry((v) => v + 1);
    } catch {
      setFailure(2);
    } finally {
      setRecovering(false);
    }
  }
  function syncCues() {
    const list = video?.querySelector("track")?.track?.cues;
    if (!list) return;
    for (const cue of Array.from(list)) {
      const item = cue as VTTCue & { original?: number[] };
      const [start, end] = (item.original ??= [cue.startTime, cue.endTime]);
      const appliedDelay = start! >= delayFrom ? delay : 0;
      cue.startTime = Math.max(0, start! + appliedDelay - offset);
      cue.endTime = Math.max(0, end! + appliedDelay - offset);
      item.line = bottom;
      item.snapToLines = false;
    }
  }
  useEffect(syncCues, [video, delay, delayFrom, offset, bottom]);
  return (
    <Modal isOpen onClose={onClose} title={title} maxWidth="4xl">
      {reason && (
        <p role="status">
          {reason} · {t("studio.fallback")}
        </p>
      )}
      {!active && !error && <p role="status">{t("Loading")}</p>}
      {preflight && (
        <p className="text-sm">
          {t("torrent.compatibility." + advice)}{" "}
          {noRemux && " · FFmpeg " + t("status.disabled")}{" "}
          {gstAvailable.data?.built_in === false &&
            " · GStreamer " + t("status.disabled")}
        </p>
      )}
      <div className="actions mb-3">
        <Button
          aria-pressed={active === "direct"}
          variant={active === "direct" ? "primary" : "outline"}
          onClick={() => {
            if (error) {
              resumeTime.current = lastTime.current;
              playWhenReady.current = true;
            } else if (video && video.readyState >= 1)
              resumeTime.current = origin.current + video.currentTime;
            if (mode !== "direct") setAudio(undefined);
            setMode("direct");
          }}
        >
          {t("torrent.compatibility.directMode")}
        </Button>
        <Button
          disabled={noRemux || (preflight && ffmpeg.isPending)}
          aria-pressed={active === "remux"}
          variant={active === "remux" ? "primary" : "outline"}
          onClick={() => {
            if (error) {
              resumeTime.current = lastTime.current;
              playWhenReady.current = true;
            } else if (video && video.readyState >= 1)
              resumeTime.current = origin.current + video.currentTime;
            if (mode !== "remux") setAudio(undefined);
            setMode("remux");
          }}
        >
          {t("torrent.compatibility.remuxMode")}
        </Button>
        {preflight &&
          ffmpeg.data?.available &&
          !!media?.duration_seconds &&
          !media.truncated &&
          media.tracks?.some(
            (v) =>
              v.type === "video" &&
              !v.hdr &&
              (v.bit_depth ?? 0) <= 8 &&
              (v.width ?? 0) <= 4096 &&
              (v.height ?? 0) <= 2160,
          ) && (
            <Button
              aria-pressed={active === "adaptive"}
              variant={active === "adaptive" ? "primary" : "outline"}
              onClick={() => {
                if (video && video.readyState >= 1)
                  resumeTime.current = origin.current + video.currentTime;
                else if (error) resumeTime.current = lastTime.current;
                setAudio(undefined);
                setMode("adaptive");
              }}
            >
              {t("runway.adaptive")}
            </Button>
          )}
        <Button
          disabled={
            gstAvailable.data?.built_in === false ||
            (preflight && gstAvailable.isPending)
          }
          aria-pressed={active === "gst"}
          variant={active === "gst" ? "primary" : "outline"}
          onClick={() => {
            if (error) {
              resumeTime.current = lastTime.current;
              playWhenReady.current = true;
            } else if (video && video.readyState >= 1)
              resumeTime.current = origin.current + video.currentTime;
            if (mode !== "gst") setAudio(undefined);
            setMode("gst");
          }}
        >
          {t("torrent.compatibility.gstMode")}
        </Button>
      </div>
      {mode === "gst" && (
        <p className="mb-3 text-sm">
          {t("torrent.compatibility.conversionWarning")}
        </p>
      )}
      {mode === "gst" && gstConfig && (
        <details className="mb-3">
          <summary>{t("GStreamer.Settings")}</summary>
          <dl>
            {[
              "AACBitrateKbps",
              "AACChannels",
              "TranscodeH264",
              "TranscodeH265",
              "TranscodeAV1",
              "TranscodeVP9",
              "TranscodeVP8",
              "TranscodeAVI",
              "HDRToSDR",
              "HardwareAcceleration",
              "VideoBitrate",
            ]
              .filter((key) => gstConfig[key] !== undefined)
              .map((key) => (
                <div key={key}>
                  <dt>{t(`GStreamer.${key}`, { defaultValue: key })}</dt>
                  <dd>
                    {typeof gstConfig[key] === "boolean"
                      ? t(gstConfig[key] ? "status.enabled" : "status.disabled")
                      : String(gstConfig[key])}
                  </dd>
                </div>
              ))}
          </dl>
        </details>
      )}
      <video
        ref={setVideo}
        controls
        playsInline
        className="w-full studio-player"
        style={
          {
            "--caption-size": captionSize + "%",
            "--caption-font": font,
            "--caption-bg": background ? "#000b" : "transparent",
            "--caption-shadow": outline
              ? "0 1px 3px black, 1px 0 2px black, -1px 0 2px black"
              : "none",
          } as CSSProperties
        }

        onTimeUpdate={(e) => {
          const media = e.currentTarget;
          if (!media.readyState || media.seeking || media.error) return;
          const at = origin.current + media.currentTime;
          if (!Number.isFinite(at)) return;
          lastTime.current = at;
          const from = series?.openingStart ?? 0,
            end = series?.openingEnd ?? 0,
            credits = series?.credits ?? 0;
          setSkip(
            at >= from && at < end
              ? "intro"
              : credits && at >= credits && next
                ? "credits"
                : undefined,
          );
        }}
        onEnded={(e) => {
          if (
            interruptedEnd(
              e.currentTarget,
              origin.current,
              media?.duration_seconds,
            )
          ) {
            lastTime.current = origin.current + e.currentTarget.currentTime;
            setCountdown(undefined);
            setActive("");
            setError(true);
            return;
          }
          if (next && autoplay) setCountdown(8);
          if (settings.data?.TrackTimecode && validIdentity(hash)) return;
          void viewedApi
            .complete(hash, index, true)
            .catch(() => setPositionError(true));
        }}
        onError={() => {
          if (mode === "adaptive") {
            resumeTime.current = lastTime.current;
            setMode("direct");
          }
          setFailure(video?.error?.code || 0);
          setActive("");
          setError(true);
        }}
        onPlaying={() => {
          setActive(video?.dataset.mode || "");
          setCountdown(undefined);
        }}
        onLoadedMetadata={() => {
          if (video && resumeTime.current > 0) {
            video.currentTime = resumeTime.current;
            resumeTime.current = 0;
          }
          if (video?.dataset.mode) setActive(video.dataset.mode);
          if (video && playWhenReady.current) {
            playWhenReady.current = false;
            // Browser autoplay policy can still require the native play button.
            void video.play().catch(() => {});
          }
        }}
      >
        {subtitle && (
          <track
            onLoad={syncCues}
            kind="subtitles"
            src={subtitle}
            label={t("torrent.subtitles")}
            default
          />
        )}
      </video>
      <div className="actions my-2">
        {video && <ScreenControls video={video} ready={!!active && !error} />}
        {next && (
          <label className="player-option">
            <input
              type="checkbox"
              checked={autoplay}
              onChange={(event) => {
                const enabled = event.currentTarget.checked;
                setAutoplay(enabled);
                if (!enabled) setCountdown(undefined);
                try {
                  localStorage.setItem("flow.autoplay", enabled ? "on" : "off");
                } catch {
                  /* Session only */
                }
              }}
            />
            {t("studio.autoplay")}
          </label>
        )}
      </div>
      {error && (
        <section className="recovery panel">
          <p role="alert">
            {failure === 2
              ? t("studio.networkError")
              : t("torrent.codecFallback")}{" "}
            {videoCodec && " · " + videoCodec}
          </p>
          {recovery.data && (
            <p>
              {t("Details")} · {t("torrent.state." + recovery.data.stat)} ·{" "}
              {recovery.data.active_peers ?? "—"} {t("studio.peers")}
            </p>
          )}
          <div className="actions">
            <Button disabled={recovering} onClick={() => void recover()}>
              {t("WAF.Retry")} · {Math.floor(lastTime.current)} s
            </Button>
            {(replacement || url).includes("/flow/play/") && (
              <Button disabled={recovering} onClick={() => void recover(true)}>
                {t("studio.renew")}
              </Button>
            )}
          </div>
        </section>
      )}
      {auto.pending && <p role="status">{t("studio.online")}…</p>}
      {(auto.failed || auto.missing) && (
        <p role="status">{t("studio.noAutoMatch")}</p>
      )}
      {(auto.data || localTrack) && (
        <div className="actions">
          <small>{auto.data?.name || t("studio.captions")}</small>
          {auto.data?.changes.map((c) => (
            <small key={c.at}>
              {t("Auto")} · {new Date(c.at).toISOString().slice(11, 19)} →{" "}
              {c.delay > 0 ? "+" : ""}
              {c.delay / 1000} s
            </small>
          ))}
          <Button
            onClick={() => {
              setLocalTrack(undefined);
              setSubtitleIndex(0);
            }}
          >
            {t("studio.noCaptions")}
          </Button>
        </div>
      )}
      {(error || (isTorrentHash(hash) && (!!subtitle || !!subtitleIndex))) && (
        <PlaybackLinks
          title={title}
          mediaPath={path}
          customCaption={subtitleIndex ? undefined : subtitle}
          customDelay={delay}
          customFrom={delayFrom}
          url={torrentsApi.getStreamUrl(hash, index)}
          subtitleIndex={subtitleIndex}
          startSeconds={lastTime.current}
        />
      )}
      {!!(
        subtitleError ||
        (available.error &&
          series?.captions &&
          manualSubtitle === undefined &&
          !localTrack)
      ) && (
        <div role="alert">
          <p>{t("torrent.sidecars.deferred")}</p>
          <Button
            onClick={() =>
              available.error
                ? void available.refetch()
                : setSubtitleAttempt((value) => value + 1)
            }
          >
            {t("WAF.Retry")}
          </Button>
        </div>
      )}
      {settings.data?.TrackTimecode === false && (
        <small>
          {t("settings.fields.TrackTimecode")} · {t("studio.tracking")}
        </small>
      )}
      {navigationFailed && <p role="alert">{t("status.requestFailed")}</p>}
      {positionError && (
        <p role="status">
          {t(conflict ? "sync.conflict" : "recent.positionFailed")}
          <Button
            onClick={() => {
              setReconnect((x) => x + 1);
              setPositionError(false);
            }}
          >
            {t(conflict ? "sync.takeover" : "WAF.Retry")}
          </Button>
        </p>
      )}
      {audioTracks.length > 1 && (
        <label className="field">
          {t("GStreamer.AudioTrack")}
          <select
            value={playingAudio}
            onChange={(event) => {
              if (video && video.readyState >= 1)
                resumeTime.current = origin.current + video.currentTime;
              const choice = Number(event.target.value);
              setAudio(choice);
              if (remember)
                onRemember?.({ ...series, audio: languageForAudio(choice) });
            }}
          >
            <option value={-1}>{t("GStreamer.AudioLangDefault")}</option>
            {audioTracks.map((track) => (
              <option key={track.Index} value={track.Index}>
                {[track.Title, track.Language, track.Codec]
                  .filter(Boolean)
                  .join(" · ") || track.Index + 1}
              </option>
            ))}
          </select>
        </label>
      )}
      {tracks.length > 0 && (
        <label className="field">
          {t("torrent.subtitles")}
          <select
            value={selected}
            onChange={(e) => {
              const value = Number(e.target.value);
              if (hlsRef.current) hlsRef.current.subtitleTrack = value;
              setSelected(value);
            }}
          >
            <option value={-1}>{t("status.disabled")}</option>
            {tracks.map((track) => (
              <option key={track.id} value={track.id}>
                {track.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="actions">
        {skip === "intro" && (
          <Button
            onClick={() => {
              if (video)
                video.currentTime = Math.max(
                  0,
                  (series?.openingEnd || 0) - origin.current,
                );
            }}
          >
            {t("studio.skipIntro")}
          </Button>
        )}
        {skip === "credits" && next && (
          <Button
            onClick={() => {
              void viewedApi
                .complete(hash, index, true)
                .catch(() => setPositionError(true));
              next();
            }}
          >
            {t("studio.skipCredits")}
          </Button>
        )}
        {previous && <Button onClick={previous}>← {t("studio.prev")}</Button>}
        <Button
          onClick={() => {
            if (origin.current) {
              resumeTime.current = 0;
              setMode("direct");
            } else if (video) video.currentTime = 0;
          }}
        >
          {t("studio.restart")}
        </Button>
        {next && (
          <Button onClick={next}>
            {t("studio.next")} → {countdown}
          </Button>
        )}
        {countdown !== undefined && (
          <Button onClick={() => setCountdown(undefined)}>
            {t("studio.cancel")}
          </Button>
        )}
      </div>
      <label className="field">
        {t("torrent.subtitles")} · WebVTT
        <input
          type="file"
          accept=".vtt,text/vtt"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file && file.size <= 8 * 1024 * 1024)
              importTrack(
                URL.createObjectURL(new Blob([file], { type: "text/vtt" })),
              );
          }}
        />
      </label>
      <Suspense fallback={null}>
        <CaptionPanel
          hash={hash}
          index={index}
          path={path}
          value={subtitleIndex || undefined}
          onChange={(id) => {
            setLocalTrack(undefined);
            setSubtitleIndex(id ?? 0);
            if (remember)
              onRemember?.({
                ...series,
                captions: languageForCaption(id),
                group: groupFor(id),
              });
          }}
          onStored={() => {
            setLocalTrack(undefined);
            setSubtitleIndex(undefined);
            setOverrideInitial(true);
          }}
          onImport={importTrack}
        />
      </Suspense>
      {(onRemember || series) && (
        <label className="player-option">
          <input
            type="checkbox"
            disabled={!onRemember}
            checked={remember}
            onChange={(event) => {
              onRemember?.(
                event.currentTarget.checked
                  ? {
                      ...series,
                      remember: true,
                      audio: languageForAudio(playingAudio),
                      captions: languageForCaption(subtitleIndex),
                      group: groupFor(subtitleIndex),
                    }
                  : series?.openingEnd || series?.credits
                    ? {
                        remember: false,
                        openingStart: series.openingStart,
                        openingEnd: series.openingEnd,
                        credits: series.credits,
                      }
                    : undefined,
              );
            }}
          />
          {t("studio.rememberTracks")}
        </label>
      )}
      {(next || previous) && (
        <details>
          <summary>{t("studio.markers")}</summary>
          <div className="actions">
            {["introFrom", "introTo", "creditsAt"].map((label, i) => {
              const values = markers ?? [
                series?.openingStart ?? 0,
                series?.openingEnd ?? 0,
                series?.credits ?? 0,
              ];
              return (
                <label key={label} className="field">
                  {t("studio." + label)} (s)
                  <input
                    type="number"
                    min={0}
                    max={86400}
                    step={1}
                    value={values[i]}
                    onChange={(e) => {
                      const updated = [...values];
                      updated[i] = Math.round(
                        Math.max(
                          0,
                          Math.min(86400, Number(e.target.value) || 0),
                        ),
                      );
                      setMarkers(updated);
                    }}
                  />
                </label>
              );
            })}
            <Button
              disabled={
                !markers ||
                !onRemember ||
                markers[0]! > markers[1]! ||
                !!(markers[2] && markers[2] <= markers[1]!)
              }
              onClick={() => {
                if (markers)
                  onRemember?.({
                    ...series,
                    remember,
                    openingStart: markers[0],
                    openingEnd: markers[1],
                    credits: markers[2],
                  });
              }}
            >
              {t("Save")}
            </Button>
          </div>
        </details>
      )}
      {saveFailed && <p role="alert">{t("status.requestFailed")}</p>}
      <details>
        <summary>{t("studio.style")}</summary>
        {subtitle && (
          <div className="actions">
            <Button
              disabled={alignment === "busy" || !active}
              onClick={() => void align()}
            >
              {t("studio.align")}
            </Button>
            {score !== undefined && score > 0 && (
              <small>
                {t("studio.correlation")} {score.toFixed(2)}
              </small>
            )}
            {drift && <span role="status">{t("studio.drift")}</span>}
            {prior && (
              <Button
                disabled={!onTiming}
                onClick={() => {
                  onTiming?.(timingKey);
                  setDelay(0);
                }}
              >
                {t("Clear")}
              </Button>
            )}
            {alignment && (
              <span role="status">
                {alignment === "busy" ? t("Loading") : t("studio." + alignment)}{" "}
                {alignment === "matched" && delay + " s"}
              </span>
            )}
          </div>
        )}
        <div className="actions">
          <label>
            {t("studio.captionDelay")}{" "}
            <input
              type="number"
              step="0.1"
              value={delay}
              min="-12"
              max="12"
              onChange={(e) =>
                setDelay(Math.min(12, Math.max(-12, Number(e.target.value))))
              }
            />
          </label>
          {timingKey && subtitle && (
            <>
              <Button
                disabled={!onTiming || !video}
                onClick={() => adjustHere(1)}
              >
                {t("studio.laterHere")} (+{Math.abs(delay) || 0.5} s)
              </Button>
              <Button
                disabled={!onTiming || !video}
                onClick={() => adjustHere(-1)}
              >
                {t("studio.earlierHere")} (−{Math.abs(delay) || 0.5} s)
              </Button>
              {undoTiming?.key === timingKey && (
                <Button
                  disabled={!onTiming}
                  onClick={() => {
                    onTiming?.(timingKey, undoTiming.value);
                    setUndoTiming(undefined);
                  }}
                >
                  {t("studio.undoTiming")}
                </Button>
              )}
            </>
          )}
          {delayFrom > 0 && (
            <small>
              {t("studio.delayFrom")} {Math.floor(delayFrom / 60)}:
              {String(delayFrom % 60).padStart(2, "0")}
            </small>
          )}
          {timingKey && delay !== (savedDelay ?? 0) && (
            <Button
              disabled={!onTiming}
              onClick={() =>
                onTiming?.(
                  timingKey,
                  delay ? { at: delayFrom, score: 0, delay } : undefined,
                )
              }
            >
              {t("Save")}
            </Button>
          )}
          <label>
            Aa {captionSize}%
            <input
              type="range"
              min="60"
              max="220"
              value={captionSize}
              onChange={(e) => setCaptionSize(Number(e.target.value))}
            />
          </label>
          <label>
            ↕ {bottom}%
            <input
              type="range"
              min="0"
              max="95"
              value={bottom}
              onChange={(e) => setBottom(Number(e.target.value))}
            />
          </label>
          <select
            aria-label="Font"
            value={font}
            onChange={(e) => setFont(e.target.value)}
          >
            {["sans-serif", "serif", "monospace"].map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
          <Button aria-pressed={outline} onClick={() => setOutline(!outline)}>
            {t("studio.outline")}
          </Button>
          <Button
            aria-pressed={background}
            onClick={() => setBackground(!background)}
          >
            {t("studio.background")}
          </Button>
        </div>
      </details>
      <a
        className="inline-flex min-h-11 items-center underline"
        href={url}
        target="_blank"
        rel="noreferrer"
      >
        {t("torrent.openStream")}
      </a>
    </Modal>
  );
}
