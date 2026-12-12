import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import {
  useFlowEvents,
  useFlowDiagnostics,
  useFlow,
  useActiveTorrent,
  useActive,
  useSettings,
  useConfiguration,
  useVersion,
} from "./queries";
import { flowApi } from "../api/flow";
import { libraryApi } from "../api/library";
import type { ActiveSnapshot } from "../types/library";
import { settingsApi } from "../api/settings";
import { runtimeApi } from "../api/runtime";
import { api } from "../api/client";
import { useExternalMediaBase } from "./mediaBase";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function fixture() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  let signal: AbortSignal | undefined;
  const request = vi
    .spyOn(flowApi, "getStatus")
    .mockImplementation((_, incoming) => {
      signal = incoming;
      return new Promise((_, reject) =>
        incoming?.addEventListener(
          "abort",
          () => reject(new DOMException("Cancelled", "AbortError")),
          { once: true },
        ),
      );
    });
  return { client, wrapper, request, signal: () => signal };
}

it.each([
  {
    name: "settings",
    hook: useSettings,
    spy: () => vi.spyOn(settingsApi, "get"),
  },
  {
    name: "configuration",
    hook: useConfiguration,
    spy: () => vi.spyOn(settingsApi, "state"),
  },
  {
    name: "version",
    hook: useVersion,
    spy: () => vi.spyOn(runtimeApi, "getEcho"),
  },
  {
    name: "external media base",
    hook: useExternalMediaBase,
    spy: () => vi.spyOn(api, "get"),
  },
])(
  "gates and cancels read-only $name work on visibility changes",
  async (item) => {
    const f = fixture();
    let hidden = true;
    let signal: AbortSignal | undefined;
    vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
    const request = item.spy();
    request.mockImplementation((...args: unknown[]) => {
      signal = args.at(-1) as AbortSignal;
      return new Promise<never>((_, reject) =>
        signal?.addEventListener(
          "abort",
          () => reject(new DOMException("Cancelled", "AbortError")),
          { once: true },
        ),
      );
    });
    const useObserver = item.hook;
    renderHook(() => useObserver(), { wrapper: f.wrapper });
    expect(request).not.toHaveBeenCalled();
    act(() => {
      hidden = false;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() => expect(request).toHaveBeenCalledOnce());
    act(() => {
      hidden = true;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() => expect(signal?.aborted).toBe(true));
    expect(request).toHaveBeenCalledOnce();
    f.client.clear();
  },
);

it("cancels a diagnostic request when its drawer closes", async () => {
  const f = fixture();
  const hook = renderHook(
    ({ enabled }) => useFlowDiagnostics("fixture", enabled),
    { wrapper: f.wrapper, initialProps: { enabled: true } },
  );
  await waitFor(() => expect(f.request).toHaveBeenCalledOnce());
  hook.rerender({ enabled: false });
  await waitFor(() => expect(f.signal()?.aborted).toBe(true));
  f.client.clear();
});

it("cancels on backgrounding and resumes only when visible", async () => {
  const f = fixture();
  let hidden = false;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  renderHook(() => useFlowDiagnostics("fixture", true), { wrapper: f.wrapper });
  await waitFor(() => expect(f.request).toHaveBeenCalledOnce());
  act(() => {
    hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await waitFor(() => expect(f.signal()?.aborted).toBe(true));
  expect(f.request).toHaveBeenCalledOnce();
  act(() => {
    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await waitFor(() => expect(f.request).toHaveBeenCalledTimes(2));
  f.client.clear();
});

it("aborts compact Flow work on backgrounding and starts no hidden request", async () => {
  const f = fixture();
  let hidden = true;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  renderHook(() => useFlow("fixture"), { wrapper: f.wrapper });
  expect(f.request).not.toHaveBeenCalled();
  act(() => {
    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await waitFor(() => expect(f.request).toHaveBeenCalledOnce());
  act(() => {
    hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await waitFor(() => expect(f.signal()?.aborted).toBe(true));
  f.client.clear();
});

it("isolates an idle card from another torrent's live updates using one batched query", async () => {
  const f = fixture();
  const snapshot = (bytes: number): ActiveSnapshot =>
    ({
      sampled_at: new Date().toISOString(),
      items: [
        {
          torrent: {
            hash: "playing",
            title: "Fixture",
            stat: 3,
            download_speed: bytes,
          },
          status: { hash: "playing" },
        },
      ],
    }) as ActiveSnapshot;
  f.client.setQueryData(["active"], snapshot(1));
  const request = vi.spyOn(libraryApi, "active").mockResolvedValue(snapshot(1));
  let idleRenders = 0;
  const idle = renderHook(
    () => {
      idleRenders++;
      return useActiveTorrent("idle").data;
    },
    { wrapper: f.wrapper },
  );
  const playing = renderHook(() => useActiveTorrent("playing").data, {
    wrapper: f.wrapper,
  });
  const complete = renderHook(() => useActive().data, { wrapper: f.wrapper });
  await waitFor(() => expect(request).toHaveBeenCalledOnce());
  const before = idleRenders;
  act(() => f.client.setQueryData(["active"], snapshot(2)));
  await waitFor(() =>
    expect(complete.result.current?.items[0]?.torrent.download_speed).toBe(2),
  );
  expect(playing.result.current?.torrent.download_speed).toBe(2);
  expect(idle.result.current).toBeUndefined();
  expect(idleRenders).toBe(before);
  expect(request).toHaveBeenCalledOnce();
  f.client.clear();
});

it("keeps one polling owner when multiple cards observe the shared snapshot", async () => {
  vi.useFakeTimers();
  const f = fixture();
  const data: ActiveSnapshot = {
    sampled_at: new Date().toISOString(),
    items: [
      {
        torrent: { hash: "playing", title: "Fixture", stat: 3 },
        status: { hash: "playing" },
      },
    ],
  };
  const request = vi.spyOn(libraryApi, "active").mockResolvedValue(data);
  renderHook(
    () => {
      useActive();
      useActiveTorrent("idle");
      useActiveTorrent("playing");
      useActiveTorrent("other");
    },
    { wrapper: f.wrapper },
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(10);
  });
  expect(request).toHaveBeenCalledOnce();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3000);
  });
  expect(request).toHaveBeenCalledTimes(4);
  f.client.clear();
});

it("rejects malformed event snapshots, restores polling on stale data, and reconnects while idle", async () => {
  vi.useFakeTimers();
  const sources: Stream[] = [];
  class Stream extends EventTarget {
    static CLOSED = 2;
    readyState = 1;
    onerror?: () => void;
    constructor() {
      super();
      sources.push(this);
    }
    close() {
      this.readyState = Stream.CLOSED;
    }
    snapshot(data: string) {
      this.dispatchEvent(new MessageEvent("snapshot", { data }));
    }
  }
  vi.stubGlobal("EventSource", Stream);
  const snapshot = JSON.stringify({
    network: {
      state: "ADDRESS_READY",
      connectivity: "ONLINE",
      addresses: [],
      checked_at: "now",
      changed_at: "now",
      next_check_seconds: 15,
      reannounce_count: 0,
    },
  });
  const hook = renderHook(() => useFlowEvents());
  try {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    const stream = sources[0]!;
    await act(async () => stream.snapshot(snapshot));
    expect(hook.result.current).toBe(true);
    await act(async () => stream.snapshot("{"));
    expect(hook.result.current).toBe(false);
    await act(async () => stream.snapshot(snapshot));
    expect(hook.result.current).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15010);
    });
    expect(hook.result.current).toBe(false);
    act(() => {
      stream.close();
      stream.onerror?.();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30010);
    });
    expect(sources.length).toBe(2);
    await act(async () => sources[1]!.snapshot(snapshot));
    expect(hook.result.current).toBe(true);
  } finally {
    hook.unmount();
    vi.unstubAllGlobals();
  }
});
