import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { flowApi } from "../../api/flow";
import { Button } from "./Button";
type CastRequest = {
  activeTrackIds?: number[];
  currentTime?: number;
  autoplay: boolean;
};
type CastSession = {
  getMediaSession?: () => {
    playerState?: string;
    pause?: (request: null, ok: () => void, fail: () => void) => void;
    play?: (request: null, ok: () => void, fail: () => void) => void;
    idleReason?: string;
    media?: { contentId?: string };
  } | null;
  getCastDevice?: () => { friendlyName?: string };
  loadMedia: (req: CastRequest) => Promise<unknown>;
};
type Sender = {
  addEventListener?: (type: string, fn: () => void) => void;
  removeEventListener?: (type: string, fn: () => void) => void;
  setOptions: (opts: object) => void;
  getCurrentSession: () => CastSession | null;
  requestSession: () => Promise<void>;
  endCurrentSession: (stop: boolean) => void;
};
type CastWindow = Window & {
  __onGCastApiAvailable?: (ok: boolean) => void;
  cast?: { framework: { CastContext: { getInstance: () => Sender } } };
  chrome?: {
    cast: {
      AutoJoinPolicy: { ORIGIN_SCOPED: string };
      media: {
        DEFAULT_MEDIA_RECEIVER_APP_ID: string;
        Track?: new (
          id: number,
          kind: string,
        ) => {
          trackContentId: string;
          trackContentType: string;
          name: string;
          language: string;
        };
        MediaInfo: new (
          url: string,
          mime: string,
        ) => { metadata?: object; tracks?: object[] };
        LoadRequest: new (info: object) => CastRequest;
        GenericMediaMetadata: new () => { title?: string };
      };
    };
  };
};
const host = window as CastWindow;
let sdk: Promise<Sender> | undefined;
export function castState(session: CastSession | null, target: string) {
  const media = session?.getMediaSession?.();
  if (!target || media?.media?.contentId !== target) return "";
  return media.playerState === "PLAYING" || media.playerState === "PAUSED"
    ? media.playerState
    : "";
}
function connect() {
  if (sdk) return sdk;
  sdk = new Promise<Sender>((resolve, reject) => {
    const script = document.createElement("script");
    const timeout = setTimeout(fail, 12000);
    function fail() {
      clearTimeout(timeout);
      script.remove();
      sdk = undefined;
      delete host.__onGCastApiAvailable;
      reject(new Error("Cast unavailable"));
    }
    host.__onGCastApiAvailable = (ok) => {
      if (!ok || !host.cast || !host.chrome?.cast) {
        fail();
        return;
      }
      try {
        const sender = host.cast.framework.CastContext.getInstance();
        sender.setOptions({
          receiverApplicationId:
            host.chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
          autoJoinPolicy: host.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED,
        });
        clearTimeout(timeout);
        delete host.__onGCastApiAvailable;
        resolve(sender);
      } catch {
        fail();
      }
    };
    script.src =
      "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";
    script.referrerPolicy = "no-referrer";
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return sdk;
}
export default function CastButton({
  base,
  hash,
  index,
  title,
  start,
  track,
}: {
  base: string;
  hash: string;
  index: number;
  title?: string;
  start?: number;
  track?: number;
}) {
  const { t } = useTranslation();
  const [sender, setSender] = useState<Sender>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [state, setState] = useState("");
  const sent = !!state;
  const [controllable, setControllable] = useState(false);
  const generation = useRef(0);
  useEffect(() => {
    generation.current++;
    setTarget("");
    setBusy(false);
    setError(false);
    setState("");
    setControllable(false);
    return () => {
      generation.current++;
    };
  }, [hash, index, base, track]);
  const [receiver, setReceiver] = useState("");
  const [target, setTarget] = useState("");
  useEffect(() => {
    if (!sender) return;
    function observe() {
      const session = sender?.getCurrentSession();
      const media = session?.getMediaSession?.();
      setReceiver(session?.getCastDevice?.()?.friendlyName || "");
      if (
        target &&
        media?.media?.contentId === target &&
        media.idleReason === "ERROR"
      )
        setError(true);
      setState(castState(session ?? null, target));
      setControllable(!!(media?.play && media.pause));
    }
    observe();
    sender.addEventListener?.("sessionstatechanged", observe);
    const timer = setInterval(observe, 2500);
    return () => {
      clearInterval(timer);
      sender.removeEventListener?.("sessionstatechanged", observe);
    };
  }, [sender, target]);
  async function run() {
    const attempt = ++generation.current;
    const current = () => generation.current === attempt;
    setBusy(true);
    setError(false);
    try {
      if (!sender) {
        const connected = await connect();
        if (current()) setSender(connected);
        return;
      }
      if (sent) {
        if (!castState(sender.getCurrentSession(), target)) throw new Error();
        sender.endCurrentSession(true);
        setTarget("");
        setState("");
        return;
      }
      await sender.requestSession();
      if (!current()) return;
      const session = sender.getCurrentSession(),
        media = host.chrome?.cast?.media;
      if (!session || !media) throw new Error();
      const grant = await flowApi.playbackLink(
        hash,
        index,
        undefined,
        track,
        "cast",
        true,
      );
      if (!current() || sender.getCurrentSession() !== session) return;
      const url = new URL(grant.path, base);
      let mime =
        grant.media_type ||
        (/\.webm$/i.test(title || "") ? "video/webm" : "video/mp4");
      const remux =
        grant.remux_available && !["video/mp4", "video/webm"].includes(mime);
      if (remux) {
        url.searchParams.set("remux", "audio");
        if (start) url.searchParams.set("start", String(start));
        mime = "video/mp4";
      }
      const info = new media.MediaInfo(url.href, mime);
      if (grant.subtitle_path && media.Track && !remux) {
        const subtitles = new media.Track(1, "TEXT");
        const vtt = new URL(grant.subtitle_path, base);
        vtt.searchParams.set("format", "vtt");
        subtitles.trackContentId = vtt.href;
        subtitles.trackContentType = "text/vtt";
        subtitles.name = t("torrent.subtitles");
        subtitles.language = "und";
        info.tracks = [subtitles];
      }
      const metadata = new media.GenericMediaMetadata();
      metadata.title = title || "Flow";
      info.metadata = metadata;
      const req = new media.LoadRequest(info);
      req.autoplay = true;
      if (info.tracks) req.activeTrackIds = [1];
      req.currentTime = remux ? 0 : start || 0;
      // A LOAD acknowledgement can precede creation of the media session.
      // Only this attempt and this exact media URL may own receiver controls.
      let deadline: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          session.loadMedia(req),
          new Promise<never>((_, reject) => {
            deadline = setTimeout(() => reject(new Error()), 15000);
          }),
        ]);
      } finally {
        clearTimeout(deadline);
      }
      for (let n = 0; n < 60 && current(); n++) {
        if (sender.getCurrentSession() !== session) throw new Error();
        const mediaState = castState(session, url.href);
        if (mediaState) {
          setTarget(url.href);
          setState(mediaState);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      if (current()) throw new Error();
    } catch {
      if (current()) setError(true);
    } finally {
      if (current()) setBusy(false);
    }
  }
  return (
    <>
      {sent && controllable && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            const session = sender?.getCurrentSession();
            if (!session || castState(session, target) !== state) return;
            const media = session.getMediaSession?.();
            const op = state === "PLAYING" ? media?.pause : media?.play;
            const attempt = generation.current;
            op?.call(
              media,
              null,
              () => {
                if (attempt === generation.current)
                  setState(castState(session, target));
              },
              () => {
                if (attempt === generation.current) setError(true);
              },
            );
          }}
        >
          {state === "PLAYING" ? t("sync.castPause") : t("sync.castPlay")}
        </Button>
      )}
      {window.isSecureContext === false && (
        <small>{t("sync.castSecure")}</small>
      )}
      <Button
        variant="outline"
        disabled={busy || window.isSecureContext === false}
        onClick={() => void run()}
      >
        {sent
          ? t("studio.stopCast")
          : sender
            ? t("studio.castTo")
            : "Chromecast"}
      </Button>
      {receiver && <small role="status">{receiver}</small>}
      {error && <span role="alert">{t("studio.screenError")}</span>}
    </>
  );
}
