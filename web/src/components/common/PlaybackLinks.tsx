import { useState, useEffect, lazy, Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  Play,
  Smartphone,
  ChevronDown,
  Share2,
  Copy,
  RefreshCw,
  Clock3,
  ExternalLink,
  MonitorPlay,
} from "lucide-react";
import { api } from "../../api/client";
import { flowApi } from "../../api/flow";
import { useNetwork, useSettings, useRuntime } from "../../hooks/queries";
import { copyText } from "../../lib/clipboard";
import { useQr } from "../../hooks/useQr";
import {
  buildAndroidIntent,
  isAppleDevice,
  isAndroidDevice,
} from "../../lib/intent";
import { rankServerAddresses } from "../../lib/network";
import { useExternalMediaBase } from "../../hooks/mediaBase";
import { useProfile } from "../../hooks/profile";
import { preferredSubtitle } from "../../lib/series";
import { externalMediaURL } from "../../lib/mediaBase";
import { Button } from "./Button";
const CastButton = lazy(() => import("./CastButton"));
const Modal = lazy(() => import("./Modal").then((m) => ({ default: m.Modal })));

const playerKey = "flow.player.v1";
const apps = {
  pro: "Just Player Pro",
  just: "Just Player",
  flow: "Flow Player",
  vlc: "VLC",
};
type App = keyof typeof apps;
type Player = App | "browser";
function preferred(): Player | undefined {
  try {
    const value = localStorage.getItem(playerKey);
    if (
      value === "browser" ||
      (value && Object.hasOwn(apps, value) && isAndroidDevice())
    )
      return value as Player;
  } catch {
    /* Device storage may be disabled. */
  }
}
export function PlaybackLinks({
  prepareSelected = false,
  primaryLabel,
  url: originalURL,
  onInternal,
  subtitleIndex,
  startSeconds,
  title,
  customCaption,
}: {
  prepareSelected?: boolean;
  primaryLabel?: string;
  url: string;
  onInternal?: (url: string) => void;
  subtitleIndex?: number;
  startSeconds?: number;
  title?: string;
  customCaption?: string;
}) {
  const { t, i18n } = useTranslation();
  const [panel, setPanel] = useState<"choose" | "phone" | "links">();
  const [closing, setClosing] = useState(false);
  const [player, setPlayer] = useState(preferred);
  const [message, setMessage] = useState("");
  const [address, setAddress] = useState("");
  const [expired, setExpired] = useState(false);
  const [instance] = useState(() =>
    Array.from(crypto.getRandomValues(new Uint32Array(3))).join("."),
  );
  const [request, setRequest] = useState(0);
  const [renewable, setRenewable] = useState(false);
  const [intent, setIntent] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [failed, setFailed] = useState(false);
  const network = useNetwork();
  const listeners = useRuntime().data?.exposure?.listen_addresses;
  const media = useExternalMediaBase();
  const settings = useSettings();
  const input = new URL(originalURL, location.origin);
  const hash = input.searchParams.get("link") || "";
  const index = Number(input.searchParams.get("index"));
  const eligible =
    /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(hash) &&
    Number.isInteger(index) &&
    index > 0;
  const protectedStream =
    settings.data?.Flow?.RequirePlaybackToken || !!subtitleIndex;
  const [chosen, setChosen] = useState<number>();
  const { shelf } = useProfile();
  const preference = shelf?.series[hash];
  const tracks = useQuery({
    queryKey: ["subtitles", hash, index],
    enabled: panel === "phone" && eligible && !customCaption,
    queryFn: async ({ signal }) =>
      (await import("../../api/subtitles")).subtitlesApi.list(
        hash,
        index,
        signal,
      ),
    staleTime: 30000,
    retry: false,
  });
  const suggested = tracks.data
    ? preferredSubtitle(
        tracks.data.tracks,
        preference?.captions,
        preference?.group,
      )
    : undefined;
  const trackId =
    panel === "phone"
      ? (chosen ?? subtitleIndex ?? suggested) || undefined
      : subtitleIndex;
  const needTrack =
    panel === "phone" &&
    !customCaption &&
    !subtitleIndex &&
    chosen == null &&
    !!(preference?.captions || preference?.group) &&
    tracks.isPending;
  const link = useQuery({
    queryKey: [
      "playback-link",
      instance,
      panel === "links" || panel === "phone" ? request : 0,
      panel === "links" ? false : renewable,
      originalURL,
      trackId,
      panel === "phone" ? "phone" : panel === "links" ? "share" : "player",
    ],
    queryFn: ({ signal }) =>
      flowApi.playbackLink(
        hash,
        index,
        signal,
        trackId,
        panel === "phone" ? "phone" : panel === "links" ? "share" : "player",
        renewable && panel !== "links",
      ),
    enabled:
      eligible &&
      !needTrack &&
      (!!panel ||
        ((intent || prepareSelected) && !!player && player !== "browser")),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
    gcTime: 60000,
  });
  const grant = link.data;
  const deadline = Date.parse(grant?.expires_at || "");
  useEffect(() => {
    setExpired(false);
    if (!deadline) return;
    const timer = setTimeout(
      () => setExpired(true),
      Math.max(0, deadline - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [deadline]);
  const valid = grant && !expired && deadline > Date.now();
  const src = valid ? new URL(grant.path, location.origin) : input;
  if (valid && input.searchParams.has("ss"))
    src.searchParams.set("ss", input.searchParams.get("ss")!);
  const url = externalMediaURL(src.href, media.data);
  const addresses = rankServerAddresses(
    network.data?.addresses || [],
    undefined,
    media.data,
  ).filter(
    (a) =>
      !a.isLoopback &&
      (!listeners?.length ||
        listeners.some((ip) => ["0.0.0.0", "::", "", a.ip].includes(ip))),
  );
  const base =
    addresses.find((a) => a.url === address)?.url || addresses[0]?.url;
  const attached = useQuery({
    queryKey: ["caption-handoff", grant?.path, customCaption],
    enabled: !!customCaption && !!valid && panel === "phone",
    queryFn: async ({ signal }) => {
      const text = await (await fetch(customCaption!, { signal })).text();
      return api.post<object, { path: string }>(
        "/flow/captions/attach",
        { text, path: grant!.path },
        signal,
      );
    },
    retry: false,
    staleTime: Infinity,
    gcTime: 60000,
  });
  const fragment = new URLSearchParams({
    path: grant?.path || "",
    exp: String(deadline),
    title: (title || t("studio.play")).slice(0, 130),
    lang: i18n.resolvedLanguage || "en",
    sub: attached.data?.path || grant?.subtitle_path || "",
    resume: String(Math.floor((startSeconds || 0) * 1000)),
  });
  const watch = "/watch#" + fragment;
  const phone =
    valid &&
    (!customCaption || !!attached.data?.path) &&
    panel === "phone" &&
    base
      ? base + watch
      : "";
  const { qr, pending: qrPending } = useQr(phone);
  function remember(choice: Player) {
    setPlayer(choice);
    try {
      localStorage.setItem(playerKey, choice);
    } catch {
      /* Retain the session choice. */
    }
  }
  function browser() {
    remember("browser");
    setPanel(undefined);
    onInternal?.(protectedStream ? src.href : originalURL);
  }
  function appButton(id: App, primary = false) {
    if (!valid) return null;
    const recovery = location.origin + watch + "&retry=1";
    const href = isAndroidDevice()
      ? buildAndroidIntent(url, id, startSeconds, recovery)
      : "vlc://" + url;
    return (
      <a
        key={id}
        className="launch"
        href={href}
        onClick={(e) => {
          if (Date.now() >= deadline) {
            e.preventDefault();
            setExpired(true);
            setPanel("choose");
            return;
          }
          remember(id);
          setMessage(t("studio.recover"));
          setPanel("choose");
        }}
      >
        {primary && primaryLabel ? primaryLabel + " · " + apps[id] : apps[id]}
      </a>
    );
  }
  const show = (next: typeof panel) => {
    setMessage("");
    setClosing(false);
    setExpired(false);
    setRequest((v) => v + 1);
    setPanel(next);
    if (next === "phone") setChosen(undefined);
    if (next === "choose" && expired) void link.refetch();
  };
  async function primary() {
    setFailed(false);
    if (player === "browser" && onInternal) {
      if (!protectedStream || valid) {
        browser();
        return;
      }
      if (!eligible) return show("choose");
      setPreparing(true);
      setFailed(false);
      try {
        const grant = await flowApi.playbackLink(
          hash,
          index,
          undefined,
          trackId,
          "player",
          true,
        );
        const direct = new URL(grant.path, location.origin);
        if (input.searchParams.has("ss"))
          direct.searchParams.set("ss", input.searchParams.get("ss")!);
        onInternal(direct.href);
      } catch {
        setFailed(true);
        show("choose");
      } finally {
        setPreparing(false);
      }
    } else show("choose");
  }
  const copy = async () => {
    try {
      await copyText(url);
      setMessage(t("torrent.copied"));
    } catch {
      setMessage(t("pairing.copyFailed"));
    }
  };
  return (
    <div className="actions">
      {player && player !== "browser" && valid ? (
        appButton(player, true)
      ) : (
        <Button
          variant="primary"
          icon={<Play size={17} />}
          disabled={preparing}
          onPointerEnter={(e) => {
            if (e.pointerType === "mouse") setIntent(true);
          }}
          onClick={() => void primary()}
        >
          {primaryLabel ||
            (player === "browser"
              ? t("torrent.internalPlayer")
              : t("studio.play"))}
        </Button>
      )}
      {failed && <span role="alert">{t("torrent.linkFailed")}</span>}
      <Button icon={<ChevronDown size={15} />} onClick={() => show("choose")}>
        {t("studio.change")}
      </Button>
      {eligible && (
        <Button icon={<Smartphone size={16} />} onClick={() => show("phone")}>
          {t("studio.phone")}
        </Button>
      )}
      <Button
        variant="outline"
        icon={<Share2 size={16} />}
        onClick={() => show("links")}
      >
        {t("studio.share")}
      </Button>
      {eligible && base && window.isSecureContext && (
        <Suspense fallback={null}>
          <CastButton
            base={base}
            hash={hash}
            index={index}
            title={title}
            start={startSeconds}
            track={trackId}
          />
        </Suspense>
      )}
      {!panel && !protectedStream && settings.data && (
        <a
          className="underline text-sm"
          href={url}
          target="_blank"
          rel="noreferrer"
        >
          {t("torrent.openStream")}
        </a>
      )}
      {panel && (
        <Suspense fallback={<progress />}>
          <Modal
            isOpen={!closing}
            subtitle={title}
            title={t(
              panel === "phone"
                ? "studio.phone"
                : panel === "links"
                  ? "studio.share"
                  : "studio.change",
            )}
            onClose={() => setClosing(true)}
            onAfterClose={() => {
              setPanel(undefined);
              setIntent(false);
              setClosing(false);
            }}
          >
            <div className="space-y-3 playback-panel">
              {panel !== "links" && (
                <label className="player-option">
                  <input
                    type="checkbox"
                    checked={renewable}
                    onChange={(e) => {
                      setRenewable(e.target.checked);
                      setRequest((v) => v + 1);
                    }}
                  />
                  {t("studio.lease")}
                </label>
              )}
              {panel === "choose" && onInternal && (
                <Button
                  variant="primary"
                  className="w-full"
                  icon={<MonitorPlay size={19} />}
                  disabled={!!protectedStream && !valid}
                  onClick={browser}
                >
                  {t("torrent.internalPlayer")}
                </Button>
              )}
              {(link.isFetching || attached.isFetching || needTrack) &&
                !valid && (
                  <div className="playback-wait">
                    <progress aria-label={t("Loading")} />
                  </div>
                )}
              {attached.error && (
                <p role="alert">{t("torrent.sidecars.deferred")}</p>
              )}
              {(link.error || expired) && (
                <p role="alert">
                  {t(expired ? "studio.expired" : "torrent.linkFailed")}
                </p>
              )}
              {panel === "phone" &&
                !customCaption &&
                !!tracks.data?.tracks.length && (
                  <label className="field">
                    {t("studio.captions")}
                    <select
                      value={trackId || 0}
                      onChange={(e) => {
                        setChosen(Number(e.target.value));
                        setMessage("");
                      }}
                    >
                      <option value={0}>{t("status.disabled")}</option>
                      {tracks.data.tracks.map((row) => (
                        <option
                          key={row.file_index}
                          value={row.file_index}
                          disabled={row.size > 4194304}
                        >
                          {row.language || row.format.toUpperCase()} ·{" "}
                          {row.path} {row.hearing_impaired ? "SDH" : ""}{" "}
                          {row.forced ? t("torrent.sidecars.forced") : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              {panel === "phone" &&
                tracks.data?.known &&
                !tracks.data.tracks.length && (
                  <p>{t("torrent.sidecars.none")}</p>
                )}
              {valid && (
                <>
                  {panel === "phone" ? (
                    <>
                      <select
                        aria-label={t("pairing.connect")}
                        value={base || ""}
                        onChange={(e) => {
                          setAddress(e.target.value);
                          setMessage("");
                        }}
                      >
                        {addresses.map((a) => (
                          <option key={a.url}>{a.url}</option>
                        ))}
                      </select>
                      {qr && (
                        <img
                          className="phone-code"
                          alt={t("studio.phone")}
                          src={
                            "data:image/svg+xml;charset=utf-8," +
                            encodeURIComponent(qr)
                          }
                        />
                      )}
                      <p>
                        {!base
                          ? t("status.localOnly") +
                            " · " +
                            t("pairing.guide.listener")
                          : !phone || qrPending
                            ? attached.error
                              ? null
                              : t("Loading")
                            : t(qr ? "studio.scan" : "pairing.qrUnavailable")}
                      </p>
                    </>
                  ) : (
                    panel === "choose" && (
                      <div className="actions player-options">
                        {isAndroidDevice()
                          ? (Object.keys(apps) as App[]).map((id) =>
                              appButton(id),
                            )
                          : appButton("vlc")}
                        {isAppleDevice() && (
                          <>
                            {[
                              "iina://weblink?url=",
                              "infuse://x-callback-url/play?url=",
                              "senplayer://x-callback-url/play?url=",
                            ].map((prefix) => (
                              <a
                                className="launch"
                                key={prefix}
                                href={prefix + encodeURIComponent(url)}
                              >
                                {prefix.split(":")[0]}
                              </a>
                            ))}
                          </>
                        )}
                      </div>
                    )
                  )}
                  {(panel !== "phone" || phone) && (
                    <>
                      <label className="field">
                        URL
                        <textarea
                          readOnly
                          value={phone || url}
                          onFocus={(e) => e.currentTarget.select()}
                        />
                      </label>
                      <div className="actions">
                        {phone && (
                          <Button
                            onClick={() =>
                              void copyText(phone).then(
                                () => setMessage(t("torrent.copied")),
                                () => setMessage(t("pairing.copyFailed")),
                              )
                            }
                          >
                            {t("studio.phone")} · URL
                          </Button>
                        )}
                        {!phone && (
                          <Button
                            variant={
                              panel === "links" ? "primary" : "secondary"
                            }
                            icon={<Copy size={16} />}
                            onClick={() => void copy()}
                          >
                            {t("torrent.copyStream")}
                          </Button>
                        )}
                        {typeof navigator.share === "function" && (
                          <Button
                            onClick={() =>
                              void navigator
                                .share({ url: phone || url })
                                .catch((error: unknown) => {
                                  if (!(
                                    error instanceof DOMException &&
                                    error.name === "AbortError"
                                  ))
                                    setMessage(t("pairing.copyFailed"));
                                })
                            }
                          >
                            {t("studio.share")}
                          </Button>
                        )}
                        <a href={url} target="_blank" rel="noreferrer">
                          <ExternalLink size={16} aria-hidden="true" />
                          {t("torrent.openStream")}
                        </a>
                        {grant.subtitle_path && (
                          <a download href={grant.subtitle_path}>
                            {t("studio.captions")}
                          </a>
                        )}
                        {customCaption && (
                          <a download="captions.vtt" href={customCaption}>
                            {t("studio.captions")}
                          </a>
                        )}
                      </div>
                    </>
                  )}
                  {(panel === "phone" ||
                    (panel === "choose" && isAndroidDevice())) && (
                    <p className="text-sm">{t("studio.proHint")}</p>
                  )}
                </>
              )}
              {message && <p role="status">{message}</p>}
              {eligible && (
                <div className="grant-details">
                  {valid && (
                    <p>
                      <Clock3 size={16} aria-hidden="true" />
                      {t("torrent.linkExpires", {
                        time: new Date(deadline).toLocaleString(),
                      })}
                    </p>
                  )}
                  <Button
                    variant="ghost"
                    icon={<RefreshCw size={16} />}
                    disabled={link.isFetching}
                    onClick={() => {
                      setMessage("");
                      void link.refetch();
                    }}
                  >
                    {t("studio.renew")}
                  </Button>
                </div>
              )}
            </div>
          </Modal>
        </Suspense>
      )}
    </div>
  );
}
