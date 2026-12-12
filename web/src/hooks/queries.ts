import { useCallback, useEffect, useSyncExternalStore } from "react";
import {
  useQuery,
  useQueries,
  useQueryClient,
  QueryClient,
} from "@tanstack/react-query";
import { api, ApiError, pollingDelay } from "../api/client";
import { networkSchema } from "../api/networkSchema";
import { torrentsApi } from "../api/torrents";
import { flowApi, parseObservedFlow } from "../api/flow";
import { runtimeApi } from "../api/runtime";
import { settingsApi } from "../api/settings";
import { libraryApi } from "../api/library";
import type { ActiveSnapshot, LibraryFilter } from "../types/library";
export const queryClient = new QueryClient({
  defaultOptions: {
    mutations: { retry: false },
    queries: {
      retry: (count, error) =>
        !(
          error instanceof ApiError &&
          [400, 401, 403, 404, 429].includes(error.status)
        ) && count < 1,
      retryDelay: (attempt, error) =>
        error instanceof ApiError && error.retryAfterMs > 0
          ? error.retryAfterMs
          : Math.min(1000 * 2 ** attempt, 30000),
      staleTime: 1500,
      refetchOnWindowFocus: true,
      refetchIntervalInBackground: false,
      gcTime: 120_000,
    },
  },
});
const visibilitySubscribers = new Set<() => void>();
const publishVisibility = () =>
  visibilitySubscribers.forEach((notify) => notify());
function subscribeVisibility(notify: () => void) {
  if (!visibilitySubscribers.size)
    document.addEventListener("visibilitychange", publishVisibility);
  visibilitySubscribers.add(notify);
  return () => {
    visibilitySubscribers.delete(notify);
    if (!visibilitySubscribers.size)
      document.removeEventListener("visibilitychange", publishVisibility);
  };
}
export function useVisible() {
  return useSyncExternalStore(
    subscribeVisibility,
    () => !document.hidden,
    () => true,
  );
}
// Disabling polling does not abort an already running request. Read-only
// observers use this gate so hidden pages also release network work promptly.
export function useVisibilityGate(key: readonly unknown[], enabled = true) {
  const visible = useVisible();
  const client = useQueryClient();
  useEffect(() => {
    if (!visible || !enabled)
      void client.cancelQueries({ queryKey: key, exact: true });
  }, [client, key, enabled, visible]);
  return visible && enabled;
}

const sseStateListeners = new Set<() => void>();
const sseSubscriptions = new Map<symbol, string[]>();
let sseConnected = false;
let sseSource: EventSource | null = null;
let sseCurrentKey = "";
let sseDisabledUntil = 0;
let sseReconcileTimer: ReturnType<typeof setTimeout> | undefined;

function notifySSEListeners() {
  sseStateListeners.forEach((listener) => listener());
}

function setSSEConnected(next: boolean) {
  if (sseConnected === next) return;
  sseConnected = next;
  notifySSEListeners();
}

let freshness: ReturnType<typeof setTimeout> | undefined;
function closeSSE() {
  clearTimeout(freshness);
  if (sseReconcileTimer !== undefined) {
    clearTimeout(sseReconcileTimer);
    sseReconcileTimer = undefined;
  }
  if (sseSource) {
    sseSource.close();
    sseSource = null;
    sseCurrentKey = "";
  }
  setSSEConnected(false);
}

function desiredSSEHashesKey(): string {
  const unique = new Set<string>();
  for (const hashes of sseSubscriptions.values()) {
    for (const hash of hashes) {
      if (hash) unique.add(hash);
    }
  }
  return Array.from(unique).sort().slice(0, 32).join(",");
}

