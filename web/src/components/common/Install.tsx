import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "./Button";
type InstallEvent = Event & { prompt: () => Promise<void> };
export function Install() {
  const [pending, setPending] = useState<ServiceWorker>();
  const [blocked, setBlocked] = useState(false);
  const [prompt, setPrompt] = useState<InstallEvent>();
  const [online, setOnline] = useState(navigator.onLine);
  const { t } = useTranslation();
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
    let active = true,
      sw: ServiceWorkerRegistration | undefined,
      installing: ServiceWorker | null = null;
    function detect() {
      if (active && navigator.serviceWorker.controller && sw?.waiting)
        setPending(sw.waiting);
    }
    function found() {
      installing?.removeEventListener("statechange", detect);
      installing = sw?.installing ?? null;
      installing?.addEventListener("statechange", detect);
      detect();
    }
    function message(ev: MessageEvent) {
      if (ev.data === "flow-other-tabs") setBlocked(true);
    }
    void navigator.serviceWorker.ready.then((reg) => {
      if (!active) return;
      sw = reg;
      found();
      sw.addEventListener("updatefound", found);
    });
    navigator.serviceWorker.addEventListener("message", message);
    return () => {
      active = false;
      sw?.removeEventListener("updatefound", found);
      installing?.removeEventListener("statechange", detect);
      navigator.serviceWorker.removeEventListener("message", message);
    };
  }, []);
  function apply() {
    if (!pending) return;
    if (document.querySelector("video,audio,[role=dialog]"))
      return setBlocked(true);
    setBlocked(false);
    pending.onstatechange = () => {
      if (
        pending.state === "activated" &&
        !document.querySelector("video,audio,[role=dialog]")
      )
        location.reload();
    };
    pending.postMessage("activate-flow");
  }
  useEffect(() => {
    function prepare(e: Event) {
      e.preventDefault();
      setPrompt(e as InstallEvent);
    }
    function clear() {
      setPrompt(undefined);
    }
    function update() {
      setOnline(navigator.onLine);
    }
    window.addEventListener("beforeinstallprompt", prepare);
    window.addEventListener("appinstalled", clear);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("beforeinstallprompt", prepare);
      window.removeEventListener("appinstalled", clear);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return (
    <>
      {pending && online && (
        <Button onClick={apply}>{t("studio.updateNow")}</Button>
      )}
      {blocked && <small role="status">{t("studio.closeTabs")}</small>}
      {prompt && (
        <Button
          onClick={() => {
            void prompt.prompt().catch(() => {});
            setPrompt(undefined);
          }}
        >
          {t("studio.install")}
        </Button>
      )}
      {!online && <p role="status">{t("studio.offline")}</p>}
    </>
  );
}
