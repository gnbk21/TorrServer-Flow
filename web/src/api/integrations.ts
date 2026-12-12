import { z } from "zod";
import { api } from "./client";
import type { TMDBSettings } from "../types/settings";
export interface WafSettings {
  whitelist: string;
  blacklist: string;
  referers: string;
  default_referers_enabled: boolean;
  default_referers: string[];
  ip_enabled: boolean;
  referer_enabled: boolean;
  read_only: boolean;
  warnings: { list: string; line?: number; code: string; reason?: string }[];
}
export const storageSchema = z.object({
  settings: z.enum(["json", "bbolt"]),
  viewed: z.enum(["json", "bbolt"]),
  revision: z.string().optional(),
});
export interface StorageSettings {
  settings: "json" | "bbolt";
  viewed: "json" | "bbolt";
}
export interface GstSettings {
  built_in: boolean;
  config?: Record<string, string | number | boolean>;
  defaults?: Record<string, string | number | boolean>;
}
export interface GstHealth {
  found: boolean;
  available: boolean;
  works: boolean;
  version?: string;
  error?: string;
}
export interface GstProbe {
  Tracks: {
    Index: number;
    Type: string;
    Title: string;
    Language: string;
    Codec: string;
  }[];
}
export const integrationsApi = {
  getGstMasterUrl: (hash: string, index: number, audio = -1, sid?: string) =>
    `${window.location.origin}/gst/${encodeURIComponent(hash)}/master.m3u8?${new URLSearchParams({ index: String(index), audio: String(audio), ...(sid ? { sid } : {}) })}`,
  getGstHeartbeat: (hash: string, signal?: AbortSignal) =>
    api.get(`/gst/${encodeURIComponent(hash)}/heartbeat`, signal),
  getGstHealth: (signal?: AbortSignal) =>
    api.get<Record<string, GstHealth>>("/gst/echo", signal),
  getGstProbe: (hash: string, index: number, signal?: AbortSignal) =>
    api.get<GstProbe>(
      `/gst/${encodeURIComponent(hash)}/probe?index=${index}`,
      signal,
      // Server budget: two 33-second attempts plus 45-second cold warmup.
      120_000,
    ),
  testTorznab: (host: string, key = "", signal?: AbortSignal) =>
    api.post<
      { host: string; key: string },
      { success: boolean; error?: string; state?: string }
    >("/torznab/test", { host, key }, signal),
  testJacred: (host: string, key = "", signal?: AbortSignal) =>
    api.post<
      { host: string; key: string },
      { success: boolean; error?: string; state?: string }
    >("/jacred/test", { host, key }, signal),
  getWAF: (signal?: AbortSignal) => api.get<WafSettings>("/waf", signal),
  updateWAF: (
    data: Pick<
      WafSettings,
      "whitelist" | "blacklist" | "referers" | "default_referers_enabled"
    >,
    signal?: AbortSignal,
  ) => api.post<typeof data, WafSettings>("/waf", data, signal),
  getTMDB: (signal?: AbortSignal) =>
    api.get<TMDBSettings>("/tmdb/settings", signal),
  getStorage: (signal?: AbortSignal) =>
    api
      .get("/storage/settings", signal)
      .then((data) => storageSchema.parse(data)),
  setStorage: (data: StorageSettings, revision = "") =>
    api.post("/storage/settings", {
      settings: data.settings,
      viewed: data.viewed,
      revision,
    }),
  getRemuxStatus: (signal?: AbortSignal) =>
    api.get<{ available: boolean }>("/flow/remux", signal),
  remuxOrigin: (
    hash: string,
    index: number,
    start: number,
    signal: AbortSignal,
  ) =>
    api.get<{ origin: number }>(
      "/flow/remux?" +
        new URLSearchParams({
          hash,
          index: String(index),
          start: start.toFixed(3),
        }),
      signal,
      10000,
    ),
  getRemuxPlayUrl: (
    hash: string,
    index: number,
    audio = -1,
    startSeconds = 0,
    sessionToken?: string,
  ) => {
    const params = new URLSearchParams({ remux: "audio" });
    if (audio >= 0) params.set("audio", String(audio));
    if (startSeconds > 0) params.set("start", startSeconds.toFixed(3));
    if (sessionToken) params.set("ss", sessionToken);
    return `${window.location.origin}/play/${encodeURIComponent(hash)}/${index}?${params}`;
  },
  getGst: (signal?: AbortSignal) =>
    api.get<GstSettings>("/gst/settings", signal),
  setGst: (config: NonNullable<GstSettings["config"]>) =>
    api.post("/gst/settings", { action: "set", config }),
};
