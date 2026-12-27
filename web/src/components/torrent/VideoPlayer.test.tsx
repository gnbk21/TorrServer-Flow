import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, it, expect, vi } from "vitest";
import {
  render,
  waitFor,
  cleanup,
  fireEvent,
  act,
} from "@testing-library/react";
import { screen } from "@testing-library/react";
import VideoPlayer from "./VideoPlayer";
import { integrationsApi } from "../../api/integrations";
import { api } from "../../api/client";
import { viewedApi } from "../../api/viewed";
const preferences = vi.hoisted(() => ({ tracking: false }));
vi.mock("./CaptionPanel", () => ({ default: () => null }));
vi.mock("../../hooks/queries", () => ({
  useSettings: () => ({ data: { TrackTimecode: preferences.tracking } }),
}));
vi.mock("../../api/viewed", () => ({
  viewedApi: {
    complete: vi.fn().mockResolvedValue(undefined),
    report: vi.fn().mockResolvedValue(undefined),
  },
}));
const engine = vi.hoisted(() => ({
  loadSource: vi.fn(),
  attachMedia: vi.fn(),
  on: vi.fn(),
  destroy: vi.fn(),
}));
vi.mock("hls.js", () => ({
  default: class {
    static isSupported() {
      return true;
    }
    static Events = {
      ERROR: "error",
      SUBTITLE_TRACKS_UPDATED: "tracks",
      SUBTITLE_TRACK_SWITCH: "switch",
    };
    static ErrorDetails = { MANIFEST_LOAD_ERROR: "manifest" };
    static ErrorTypes = { NETWORK_ERROR: "network", MEDIA_ERROR: "media" };
    loadSource = engine.loadSource;
    attachMedia = engine.attachMedia;
    on = engine.on;
    destroy = engine.destroy;
  },
}));
vi.mock("../../api/integrations", async (importOriginal) => ({
  integrationsApi: {
    ...(await importOriginal<typeof import("../../api/integrations")>())
      .integrationsApi,
    getRemuxStatus: vi.fn().mockResolvedValue({ available: true }),
    getGst: vi.fn(),
    getGstProbe: vi.fn().mockResolvedValue({ Tracks: [] }),
  },
}));
vi.mock("../../api/client", () => ({
  api: { get: vi.fn().mockResolvedValue("OK") },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
const props = {
  url: "http://localhost/stream?index=2",
  title: "Episode",
  hash: "abc",
  index: 2,
  path: "episode.mkv",
  onClose: vi.fn(),
};
beforeEach(() => {
  preferences.tracking = false;
  vi.clearAllMocks();
  vi.mocked(integrationsApi.getGstProbe).mockResolvedValue({ Tracks: [] });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "canPlayType").mockReturnValue("");
});
it("waits for cold discovery and cancels it when the player closes", async () => {
  vi.mocked(integrationsApi.getGst).mockResolvedValue({ built_in: true });
  let finish!: (value: { Tracks: [] }) => void;
  let signal: AbortSignal | undefined;
  vi.mocked(integrationsApi.getGstProbe).mockImplementation(
    (_hash, _index, requestSignal) => {
      signal = requestSignal;
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
  );
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <VideoPlayer {...props} />
    </QueryClientProvider>,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "torrent.compatibility.gstMode" }),
  );
  await waitFor(() =>
    expect(integrationsApi.getGstProbe).toHaveBeenCalledOnce(),
  );
  expect(engine.loadSource).not.toHaveBeenCalled();
  view.unmount();
  expect(signal?.aborted).toBe(true);
  finish({ Tracks: [] });
  await Promise.resolve();
  await Promise.resolve();
  expect(engine.loadSource).not.toHaveBeenCalled();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it("uses GST for MKV with the server audio preference and destroys HLS on close", async () => {
  vi.mocked(integrationsApi.getGst).mockResolvedValue({
    built_in: true,
    config: {},
  });
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <VideoPlayer {...props} />
    </QueryClientProvider>,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "torrent.compatibility.gstMode" }),
  );
  await waitFor(() =>
    expect(engine.loadSource).toHaveBeenCalledWith(
      expect.stringContaining("/gst/abc/master.m3u8?index=2&audio=-1"),
    ),
  );
  view.unmount();
  expect(engine.destroy).toHaveBeenCalledOnce();
  expect(document.querySelector("video")).toBeNull();
});
it("retains direct playback when the executable has no GST", async () => {
  vi.mocked(integrationsApi.getGst).mockResolvedValue({ built_in: false });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <VideoPlayer {...props} />
    </QueryClientProvider>,
  );
  await waitFor(() =>
    expect(document.querySelector("video")).toHaveAttribute("src", props.url),
  );
  expect(engine.loadSource).not.toHaveBeenCalled();
  expect(integrationsApi.getGst).not.toHaveBeenCalled();
});
it("closing before GST discovery finishes cannot start a late player or heartbeat", async () => {
  let resolve!: (value: { built_in: boolean }) => void;
  vi.mocked(integrationsApi.getGst).mockImplementation(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <VideoPlayer {...props} />
    </QueryClientProvider>,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "torrent.compatibility.gstMode" }),
  );
  view.unmount();
  resolve({ built_in: true });
  await Promise.resolve();
  await Promise.resolve();
  expect(engine.loadSource).not.toHaveBeenCalled();
  expect(api.get).not.toHaveBeenCalled();
});

