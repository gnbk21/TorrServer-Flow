import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { subtitlesApi } from "../../api/subtitles";
import { torrentsApi } from "../../api/torrents";
import { flowApi } from "../../api/flow";
import { ApiError } from "../../api/client";
import { useVisibilityGate } from "../../hooks/queries";
import { useExternalMediaBase } from "../../hooks/mediaBase";
import { externalMediaURL } from "../../lib/mediaBase";
import { copyText } from "../../lib/clipboard";
import { RequestError } from "../common/RequestState";
import { Button } from "../common/Button";
export function SubtitlePicker({
  hash,
  index,
  value,
  automatic,
  onAuto,
  onChange,
}: {
  hash: string;
  index: number;
  value?: number;
  automatic?: string;
  onAuto?: () => void;
  onChange: (value?: number) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<unknown>();
  const [manual, setManual] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const enabled = useVisibilityGate(["subtitles", hash, index], open);
  const mediaBase = useExternalMediaBase();
  const query = useQuery({
    queryKey: ["subtitles", hash, index],
    queryFn: ({ signal }) => subtitlesApi.list(hash, index, signal),
    enabled,
    retry: false,
    staleTime: 30000,
  });
  const selected = query.data?.tracks.find(
    (track) => track.file_index === value,
  );
  // Keep this download independent from device invitations and renewals.
  const originalURL = torrentsApi.getStreamUrl(hash, index);
  const download = useQuery({
    queryKey: ["playback-link", originalURL, value, "share"],
    queryFn: ({ signal }) =>
      flowApi.playbackLink(hash, index, signal, value, "share"),
    enabled: open && !!selected,
    refetchOnWindowFocus: false,
    retry: false,
    staleTime: 30000,
  });
  const copy = async () => {
    if (!value) return;
    setManual("");
    setCopied(false);
    setBusy(true);
    setError(undefined);
    try {
      const link = await flowApi.playbackLink(
        hash,
        index,
        undefined,
        value,
        "share",
      );
      if (!link.subtitle_path) throw new Error("Subtitle link is unavailable");
      const url = externalMediaURL(
        new URL(link.subtitle_path, window.location.origin).href,
        mediaBase.data,
      );
      try {
        await copyText(url);
        setCopied(true);
      } catch {
        setManual(url);
      }
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  const [previewing, setPreviewing] = useState(false);
  const [sample, setSample] = useState<number>();
  const preview = useQuery({
    queryKey: ["caption-sample", hash, index, sample],
    enabled: open && !!sample,
    queryFn: async ({ signal }) =>
      (await subtitlesApi.text(hash, index, sample!, signal)).slice(0, 650),
    gcTime: 30000,
    retry: false,
  });
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{t("torrent.sidecars.title")}</summary>
      <p className="text-sm mt-2">{t("torrent.sidecars.hint")}</p>
      {query.error instanceof ApiError && query.error.status === 404 ? (
        <p>{t("status.unknown")}</p>
      ) : (
        query.error && (
          <RequestError error={query.error} retry={() => query.refetch()} />
        )
      )}
      <label className="field mt-2">
        {t("torrent.sidecars.select")}
        <select
          value={
            previewing
              ? (sample ?? "")
              : value == null && automatic
                ? "auto"
                : value || ""
          }
          onChange={(e) => {
            if (previewing) {
              setSample(Number(e.target.value) || undefined);
              return;
            }
            if (e.target.value === "auto") onAuto?.();
            else onChange(e.target.value ? Number(e.target.value) : undefined);
            setSample(undefined);
            setCopied(false);
            setManual("");
          }}
        >
          {automatic && !previewing && (
            <option value="auto">
              {t("Auto")} · {automatic}
            </option>
          )}
          <option value="">{t("status.disabled")}</option>
          {query.data?.tracks.map((track) => (
            <option
              key={track.file_index}
              value={track.file_index}
              disabled={track.size > 4 * 1024 * 1024}
            >
              {track.path} · {track.language || "—"} ·{" "}
              {track.embedded
                ? t("torrent.sidecars.embedded")
                : t(`torrent.sidecars.${track.match}`)}
              {track.forced ? ` · ${t("torrent.sidecars.forced")}` : ""}
              {track.hearing_impaired ? " · SDH" : ""}
            </option>
          ))}
        </select>
      </label>
      {query.data?.known && !query.data.tracks.length && (
        <p>{t("torrent.sidecars.none")}</p>
      )}
      {query.data?.truncated && <p>{t("torrent.sidecars.truncated")}</p>}
      {query.data?.tracks.length ? (
        <div className="actions mt-2">
          <Button
            aria-pressed={previewing}
            onClick={() => {
              setPreviewing(!previewing);
              setSample(
                previewing
                  ? undefined
                  : (selected?.file_index ??
                      query.data?.tracks.find((v) => v.size <= 4194304)
                        ?.file_index),
              );
            }}
          >
            {previewing ? t("Cancel") : t("studio.sample")}
          </Button>
          {previewing && sample && preview.data && (
            <>
              <pre className="caption-preview">{preview.data}</pre>
              <Button
                onClick={() => {
                  onChange(sample);
                  setSample(undefined);
                  setPreviewing(false);
                  setManual("");
                  setCopied(false);
                }}
              >
                {t("settings.apply")}
              </Button>
            </>
          )}
          {previewing && sample && preview.isPending && (
            <progress aria-label={t("Loading")} />
          )}
          {previewing && preview.error && (
            <span role="alert">{t("torrent.sidecars.deferred")}</span>
          )}
        </div>
      ) : null}
      {selected && !previewing && (
        <div className="actions mt-2">
          {download.data?.subtitle_path ? (
            <a
              className="inline-flex min-h-11 items-center underline"
              href={download.data.subtitle_path}
              download={`subtitle.${selected.format}`}
            >
              {t("torrent.sidecars.download")}
            </a>
          ) : (
            <Button disabled isLoading={download.isFetching}>
              {t("torrent.sidecars.download")}
            </Button>
          )}
          <Button isLoading={busy} onClick={() => void copy()}>
            {t("torrent.sidecars.copy")}
          </Button>
        </div>
      )}
      {selected && download.error && (
        <RequestError error={download.error} retry={() => download.refetch()} />
      )}
      {manual && (
        <label className="field">
          {t("pairing.copyFailed")}
          <textarea
            value={manual}
            readOnly
            onFocus={(e) => e.target.select()}
          />
        </label>
      )}
      {copied && <p role="status">{t("torrent.copied")}</p>}
      {!!error && <RequestError error={error} />}
      <p className="text-sm text-slate-400 mt-2">
        {t("torrent.sidecars.fallback")}
      </p>
    </details>
  );
}
