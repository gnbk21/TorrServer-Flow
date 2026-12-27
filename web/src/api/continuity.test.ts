import { afterEach, expect, it, vi } from "vitest";
import { interruptedEnd, observePlayback } from "./continuity";
import { api, ApiError } from "./client";
const hash = "a".repeat(40);
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
function mount(conflict = false) {
  vi.useFakeTimers();
  const post = vi.spyOn(api, "post").mockResolvedValue({
    session_id: "first",
    expires_at_ms: Date.now() + 1800000,
    progress: { revision: 17 },
  });
  const reports: Array<Record<string, unknown>> = [];
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    reports.push(JSON.parse(init.body as string));
    if (conflict) throw new ApiError(409, "stale", {});
    return new Response(
      JSON.stringify({ progress: { revision: 17 + reports.length } }),
      { headers: { "Content-Type": "application/json" } },
    );
  });
  const video = document.createElement("video");
  Object.defineProperties(video, {
    paused: { value: false },
    readyState: { value: 2 },
    duration: { value: 100 },
  });
  const feedback = vi.fn();
  const close = observePlayback(
    video,
    hash,
    1,
    () => 40,
    () => true,
    feedback,
  );
  return {
    video,
    post,
    close,
    feedback,
    reports,
    emit: (type: string) => video.dispatchEvent(new Event(type)),
  };
}
it("reserves without writing and uses original time after remux", async () => {
  const { video, close, reports, emit } = mount();
  emit("pause");
  await vi.advanceTimersByTimeAsync(1);
  expect(reports).toHaveLength(0);
  video.currentTime = 3;
  emit("playing");
  video.currentTime = 8;
  emit("seeked");
  emit("waiting");
  await vi.advanceTimersByTimeAsync(16000);
  expect(reports).toMatchObject([
    { position_ms: 43000, duration_ms: 0, sequence: 1, expected_revision: 17 },
    { position_ms: 48000, sequence: 2, expected_revision: 18 },
  ]);
  close();
});
it("never reacquires a stale session in the background", async () => {
  const { post, feedback, close, reports, emit } = mount(true);
  emit("playing");
  await vi.advanceTimersByTimeAsync(31000);
  expect(feedback).toHaveBeenCalledWith(true, true);
  expect(reports.length).toBe(1);
  expect(
    post.mock.calls.filter(([path]) => path === "/flow/v1/sessions"),
  ).toHaveLength(1);
  close();
});

it("retains a resumable bookmark after premature EOF", async () => {
  const { video, close, reports, emit } = mount();
  video.dataset.mode = "direct";
  video.currentTime = 5;
  emit("playing");
  emit("ended");
  await vi.advanceTimersByTimeAsync(1);
  expect(reports.map((r) => r.event)).toEqual(["playing", "pause"]);
  expect(interruptedEnd(video, 94)).toBe(false);
  video.dataset.mode = "remux";
  expect(interruptedEnd(video, 45, 300)).toBe(true);
  expect(interruptedEnd(video, 294, 300)).toBe(false);
  close();
});