function connectSSENow() {
  sseReconcileTimer = undefined;
  if (
    typeof EventSource === "undefined" ||
    typeof document === "undefined" ||
    document.hidden ||
    sseSubscriptions.size === 0 ||
    Date.now() < sseDisabledUntil
  ) {
    closeSSE();
    return;
  }
  const key = desiredSSEHashesKey();
  if (sseSource && key === sseCurrentKey) return;
  if (sseSource) {
    sseSource.close();
    sseSource = null;
    setSSEConnected(false);
  }
  sseCurrentKey = key;
  const endpoint = key
    ? `/flow/events?hashes=${encodeURIComponent(key)}`
    : "/flow/events";
  const source = new EventSource(endpoint, { withCredentials: true });
  sseSource = source;
  let snapshotSequence = 0;
  source.addEventListener("snapshot", (event) => {
    if (sseSource !== source) return;
    snapshotSequence++;
    try {
      const payload = JSON.parse((event as MessageEvent<string>).data) as {
        tray?: unknown;
        network?: unknown;
        flows?: Record<string, unknown>;
      };
      const net = networkSchema.safeParse(payload.network);
      if (!net.success || (!payload.flows && key)) {
        setSSEConnected(false);
        return;
      }
      queryClient.setQueryData(["network"], net.data);
      if (payload.tray && typeof payload.tray === "object") {
        queryClient.setQueryData(["tray"], payload.tray);
      }
      const hashes = key ? key.split(",") : [];
      const sequence = ++snapshotSequence;
      void Promise.all(
        hashes.map(
          async (hash) =>
            [hash, await parseObservedFlow(payload.flows?.[hash])] as const,
        ),
      )
        .then((entries) => {
          if (sseSource !== source || sequence !== snapshotSequence) return;
          for (const [hash, observed] of entries)
            queryClient.setQueryData(["flow", hash], observed);
          setSSEConnected(true);
          clearTimeout(freshness);
          freshness = setTimeout(() => setSSEConnected(false), 15000);
        })
        .catch(() => {
          if (sseSource === source && sequence === snapshotSequence)
            setSSEConnected(false);
        });
    } catch {
      setSSEConnected(false);
    }
  });
  source.onerror = () => {
    if (sseSource !== source) return;
    setSSEConnected(false);
    snapshotSequence++;
    if (source.readyState === EventSource.CLOSED) {
      source.close();
      sseSource = null;
      sseCurrentKey = "";
      sseDisabledUntil = Date.now() + 30_000;
      scheduleSSEReconcile();
    }
  };
}

function scheduleSSEReconcile() {
  if (
    typeof EventSource === "undefined" ||
    typeof document === "undefined" ||
    document.hidden ||
    sseSubscriptions.size === 0
  ) {
    closeSSE();
    return;
  }
  if (sseReconcileTimer !== undefined) {
    clearTimeout(sseReconcileTimer);
  }
  sseReconcileTimer = setTimeout(
    connectSSENow,
    Math.max(150, sseDisabledUntil - Date.now()),
  );
}

function subscribeSSEStore(listener: () => void) {
  sseStateListeners.add(listener);
  return () => {
    sseStateListeners.delete(listener);
  };
}