it("uses an owned VTT blob for subtitles and revokes it when closed", async () => {
  vi.mocked(integrationsApi.getGst).mockResolvedValue({ built_in: false });
  const create = vi.fn<(blob: Blob) => string>(
    () => "blob:http://localhost/owned-subtitle",
  );
  const revoke = vi.fn();
  vi.stubGlobal(
    "URL",
    class extends URL {
      static override createObjectURL = create;
      static override revokeObjectURL = revoke;
    },
  );
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <VideoPlayer {...props} />
    </QueryClientProvider>,
  );
  const file = new File(["<script>untrusted</script>"], "owned.vtt", {
    type: "text/html",
  });
  fireEvent.change(document.querySelector('input[type="file"]')!, {
    target: { files: [file] },
  });
  await waitFor(() => expect(create).toHaveBeenCalledOnce());
  expect(create.mock.calls[0]![0]).toBeInstanceOf(Blob);
  expect(create.mock.calls[0]![0].type).toBe("text/vtt");
  expect(document.querySelector("track")).toHaveAttribute(
    "src",
    "blob:http://localhost/owned-subtitle",
  );
  view.unmount();
  expect(revoke).toHaveBeenCalledWith("blob:http://localhost/owned-subtitle");
});

it("reports actual position every five seconds and on pause/close only with tracking enabled", async () => {
  preferences.tracking = true;
  vi.useFakeTimers();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <VideoPlayer {...props} />
    </QueryClientProvider>,
  );
  const video = document.querySelector("video")!;
  Object.defineProperty(video, "readyState", { value: 1, configurable: true });
  Object.defineProperty(video, "paused", { value: false, configurable: true });
  video.currentTime = 42;
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5000);
  });
  expect(viewedApi.report).toHaveBeenCalledWith(props.hash, 2, 42, false);
  Object.defineProperty(video, "duration", { value: 7260, configurable: true });
  video.dataset.mode = "direct";
  video.currentTime = 46;
  await act(async () => {
    fireEvent.pause(video);
    await Promise.resolve();
  });
  expect(viewedApi.report).toHaveBeenCalledWith(props.hash, 2, 46, false, 7260);
  video.currentTime = 47;
  view.unmount();
  expect(viewedApi.report).toHaveBeenCalledWith(props.hash, 2, 47, true, 7260);
});
it("does not silently enable position reporting", async () => {
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <VideoPlayer {...props} />
    </QueryClientProvider>,
  );
  const video = document.querySelector("video")!;
  Object.defineProperty(video, "readyState", { value: 1, configurable: true });
  video.currentTime = 60;
  fireEvent.pause(video);
  view.unmount();
  expect(viewedApi.report).not.toHaveBeenCalled();
});

it("switches to FFmpeg audio-AAC remux mode when selected", async () => {
  vi.mocked(integrationsApi.getRemuxStatus).mockResolvedValue({
    available: true,
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <VideoPlayer {...props} />
    </QueryClientProvider>,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "torrent.compatibility.remuxMode" }),
  );
  await waitFor(() =>
    expect(document.querySelector("video")).toHaveAttribute(
      "src",
      expect.stringContaining("/play/abc/2?remux=audio"),
    ),
  );
});

it("retains the latest pause/close position behind a slow report without replaying it", async () => {
  preferences.tracking = true;
  let finish: () => void = () => {};
  vi.mocked(viewedApi.report).mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <VideoPlayer {...props} />
    </QueryClientProvider>,
  );
  const video = document.querySelector("video")!;
  Object.defineProperty(video, "readyState", { value: 1, configurable: true });
  video.currentTime = 42;
  fireEvent.pause(video);
  video.currentTime = 46;
  fireEvent.pause(video);
  video.currentTime = 47;
  view.unmount();
  expect(viewedApi.report).toHaveBeenCalledTimes(1);
  await act(async () => {
    finish();
  });
  expect(viewedApi.report).toHaveBeenCalledTimes(2);
  expect(viewedApi.report).toHaveBeenLastCalledWith(props.hash, 2, 47, true);
});

