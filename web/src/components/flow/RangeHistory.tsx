import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { FlowSession } from "../../types/flow";

// Fixed retention. No media names, client addresses or playback links enter
// this history. Hit/miss and wait deltas are for the shared torrent.
type Sample = {
  time: number;
  wait: number;
  hit: number;
  miss: number;
  write: number;
  buffer: number | undefined;
};
export function appendSample(points: Sample[], next: Sample) {
  const last = points.at(-1);
  if (last && next.time === last.time) return points;
  if (
    last &&
    (next.time < last.time ||
      next.hit < last.hit ||
      next.miss < last.miss ||
      next.wait < last.wait)
  )
    return [next];
  return [...points.filter((p) => next.time - p.time < 60000).slice(-59), next];
}
export function RangeHistory({
  session,
  at,
  enabled,
}: {
  session: FlowSession;
  at: number;
  enabled: boolean;
}) {
  const { t } = useTranslation();
  const [samples, setSamples] = useState<Sample[]>([]);
  useEffect(() => {
    if (
      !enabled ||
      !Number.isFinite(at) ||
      !session.active_readers ||
      ![
        session.cache_hit_bytes,
        session.cache_miss_bytes,
        session.piece_wait_count,
      ].every(Number.isFinite)
    )
      return;
    const point: Sample = {
      time: at,
      wait: session.piece_wait_count,
      hit: session.cache_hit_bytes,
      miss: session.cache_miss_bytes,
      write: Math.max(
        0,
        ...(session.active_ranges ?? [])
          .filter((r) => Math.abs(Date.parse(r.last_write) - at) < 5000)
          .map((r) => r.write_ms),
      ),
      buffer: session.position_known
        ? session.verified_contiguous_bytes
        : undefined,
    };
    setSamples((prev) => appendSample(prev, point));
  }, [session, at, enabled]);
  if (!enabled || samples.length < 2) return null;
  const last = samples.at(-1);
  if (!last) return null;
  const rows = samples.slice(1).map((s, i) => ({
    time: new Date(s.time).toLocaleTimeString(),
    buffer: s.buffer === undefined ? "—" : (s.buffer / 1048576).toFixed(1),
    wait: s.wait - (samples[i]?.wait ?? s.wait),
    write: s.write,
    hit: ((s.hit - (samples[i]?.hit ?? s.hit)) / 1048576).toFixed(1),
    miss: ((s.miss - (samples[i]?.miss ?? s.miss)) / 1048576).toFixed(1),
  }));
  return (
    <details className="my-2">
      <summary>
        {t("runway.ranges")} · 60 s ·{" "}
        {last.time && new Date(last.time).toLocaleTimeString()}
      </summary>
      <div className="max-h-56 overflow-auto">
        <table className="w-full text-xs tabular-nums text-right">
          <thead>
            <tr>
              {[
                "",
                "verified_contiguous_bytes",
                "piece_wait_count",
                "cache_hit_bytes",
                "cache_miss_bytes",
                "HTTP",
              ].map((k, i) => (
                <th key={k}>
                  {i === 0
                    ? ""
                    : i === 5
                      ? "HTTP ms"
                      : t("flow.metrics." + k, {
                          defaultValue: k.replaceAll("_", " "),
                        }) + (i === 2 ? " Δ" : i === 1 ? " MiB" : " Δ MiB")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.reverse().map((s, i) => (
              <tr key={i}>
                <td>{s.time}</td>
                <td>{s.buffer}</td>
                <td>{s.wait}</td>
                <td>{s.hit}</td>
                <td>{s.miss}</td>
                <td>{s.write}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
