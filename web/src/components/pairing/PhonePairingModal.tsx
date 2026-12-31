import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { PairedDevices } from "./PairedDevices";
import { Modal } from "../common/Modal";
import { Button } from "../common/Button";
import { useQr } from "../../hooks/useQr";
import { rankServerAddresses, safePairingUrl } from "../../lib/network";
import { copyText } from "../../lib/clipboard";
import { useExternalMediaBase } from "../../hooks/mediaBase";
import { useVisible } from "../../hooks/queries";
import { certificatesApi } from "../../api/certificates";
import { RequestError } from "../common/RequestState";
import { GuidedPhoneSetup } from "./GuidedPhoneSetup";
export interface PhonePairingModalProps {
  isOpen: boolean;
  onClose: () => void;
  serverIps?: string[];
  reviewAccess?: (origin: string) => void;
}
export function PhonePairingModal({
  isOpen,
  onClose,
  serverIps,
  reviewAccess,
}: PhonePairingModalProps) {
  const { t } = useTranslation();
  const visible = useVisible();
  const client = useQueryClient();
  const mediaBase = useExternalMediaBase(isOpen && visible);
  const addresses = rankServerAddresses(
    serverIps || [],
    undefined,
    mediaBase.data,
  );
  const [selection, setSelection] = useState<string>();
  const copySequence = useRef(0);
  const [manual, setManual] = useState("");
  const [message, setMessage] = useState("");
  const initial = addresses.find((a) => !a.isLoopback)?.url || "";
  const selected = selection ?? initial;
  let safe = "";
  try {
    safe = safePairingUrl(selected);
  } catch {
    /* Invalid manual input must never become a QR. */
  }
  const https = safe.startsWith("https:");
  const certificate = useQuery({
    queryKey: ["pairing-certificates"],
    queryFn: ({ signal }) => certificatesApi.status(signal),
    enabled: isOpen && visible && https,
    staleTime: 30_000,
    retry: false,
  });
  useEffect(() => {
    const cancel = () =>
      void client.cancelQueries({
        queryKey: ["pairing-certificates"],
        exact: true,
      });
    if (!isOpen || !visible || !https) cancel();
    return cancel;
  }, [client, isOpen, visible, https]);
  const example = new URL(mediaBase.data || window.location.origin);
  example.hostname = "192.168.1.2";
  const plugin = safe ? safe.replace(/\/$/, "") + "/lampa.js" : "";
  const [showPlugin, setShowPlugin] = useState(false);
  const { qr: pluginQr } = useQr(isOpen && visible && showPlugin ? plugin : "");
  const { qr, pending: qrPending } = useQr(isOpen && visible ? safe : "");
  useEffect(() => {
    copySequence.current++;
    setManual("");
    setMessage("");
    if (!isOpen) {
      setSelection(undefined);
      setShowPlugin(false);
    }
  }, [safe, isOpen]);
  const copy = async (value: string) => {
    const id = ++copySequence.current;
    setMessage("");
    setManual("");
    try {
      await copyText(value);
      if (id === copySequence.current) setMessage(t("torrent.copied"));
    } catch {
      if (id !== copySequence.current) return;
      setManual(value);
      setMessage(t("pairing.copyFailed"));
    }
  };
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t("pairing.title")}
      maxWidth="lg"
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-300">{t("pairing.hint")}</p>
        <div className="field">
          <label htmlFor="pairing-address">{t("pairing.address")}</label>
          <select
            id="pairing-address"
            value={addresses.some((a) => a.url === selected) ? selected : ""}
            onChange={(e) => setSelection(e.target.value)}
          >
            <option value="">{t("pairing.manual")}</option>
            {addresses.map((a) => (
              <option key={a.url} value={a.url} disabled={a.isLoopback}>
                {a.url} — {t(a.label)}
              </option>
            ))}
          </select>
        </div>
        <label className="field">
          {t("pairing.manual")}
          <input
            value={selected}
            onChange={(e) => setSelection(e.target.value)}
            placeholder={example.origin}
          />
        </label>
        {!safe && <p role="status">{t("pairing.invalidAddress")}</p>}
        <GuidedPhoneSetup
          key={safe}
          base={safe}
          onReview={(origin) => {
            onClose();
            reviewAccess?.(origin);
          }}
          visible={isOpen && visible}
        />
        {safe && (
          <>
            <div className="panel space-y-2 text-sm">
              <p>{t(https ? "pairing.httpsTrust" : "pairing.httpPlaintext")}</p>
              <p>{t("pairing.reachability")}</p>
              {https && certificate.isPending && (
                <p role="status">{t("pairing.checkingCertificate")}</p>
              )}
              {https && certificate.error && (
                <RequestError
                  error={certificate.error}
                  retry={() => certificate.refetch()}
                />
              )}
              {https && certificate.data && (
                <p>
                  {t(
                    certificate.data.enabled
                      ? certificate.data.cert.trusted
                        ? "pairing.serverTrustOnly"
                        : "pairing.serverUntrusted"
                      : "pairing.tlsNotReported",
                  )}
                </p>
              )}
            </div>
            <div className="mx-auto w-48 bg-white rounded-xl p-3">
              {qr ? (
                <div dangerouslySetInnerHTML={{ __html: qr }} />
              ) : (
                <p className="text-black" role="status">
                  {t(qrPending ? "Loading" : "pairing.qrUnavailable")}
                </p>
              )}
            </div>
            <p className="break-all font-mono text-sm">{safe}</p>
            <div className="actions">
              <Button onClick={() => copy(safe)}>
                {t("pairing.copyLampa")}
              </Button>
              <Button onClick={() => copy(`${safe}/playlistall/all.m3u`)}>
                {t("pairing.copyPlaylist")}
              </Button>
            </div>
            <div className="panel space-y-1 text-sm">
              <strong>{t("pairing.tvTitle")}</strong>
              <p className="text-slate-300">
                {t("pairing.lampaSteps", { url: safe })}
              </p>
              <details className="rounded-2xl border border-current/20 p-3"
                onToggle={event => setShowPlugin(event.currentTarget.open)}>
                <summary>Flow · Lampa</summary>
                <p className="my-3 text-sm">{t("pairing.lampaPlugin")}</p>
                <code className="block select-all break-all">{plugin}</code>
                <Button onClick={() => copy(plugin)}>{t("pairing.copyExtension")}</Button>
                {pluginQr && <div className="mt-3 max-w-44" dangerouslySetInnerHTML={{__html: pluginQr}}/>}
              </details>
              <p className="text-slate-300">
                {t("pairing.vlcSteps", {
                  url: `${safe}/playlistall/all.m3u`,
                })}
              </p>
            </div>
          </>
        )}
        {isOpen && <PairedDevices />}
        <p className="text-sm text-slate-400">{t("pairing.authHint")}</p>
        {(manual && manual.startsWith(safe + "/")) ||
        (manual && manual === safe) ? (
          <textarea
            aria-label="URL"
            value={manual}
            readOnly
            onFocus={(e) => e.target.select()}
          />
        ) : null}
        {message && <p role="status">{message}</p>}
      </div>
    </Modal>
  );
}