it("keeps the original scene after keyframe pre-roll, report and return to direct", async () => {
  preferences.tracking = true;
  vi.spyOn(integrationsApi, "remuxOrigin").mockResolvedValueOnce({
    origin: 118,
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <VideoPlayer {...props} />
    </QueryClientProvider>,
  );
  const v = document.querySelector("video")!;
  Object.defineProperty(v, "readyState", { value: 1, configurable: true });
  v.currentTime = 121;
  fireEvent.click(
    screen.getByRole("button", { name: "torrent.compatibility.remuxMode" }),
  );
  await waitFor(() => expect(v.src).toContain("start=121"));
  fireEvent.loadedMetadata(v);
  expect(v.currentTime).toBe(3);
  v.currentTime = 10;
  fireEvent.pause(v);
  await waitFor(() =>
    expect(viewedApi.report).toHaveBeenCalledWith("abc", 2, 128, false),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "torrent.compatibility.directMode" }),
  );
  await waitFor(() => expect(v.src).toBe(props.url));
  fireEvent.loadedMetadata(v);
  expect(v.currentTime).toBe(128);
});

it("keeps two simultaneous conversion viewers on separate tasks", async () => {
  vi.mocked(integrationsApi.getGst).mockResolvedValue({ built_in: true });
  for (const index of [2, 3]) {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <VideoPlayer {...props} index={index} />
      </QueryClientProvider>,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "torrent.compatibility.gstMode" }),
    );
    await waitFor(() =>
      expect(engine.loadSource).toHaveBeenCalledTimes(index - 1),
    );
  }
  const ids = engine.loadSource.mock.calls.map(([url]) =>
    new URL(url).searchParams.get("sid"),
  );
  expect(new Set(ids).size).toBe(2);
  ids.forEach((id) => expect(id).toMatch(/^[0-9a-f]{24}$/));
});

it("does not start an automatic countdown when disabled and attempts playback on a follow-up", async () => {
  const play = vi
    .spyOn(HTMLMediaElement.prototype, "play")
    .mockResolvedValue(undefined);
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn() });
  const next = vi.fn();
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <VideoPlayer {...props} next={next} followUp />
    </QueryClientProvider>,
  );
  const video = view.baseElement.querySelector("video")!;
  fireEvent.loadedMetadata(video);
  fireEvent.loadedMetadata(video);
  expect(play).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("checkbox", { name: "studio.autoplay" }));
  fireEvent.ended(video);
  expect(screen.queryByRole("button", { name: "studio.cancel" })).toBeNull();
  expect(next).not.toHaveBeenCalled();
});
it("waits for playback events before reporting a screen change and recovers after denial", async () => {
  const video = document.createElement("video");
  const remote = Object.assign(new EventTarget(), {
    prompt: vi
      .fn()
      .mockRejectedValue(new DOMException("Unavailable", "NotSupportedError")),
    state: "disconnected",
  });
  Object.defineProperty(video, "remote", { value: remote });
  const request = vi.fn().mockResolvedValue({});
  Object.defineProperty(video, "requestPictureInPicture", { value: request });
  Object.defineProperty(document, "pictureInPictureEnabled", {
    configurable: true,
    value: true,
  });
  try {
    const { ScreenControls } = await import("./ScreenControls");
    const view = render(<ScreenControls video={video} ready />);
    const pip = screen.getByRole("button", { name: "studio.pip" });
    fireEvent.click(pip);
    expect(request).toHaveBeenCalledOnce();
    expect(pip).toHaveAttribute("aria-pressed", "false");
    Object.defineProperty(document, "pictureInPictureElement", {
      configurable: true,
      value: video,
    });
    fireEvent(video, new Event("enterpictureinpicture"));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "studio.pipExit" }),
      ).toBeEnabled(),
    );
    const cast = screen.getByRole("button", { name: "studio.cast" });
    fireEvent.click(cast);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "studio.screenError",
    );
    expect(cast).toHaveAttribute("aria-pressed", "false");
    view.unmount();
  } finally {
    Reflect.deleteProperty(document, "pictureInPictureElement");
    Reflect.deleteProperty(document, "pictureInPictureEnabled");
  }
});

it("uses a file-specific adaptive playlist for probed SDR media", async () => {
  const hash = "a".repeat(40);
  vi.mocked(api.get).mockResolvedValue({
    known: true,
    media: {
      duration_seconds: 105,
      tracks: [{ type: "video", codec: "h264", bit_depth: 8 }],
    },
  });
  try {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <VideoPlayer {...props} hash={hash} />
      </QueryClientProvider>,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "runway.adaptive" }),
    );
    await waitFor(() =>
      expect(engine.loadSource).toHaveBeenCalledWith(
        "/flow/adaptive/" + hash + "/2/master.m3u8",
      ),
    );
  } finally {
    vi.mocked(api.get).mockResolvedValue("OK");
  }
});
