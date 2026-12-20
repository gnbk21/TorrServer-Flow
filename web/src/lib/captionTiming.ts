// Compact non-secret lookup key. Provider archive IDs can be longer than
// the profile's key limit, and crypto.subtle is unavailable over LAN HTTP.
export function onlineTimingKey(hash: string, index: number, source: string) {
  let a = 0x811c9dc5,
    b = 5381;
  for (const ch of source) {
    const n = ch.charCodeAt(0);
    a = Math.imul(a ^ n, 16777619);
    b = Math.imul(b, 33) ^ n;
  }
  return [
    hash,
    index,
    "online",
    (a >>> 0).toString(16),
    (b >>> 0).toString(16),
  ].join(":");
}
function stamp(ms: number) {
  const two = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return (
    two(ms / 3600000) +
    ":" +
    two((ms / 60000) % 60) +
    ":" +
    two((ms / 1000) % 60) +
    "." +
    String(ms % 1000).padStart(3, "0")
  );
}
function milliseconds(s: string) {
  const [h, m, t] = s.split(":").map(Number);
  return Math.round((h! * 3600 + m! * 60 + t!) * 1000);
}
// Only operate on normalized WEBVTT produced by Flow's caption converter.
export function shiftCaptions(text: string, seconds: number, from = 0) {
  if (seconds === 0) return text;
  if (!Number.isFinite(seconds) || Math.abs(seconds) > 12)
    throw new Error("Invalid subtitle delay");
  return retime(text, (at) =>
    at >= from * 1000 ? Math.round(seconds * 1000) : 0,
  );
}
function retime(text: string, offset: (t: number) => number) {
  let count = 0;
  const result = text
    .replace(/\r\n/g, "\n")
    .split(/\n\n+/)
    .flatMap((block) => {
      const m =
        /^(\d{2,}:\d\d:\d\d\.\d{3}) --> (\d{2,}:\d\d:\d\d\.\d{3})(?=\n)/.exec(
          block,
        );
      if (!m) return [block];
      const original = milliseconds(m[1]!);
      const delta = offset(original);
      const start = Math.max(0, original + delta),
        end = milliseconds(m[2]!) + delta;
      if (end <= start) return [];
      count++;
      return [stamp(start) + " --> " + stamp(end) + block.slice(m[0].length)];
    });
  if (!count) throw new Error("No remaining subtitle cues");
  return result.join("\n\n");
}

// Only compare cue times. Never substitute dialogue from another language.
function readTimes(text: string) {
  const rows: { at: number; end: number }[] = [];
  for (const m of text.matchAll(
    /^(\d{2,}:\d\d:\d\d\.\d{3}) --> (\d{2,}:\d\d:\d\d\.\d{3})/gm,
  )) {
    const at = milliseconds(m[1]!),
      end = milliseconds(m[2]!);
    if (end > at && end - at <= 15000) rows.push({ at, end });
    if (rows.length > 5000) return [];
  }
  return rows.sort((a, b) => a.at - b.at);
}
type Cue = ReturnType<typeof readTimes>[number];
function fit(segment: Cue[], reference: number[]) {
  if (segment.length < 12) return;
  // Each distinct cue gets one vote per 100 ms bucket in a bounded window.
  const votes = new Int32Array(241);
  let left = 0;
  for (const { at } of segment) {
    while (left < reference.length && reference[left]! < at - 12000) left++;
    let last = -1;
    for (
      let i = left;
      i < reference.length && reference[i]! <= at + 12000;
      i++
    ) {
      const bucket = 120 + Math.round((reference[i]! - at) / 100);
      if (bucket !== last) votes[bucket] = votes[bucket]! + 1;
      last = bucket;
    }
  }
  const scores = Array.from(
    votes,
    (n, i) => n + (votes[i - 1] || 0) * 0.65 + (votes[i + 1] || 0) * 0.65,
  );
  const best = Math.max(...scores),
    index = scores.indexOf(best);
  const other = Math.max(...scores.filter((_, i) => Math.abs(i - index) > 5));
  if (best < Math.max(8, segment.length * 0.55) || other > best * 0.55) return;
  return (index - 120) * 100;
}

export function alignBreaks(text: string, references: string[]) {
  const cues = readTimes(text).filter(
    (c, i, all) => !i || c.at - all[i - 1]!.at >= 300,
  );
  const refs = references
    .map((r) => [...new Set(readTimes(r).map((c) => c.at))])
    .filter((r) => r.length >= 24);
  if (!refs.length || cues.length < 24) return;
  const parts: Cue[][] = [];
  let end = 0;
  for (const cue of cues) {
    if (!parts.length || cue.at - end >= 22000) parts.push([]);
    parts.at(-1)!.push(cue);
    end = Math.max(end, cue.end);
  }
  if (parts.length < 2 || parts.length > 64) return;
  const corrections: { at: number; delay: number }[] = [];
  for (const part of parts) {
    const matches = refs
      .map((r) => fit(part, r))
      .filter((v): v is number => v !== undefined);
    if (!matches.length || Math.max(...matches) - Math.min(...matches) > 500)
      return;
    const delay =
      Math.round(matches.reduce((a, b) => a + b, 0) / matches.length / 100) *
      100;
    corrections.push({
      at: part[0]!.at,
      delay: Math.abs(delay) < 600 ? 0 : delay,
    });
  }
  // A different edition needs evidence of both the original and shifted sections.
  if (
    corrections[0]?.at !== cues[0]?.at ||
    corrections[0]?.delay !== 0 ||
    !corrections.some((c) => Math.abs(c.delay) >= 1200)
  )
    return;
  const changes = corrections.filter(
    (c, i) => i === 0 || c.delay !== corrections[i - 1]!.delay,
  );
  const newestFirst = changes.slice().reverse();
  return {
    text: retime(text, (t) => newestFirst.find((c) => c.at <= t)?.delay ?? 0),
    changes: changes.slice(1),
  };
}

// Constant and gradual corrections require three independently matched windows.
// Never extend an isolated opening correction over an uncertain later edit.
export function alignTimeline(text: string, references: string[]) {
  const jump = alignBreaks(text, references);
  if (jump) return jump;
  const cues = readTimes(text);
  if (cues.length < 48) return;
  const refs = references
    .slice(0, 2)
    .map((r) => readTimes(r).map((c) => c.at))
    .filter((r) => r.length >= 48);
  if (!refs.length) return;
  const points: { at: number; delay: number }[] = [];
  for (let i = 0; i < 5; i++) {
    const start = Math.floor(((cues.length - 16) * i) / 4);
    const section = cues.slice(start, start + 16);
    const values = refs.map((r) => fit(section, r)).filter((v) => v != null);
    if (!values.length || Math.max(...values) - Math.min(...values) > 250)
      return;
    points.push({
      at: section[8]!.at,
      delay: Math.round(values.reduce((a, b) => a + b, 0) / values.length),
    });
  }
  const first = points[0]!,
    last = points[4]!,
    span = last.at - first.at;
  if (span < 120000) return;
  const slope = (last.delay - first.delay) / span;
  if (Math.abs(slope) > 0.005) return;
  const offset = (at: number) =>
    Math.round(first.delay + (at - first.at) * slope);
  if (points.some((p) => Math.abs(p.delay - offset(p.at)) > 180)) return;
  const bounds = [0, cues.at(-1)!.end].map((at) => ({ at, delay: offset(at) }));
  const peak = Math.max(...bounds.map((p) => Math.abs(p.delay)));
  if (peak < 600 || peak > 12000) return;
  return {
    text: retime(text, offset),
    changes: slope === 0 ? bounds.slice(0, 1) : bounds,
  };
}
