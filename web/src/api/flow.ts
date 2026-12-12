import { api } from "./client";
import { observeFlow } from "../lib/observation";
import { networkSchema } from "./networkSchema";
import {
  FlowNetworkStatus,
  FlowStatusResponse,
  FlowTrayStatus,
} from "../types/flow";

let flowSchemaLoader:
  Promise<(typeof import("./schemas"))["flowSchema"]> | undefined;

function loadFlowSchema() {
  if (!flowSchemaLoader) {
    flowSchemaLoader = import("./schemas").then((mod) => mod.flowSchema);
  }
  return flowSchemaLoader;
}

export async function parseObservedFlow(
  data: unknown,
  durationMs?: number,
): Promise<FlowStatusResponse> {
  const flowSchema = await loadFlowSchema();
  return observeFlow(
    flowSchema.parse(data) as FlowStatusResponse,
    undefined,
    durationMs,
  );
}

export const flowApi = {
  retryMetadata: (hash: string, signal?: AbortSignal) =>
    api.post(`/flow/metadata-retry/${encodeURIComponent(hash)}`, {}, signal),
  warmup: (
    hash: string,
    file_index: number,
    action: "select" | "cancel" | "auto",
    signal?: AbortSignal,
  ) =>
    api.post<object, NonNullable<FlowStatusResponse["next_episode_warmup"]>>(
      `/flow/warmup/${encodeURIComponent(hash)}`,
      { file_index, action },
      signal,
      true,
    ),
  playbackLink: async (
    hash: string,
    index: number,
    signal?: AbortSignal,
    subtitleIndex?: number,
    kind: "phone" | "share" | "player" | "cast" = "player",
    renewable = false,
  ) => {
    const data = await api.post<
      object,
      {
        path: string;
        expires_at: string;
        subtitle_path?: string;
        id?: string;
        media_type?: string;
        remux_available?: boolean;
      }
    >(
      "/flow/playback-link",
      {
        hash,
        index,
        kind,
        ...(renewable ? { renewable: true } : {}),
        ...(subtitleIndex ? { subtitle_file_index: subtitleIndex } : {}),
      },
      signal,
    );
    if (
      !/^\/flow\/play\/[A-Za-z0-9_.-]+(?:\/media\.[a-z0-9]{1,8})?$/.test(
        data.path,
      ) ||
      (subtitleIndex &&
        (!data.subtitle_path ||
          !/^\/flow\/play\/[A-Za-z0-9_.-]+\/media\.(?:srt|ass|ssa|vtt)$/.test(
            data.subtitle_path,
          ))) ||
      !Number.isFinite(Date.parse(data.expires_at))
    )
      throw new Error("Invalid playback capability response");
    return data;
  },
  getStatus: async (
    hash: string,
    signal?: AbortSignal,
    includeTraces = false,
  ) => {
    const started = performance.now();
    const data = await api.get<unknown>(
      `/flow/status/${encodeURIComponent(hash)}${includeTraces ? "?coverage=true" : "?traces=false"}`,
      signal,
    );
    return parseObservedFlow(data, performance.now() - started);
  },

  getNetwork: (signal?: AbortSignal) =>
    api
      .get<unknown>("/flow/network", signal)
      .then((data) => networkSchema.parse(data) as FlowNetworkStatus),

  getTray: (signal?: AbortSignal) =>
    api.get<FlowTrayStatus>("/flow/tray", signal),

  control: (action: "pause" | "resume", signal?: AbortSignal) =>
    api.post<{ action: string }, FlowTrayStatus>(
      "/flow/control",
      { action },
      signal,
      true,
    ),
};
