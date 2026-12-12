import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Cast, PictureInPicture2 } from "lucide-react";
import { Button } from "../common/Button";

export function ScreenControls({
  video,
  ready,
}: {
  video: HTMLVideoElement;
  ready: boolean;
}) {
  const { t } = useTranslation();
  const [floating, setFloating] = useState(
    document.pictureInPictureElement === video,
  );
  const [remote, setRemote] = useState(video.remote?.state);
  const [failure, setFailure] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const update = () =>
      setFloating(document.pictureInPictureElement === video);
    const connection = () => setRemote(video.remote?.state);
    const reset = () => setFailure(false);
    const events = ["connecting", "connect", "disconnect"];
    video.addEventListener("enterpictureinpicture", update);
    video.addEventListener("leavepictureinpicture", update);
    video.addEventListener("emptied", reset);
    events.forEach((name) => video.remote?.addEventListener(name, connection));
    return () => {
      video.removeEventListener("enterpictureinpicture", update);
      video.removeEventListener("leavepictureinpicture", update);
      video.removeEventListener("emptied", reset);
      events.forEach((name) =>
        video.remote?.removeEventListener(name, connection),
      );
    };
  }, [video]);
  const pip =
    document.pictureInPictureEnabled &&
    !video.disablePictureInPicture &&
    typeof video.requestPictureInPicture === "function";
  const cast =
    !video.disableRemotePlayback && typeof video.remote?.prompt === "function";
  if (!pip && !cast) return null;
  async function switchScreen(kind: "pip" | "cast") {
    setFailure(false);
    setBusy(true);
    try {
      if (kind === "cast") await video.remote.prompt();
      else if (document.pictureInPictureElement === video)
        await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setFailure(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {pip && (
        <Button
          disabled={busy || (!ready && !floating)}
          variant="outline"
          aria-pressed={floating}
          onClick={() => void switchScreen("pip")}
          icon={<PictureInPicture2 size={18} />}
        >
          {t(floating ? "studio.pipExit" : "studio.pip")}
        </Button>
      )}
      {cast && (
        <Button
          disabled={
            busy ||
            remote === "connecting" ||
            (!ready && remote !== "connected")
          }
          variant="outline"
          aria-pressed={remote === "connected"}
          onClick={() => void switchScreen("cast")}
          icon={<Cast size={18} />}
        >
          {t("studio.cast")}
        </Button>
      )}
      {failure && <p role="status">{t("studio.screenError")}</p>}
    </>
  );
}
