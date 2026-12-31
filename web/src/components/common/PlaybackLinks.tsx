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
import { useAutoCaptions } from "../../hooks/autoCaptions";
import { useProfile } from "../../hooks/profile";
import { shiftCaptions } from "../../lib/captionTiming";
import { preferredSubtitle } from "../../lib/series";
import { externalMediaURL } from "../../lib/mediaBase";
import { Button } from "./Button";
const CastButton = lazy(() => import("./CastButton"));
import { Modal } from "./Modal";

const playerKey = "flow.player.v1";
const apps = {
  pro: "Just Player Pro",
  companion: "Flow Player",
  just: "Just Player",
  flow: "Flow Player (legacy)",
  preview: "Flow Player · Private",
  vlc: "VLC",
};
type App = keyof typeof apps;
type Player = App | "browser";
function available(id: string) {
  if (id !== "preview") return true;
  try {
    return localStorage.getItem("flow.player.private") === "1";
  } catch {
    return false;
  }
}
function preferred(): Player | undefined {
  try {
    const value = localStorage.getItem(playerKey);
    if (
      value === "browser" ||
      (value &&
        Object.hasOwn(apps, value) &&
        available(value) &&
        isAndroidDevice())
    )
      return value as Player;
  } catch {
    /* Device storage may be disabled. */
  }
}
export function PlaybackLinks({
  primaryLabel,
  url: originalURL,
  onInternal,
  subtitleIndex,
  startSeconds,
  title,
  mediaPath,
  customCaption,
  customDelay = 0,
  customFrom = 0,
}: {
  primaryLabel?: string;
  url: string;
  onInternal?: (url: string) => void;
  subtitleIndex?: number;
  startSeconds?: number;
  title?: string;
  mediaPath?: string;
  customCaption?: string;
  customDelay?: number;
  customFrom?: number;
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
  const [renewable, setRenewable] = useState(true);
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
  const { shelf, save } = useProfile();
  const preference = shelf?.series[hash];
  const [skip, setSkip] = useState(false);
  const selectedTrack = subtitleIndex ?? shelf?.subtitles[hash + ":" + index];
  // Selecting or hovering an episode must never spend a subtitle quota.
  const [preparedFor, setPreparedFor] = useState("");
  const wantsPlayer =
    eligible &&
    (!!panel ||
      (preparedFor === originalURL && !!player && player !== "browser"));
  const auto = useAutoCaptions(
    hash,
    index,
    mediaPath || title || "",
    wantsPlayer &&
      panel !== "links" &&
      !skip &&
      !customCaption &&
      chosen == null &&
      selectedTrack == null,
  );
  const imported = !skip && !!(customCaption || auto.data);
  const tracks = useQuery({
    queryKey: ["subtitles", hash, index],
    enabled: panel === "phone" && eligible && !imported,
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
    skip || imported
      ? undefined
      : (chosen ??
          selectedTrack ??
          auto.local ??
          (panel === "phone" && !auto.enabled ? suggested : undefined)) ||
        undefined;
  const needTrack =
    auto.pending ||
    (panel === "phone" &&
      !skip &&
      !imported &&
      selectedTrack == null &&
      chosen == null &&
      !!(preference?.captions || preference?.group) &&
      tracks.isPending);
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
    enabled: wantsPlayer && !needTrack,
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
  const timingKey = auto.timingKey;
  const savedTiming = timingKey ? shelf?.timing[timingKey] : undefined;
  const from = customCaption
    ? customFrom
    : savedTiming?.score === 0
      ? savedTiming.at
      : 0;
  const delay = customCaption ? customDelay : (savedTiming?.delay ?? 0);
  const attached = useQuery({
    queryKey: [
      "caption-handoff",
      grant?.path,
      customCaption,
      delay,
      from,
      timingKey,
      auto.data?.name,
      shelf?.autoCaptionLanguage,
      shelf?.autoCaptionSource,
    ],
    enabled: imported && !!valid && wantsPlayer && panel !== "links",
    queryFn: async ({ signal }) => {
      const text = customCaption
        ? await (await fetch(customCaption, { signal })).text()
        : auto.data!.text;
      return api.post<object, { path: string }>(
        "/flow/captions/attach",
        { text: shiftCaptions(text, delay, from), path: grant!.path },
        signal,
      );
    },
    retry: false,
    staleTime: Infinity,
    gcTime: 60000,
  });
  const subPath = imported ? attached.data?.path : grant?.subtitle_path;
  const ready = !needTrack && (!imported || !!subPath || panel === "links");
  const fragment = new URLSearchParams({
    path: grant?.path || "",
    exp: String(deadline),
    title: (title || t("studio.play")).slice(0, 130),
    lang: i18n.resolvedLanguage || "en",
    sub: subPath || "",
    resume: String(Math.floor((startSeconds || 0) * 1000)),
  });
  const watch = "/watch#" + fragment;
  const phone = valid && ready && panel === "phone" && base ? base + watch : "";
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
    if (!valid || !ready) return null;
    const recovery = location.origin + watch + "&retry=1";
    const href = isAndroidDevice()
      ? buildAndroidIntent(url, id, startSeconds, recovery, subPath)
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
          setPreparedFor(originalURL);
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
    setChosen(undefined);
    setSkip(false);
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
      {wantsPlayer &&
      !panel &&
      player &&
      player !== "browser" &&
      valid &&
      ready ? (
        appButton(player, true)
      ) : (
        <Button
          variant="primary"
          icon={<Play size={17} />}
          disabled={preparing}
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
                (!valid || !ready) && (
                  <div className="playback-wait">
                    <progress aria-label={t("Loading")} />
                  </div>
                )}
              {panel !== "links" && !skip && (
                <>
                  {auto.pending && <p role="status">{t("studio.online")}…</p>}
                  {auto.data && (
                    <p role="status">
                      {t("studio.captions")} · {auto.data.name}
                      {auto.data.changes.map((c) => (
                        <small className="block" key={c.at}>
                          {t("Auto")} ·{" "}
                          {new Date(c.at).toISOString().slice(11, 19)} →{" "}
                          {c.delay > 0 ? "+" : ""}
                          {c.delay / 1000} s
                        </small>
                      ))}
                    </p>
                  )}
                  {timingKey && shelf && (
                    <form
                      key={timingKey + ":" + delay + ":" + from}
                      className="space-y-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const fields = new FormData(e.currentTarget);
                        const input = Number(fields.get("delay"));
                        const [minutes, seconds] = String(fields.get("from"))
                          .split(":")
                          .map(Number);
                        const at = minutes! * 60 + seconds!;
                        if (!Number.isInteger(at) || at < 0 || at > 86400)
                          return;
                        if (!Number.isFinite(input) || Math.abs(input) > 12)
                          return;
                        const timing = new Map(
                          Object.entries(shelf.timing)
                            .filter(([id]) => id !== timingKey)
                            .slice(-499),
                        );
                        if (input !== 0)
                          timing.set(timingKey, {
                            delay: input,
                            at,
                            score: 0,
                          });
                        save.mutate({ timing: Object.fromEntries(timing) });
                      }}
                    >
                      <div className="actions">
                        <label>
                          {t("studio.captionDelay")}{" "}
                          <input
                            name="delay"
                            type="number"
                            defaultValue={delay}
                            min="-12"
                            max="12"
                            step="0.1"
                            required
                            style={{ width: "6em" }}
                          />
                        </label>
                        <label>
                          {t("studio.delayFrom")}{" "}
                          <input
                            name="from"
                            defaultValue={
                              Math.floor(from / 60) +
                              ":" +
                              String(from % 60).padStart(2, "0")
                            }
                            pattern="[0-9]{1,3}:[0-5][0-9]"
                            placeholder="0:00"
                            style={{ width: "6em" }}
                            required
                          />
                        </label>
                        <Button type="submit" disabled={save.isPending}>
                          {t("Save")}
                        </Button>
                      </div>
                      <small>{t("studio.delayHint")}</small>
                      {save.isError && (
                        <p role="alert">{t("status.requestFailed")}</p>
                      )}
                    </form>
                  )}
                  {(auto.missing || auto.failed) && (
                    <p role="status">{t("studio.noAutoMatch")}</p>
                  )}
                  {(imported || auto.pending || !!auto.local) && (
                    <Button onClick={() => setSkip(true)}>
                      {t("studio.noCaptions")}
                    </Button>
                  )}
                </>
              )}
              {imported && attached.error && (
                <p role="alert">{t("torrent.sidecars.deferred")}</p>
              )}
              {(link.error || expired) && (
                <p role="alert">
                  {t(expired ? "studio.expired" : "torrent.linkFailed")}
                </p>
              )}
              {panel === "phone" &&
                !imported &&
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
                !imported &&
                !auto.pending &&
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
                          ? (Object.keys(apps) as App[])
                              .filter(available)
                              .sort(
                                (a, b) =>
                                  Number(b === player) - Number(a === player),
                              )
                              .map((id) => appButton(id))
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
