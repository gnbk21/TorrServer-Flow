import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "./Button";
type InstallEvent = Event & { prompt: () => Promise<void> };
export function Install() {
  const [prompt, setPrompt] = useState<InstallEvent>();
  const [online, setOnline] = useState(navigator.onLine);
  const { t } = useTranslation();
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