export function useFlowEvents(hashes: readonly string[] = [], enabled = true) {
  const visible = useVisible();
  const connected = useSyncExternalStore(
    subscribeSSEStore,
    () => sseConnected,
    () => false,
  );
  const hashKey = hashes.filter(Boolean).join(",");
  useEffect(() => {
    if (!visible || !enabled || typeof EventSource === "undefined") {
      scheduleSSEReconcile();
      return;
    }
    const token = Symbol("flow-sse");
    sseSubscriptions.set(token, hashKey ? hashKey.split(",") : []);
    scheduleSSEReconcile();
    return () => {
      sseSubscriptions.delete(token);
      scheduleSSEReconcile();
    };
  }, [visible, enabled, hashKey]);
  return visible && enabled && connected;
}
export function useLibrary() {
  const visible = useVisibilityGate(["torrents"]);
  return useQuery({
    queryKey: ["torrents"],
    queryFn: ({ signal }) => torrentsApi.list(signal),
    enabled: visible,
    refetchInterval: (query) =>
      !visible
        ? false
        : (query.state.data?.length ?? 0) > 200
          ? pollingDelay(5000)
          : query.state.data?.some(
                (t) =>
                  (t.active_readers ?? 0) > 0 || t.stat === 1 || t.stat === 2,
              )
            ? pollingDelay(1000)
            : pollingDelay(5000),
  });
}
export function useLibraryPage(
  filter: LibraryFilter,
  refreshMs = 5000,
  enabled = true,
) {
  const visible = useVisibilityGate(["library", filter]) && enabled;
  return useQuery({
    queryKey: ["library", filter],
    queryFn: ({ signal }) => libraryApi.page(filter, signal),
    enabled: visible,
    refetchInterval: visible ? pollingDelay(refreshMs) : false,
  });
}
export function useActive<T = ActiveSnapshot>(
  select?: (data: ActiveSnapshot) => T,
  poll = true,
) {
  const visible = useVisibilityGate(["active"]);
  return useQuery<ActiveSnapshot, Error, T>({
    queryKey: ["active"],
    queryFn: ({ signal }) => libraryApi.active(signal),
    enabled: visible,
    select,
    refetchOnMount: poll,
    refetchOnWindowFocus: poll,
    refetchOnReconnect: poll,
    refetchInterval: (query) =>
      !visible || !poll
        ? false
        : pollingDelay(query.state.data?.items.length ? 1000 : 5000),
  });
}
export function useActiveTorrent(hash: string) {
  const select = useCallback(
    (data: ActiveSnapshot) =>
      data.items.find((item) => item.torrent.hash === hash),
    [hash],
  );
  // The page owns the polling interval; cards only select from its shared
  // cache. Giving every card a timer can duplicate fast completed requests.
  return useActive(select, false);
}
export function useRuntime() {
  const visible = useVisibilityGate(["runtime"]);
  return useQuery({
    queryKey: ["runtime"],
    queryFn: ({ signal }) => runtimeApi.getStatus(signal),
    enabled: visible,
    refetchInterval: visible ? pollingDelay(5000) : false,
  });
}
export function useNetwork(enabled = true) {
  const visible = useVisibilityGate(["network"]) && enabled;
  const sseConnected = useFlowEvents([], enabled);
  return useQuery({
    queryKey: ["network"],
    queryFn: ({ signal }) => flowApi.getNetwork(signal),
    enabled: visible,
    refetchInterval: visible && !sseConnected ? pollingDelay(5000) : false,
  });
}
export function useSettings(includeDiagnostics = false) {
  const visible = useVisibilityGate(["settings"]);
  return useQuery({
    queryKey: ["settings"],
    queryFn: ({ signal }) => settingsApi.get(signal),
    enabled: visible || includeDiagnostics,
    staleTime: 30_000,
  });
}
export function useConfiguration() {
  const visible = useVisibilityGate(["configuration"]);
  return useQuery({
    queryKey: ["configuration"],
    queryFn: ({ signal }) => settingsApi.state(signal),
    enabled: visible,
    refetchInterval: visible ? pollingDelay(5000) : false,
  });
}
export function useFlow(hash?: string) {
  const visible = useVisibilityGate(["flow", hash], !!hash);
  const sseConnected = useFlowEvents(hash ? [hash] : [], visible);
  return useQuery({
    queryKey: ["flow", hash],
    queryFn: ({ signal }) => flowApi.getStatus(hash!, signal),
    enabled: visible,
    refetchInterval: visible && !sseConnected ? pollingDelay(1000) : false,
  });
}
export function useFlows(hashes: string[]) {
  const visible = useVisible();
  const client = useQueryClient();
  const sseConnected = useFlowEvents(hashes, visible && hashes.length > 0);
  useEffect(() => {
    if (!visible)
      for (const hash of hashes)
        void client.cancelQueries({ queryKey: ["flow", hash], exact: true });
  }, [client, hashes, visible]);
  return useQueries({
    queries: hashes.map((hash) => ({
      queryKey: ["flow", hash],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        flowApi.getStatus(hash, signal),
      enabled: visible,
      refetchInterval: visible && !sseConnected ? pollingDelay(1000) : false,
    })),
  });
}
export function useFlowDiagnostics(hash: string | undefined, enabled: boolean) {
  const visible = useVisible();
  const client = useQueryClient();
  useEffect(() => {
    if (!hash) return;
    const cancel = () => {
      void client.cancelQueries({
        queryKey: ["flow-diagnostics", hash],
        exact: true,
      });
    };
    if (!enabled || !visible) cancel();
    return cancel;
  }, [client, hash, enabled, visible]);
  return useQuery({
    queryKey: ["flow-diagnostics", hash],
    queryFn: ({ signal }) => flowApi.getStatus(hash!, signal, true),
    enabled: enabled && visible && !!hash,
    refetchInterval: enabled && visible ? pollingDelay(3000) : false,
  });
}
export function useVersion() {
  const visible = useVisibilityGate(["version"]);
  return useQuery({
    queryKey: ["version"],
    queryFn: ({ signal }) => runtimeApi.getEcho(signal),
    enabled: visible,
    staleTime: 60_000,
  });
}
export interface CacheState {
  Capacity?: number;
  Filled?: number;
  PiecesLength?: number;
  PiecesCount?: number;
  Pieces?: Record<
    string,
    {
      Id: number;
      Length: number;
      Size: number;
      Completed: boolean;
      Priority: number;
    }
  >;
  Readers?: { Start: number; End: number; Reader: number }[];
}
export function useCache(hash: string, enabled: boolean) {
  const visible = useVisibilityGate(["cache", hash], enabled);
  return useQuery({
    queryKey: ["cache", hash],
    queryFn: ({ signal }) =>
      api.post<{ action: string; hash: string }, CacheState>(
        "/cache",
        { action: "get", hash },
        signal,
      ),
    enabled: visible,
    refetchInterval: visible ? pollingDelay(3000) : false,
  });
}
export async function refreshLibrary() {
  await Promise.all(
    ["torrents", "library", "active", "runtime"].map((key) =>
      queryClient.invalidateQueries({ queryKey: [key] }),
    ),
  );
}
