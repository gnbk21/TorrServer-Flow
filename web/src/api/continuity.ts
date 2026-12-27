import { api, apiClient, ApiError } from "./client";
const root = "/flow/v1/";
export const validIdentity = (hash: string) =>
  /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(hash);
type Session = {
  session_id: string;
  expires_at_ms: number;
  progress: { revision: number };
};
type Sample = { event: string; position_ms: number; duration_ms: number };

// A truncated range can make the browser emit ended. Use the original
// timeline when available, since a remux can reset its own duration.
export function interruptedEnd(
  video: HTMLVideoElement,
  origin: number,
  runtime?: number,
) {
  const duration =
    runtime && runtime > 0
      ? runtime
      : video.dataset.mode === "direct"
        ? video.duration
        : 0;
  return (
    Number.isFinite(duration) &&
    duration > 0 &&
    duration - (origin + video.currentTime) > Math.min(10, duration / 4)
  );
}

export async function correct(hash: string, index: number, action: string) {
  const current = await api.get<{ revision: number }>(
    root + "progress?hash=" + encodeURIComponent(hash) + "&index=" + index,
  );
  return api.post(
    root + "corrections",
    { hash, index, action, expected_revision: current.revision },
    undefined,
    true,
  );
}

// One ordered writer per media element. A superseded tab may only acquire
// another reservation after the user explicitly asks to take over.
export function observePlayback(
  video: HTMLVideoElement,
  hash: string,
  index: number,
  origin: () => number,
  enabled: () => boolean,
  feedback: (failed: boolean, conflict: boolean) => void,
  runtime: () => number | undefined = () => undefined,
) {
  let session: Session | undefined,
    closed = false,
    failed = false,
    started = false,
    busy = false,
    sequence = 0,
    buffering = false;
  const pending: Sample[] = [];
  const stop = () => {
    if (session) {
      const id = session.session_id;
      session = undefined;
      void api.post(root + "sessions/" + id + "/close").catch(() => {});
    }
  };
  async function flush() {
    if (!session || busy || failed) return;
    busy = true;
    try {
      while (pending.length && enabled()) {
        const next = pending.shift()!;
        const path = root + "sessions/" + session.session_id;
        if (session.expires_at_ms < Date.now() + 300000) {
          const updated = await api.post<undefined, Session>(path + "/renew");
          session.expires_at_ms = updated.expires_at_ms;
        }
        const body = JSON.stringify({
          ...next,
          session_id: session.session_id,
          sequence: ++sequence,
          expected_revision: session.progress.revision,
        });
        for (let attempt = 0; ; attempt++) {
          try {
            const response = await apiClient<Pick<Session, "progress">>(
              root + "progress",
              {
                method: "PUT",
                body,
                timeoutMs: 6000,
                keepalive: true,
                manual: true,
              },
            );
            session.progress = response.progress;
            if (!closed) feedback(false, false);
            break;
          } catch (e) {
            if (
              attempt >= 2 ||
              (e instanceof ApiError && e.status < 500 && e.status !== 429)
            )
              throw e;
            await new Promise((resolve) =>
              window.setTimeout(resolve, 500 * (attempt + 1)),
            );
            if (!enabled()) return;
          }
        }
      }
    } catch (error) {
      failed = true;
      if (!closed)
        feedback(
          true,
          error instanceof ApiError && [409, 410].includes(error.status),
        );
    } finally {
      busy = false;
      if (closed || failed) stop();
    }
  }
  function sample(event: string) {
    if (
      closed ||
      failed ||
      !enabled() ||
      video.seeking ||
      video.error ||
      video.readyState < 1 ||
      !Number.isFinite(video.currentTime) ||
      video.currentTime < 0
    )
      return;
    if (event === "playing" && (video.paused || video.ended)) return;
    if (event === "playing") {
      buffering = false;
      started = true;
    }
    if (!started) return;
    if (sequence === 0 && pending.length === 0 && event !== "playing")
      event = "playing";
    const position_ms = Math.round(1000 * (origin() + video.currentTime));
    const duration_ms =
      video.dataset.mode === "direct" &&
      Number.isFinite(video.duration) &&
      video.duration >= video.currentTime
        ? Math.round(1000 * video.duration)
        : 0;
    if (event === "checkpoint" && pending.at(-1)?.event === "checkpoint")
      pending.pop();
    if (pending.length >= 16) pending.splice(1, 1);
    pending.push({ event, position_ms, duration_ms });
    if (event === "ended") started = false;
    void flush();
  }
  const receive = (event: Event) => {
    if (event.type === "waiting") {
      buffering = true;
      return;
    }
    if (event.type === "emptied") {
      started = false;
      return;
    }
    if (event.type === "pause" && (video.ended || buffering)) return;
    if (event.type === "ended" && interruptedEnd(video, origin(), runtime())) {
      sample("pause");
      started = false;
      return;
    }
    sample(event.type);
  };
  const events = ["playing", "pause", "waiting", "emptied", "seeked", "ended"];
  events.forEach((e) => video.addEventListener(e, receive));
  const timer = window.setInterval(() => {
    if (!video.paused && !buffering) sample("checkpoint");
  }, 15000);
  const exit = () => {
    if (!buffering) sample("exit");
  };
  window.addEventListener("pagehide", exit);
  if (!video.paused && video.readyState >= 3) sample("playing");
  void api
    .post<{ hash: string; index: number }, Session>(root + "sessions", {
      hash,
      index,
    })
    .then((s) => {
      session = s;
      void flush();
    })
    .catch(() => {
      failed = true;
      if (!closed) feedback(true, false);
    });
  return () => {
    exit();
    closed = true;
    events.forEach((e) => video.removeEventListener(e, receive));
    window.removeEventListener("pagehide", exit);
    window.clearInterval(timer);
    void flush();
  };
}
