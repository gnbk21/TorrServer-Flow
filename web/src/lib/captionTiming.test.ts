import { expect, it } from "vitest";
import {
  alignTimeline,
  alignBreaks,
  onlineTimingKey,
  shiftCaptions,
} from "./captionTiming";

const stamp = (s: number) =>
  new Date(Math.round(s * 1000)).toISOString().slice(11, 23);
const vtt = (cues: number[], label = "English") =>
  "WEBVTT\n\n" +
  cues
    .map((t) => stamp(t) + " --> " + stamp(t + 1) + "\n" + label + "\n\n")
    .join("");
// Dialogue onset samples in the two editions, without dialogue content.
const before = [
  170, 172.4, 176.5, 177.8, 179.2, 180.9, 184.3, 186.9, 190.6, 193.5, 196.3,
  197.9, 204.5, 209.5,
];
const after = [
  302.6, 314.9, 316.7, 319.7, 321.3, 323.4, 325.9, 329.2, 331.5, 335.7, 340.6,
  350.6, 352, 355.2, 359, 361.6, 365.6, 368.4,
];
it("regenerates from the original without shifting cues before a break", () => {
  const x =
    "WEBVTT\n\n00:04:59.000 --> 00:04:59.800\nBefore\n\n00:05:01.000 --> 00:05:03.000\nAfter\n";
  const y = x.replace("05:01.000 --> 00:05:03", "05:09.000 --> 00:05:11");
  expect(shiftCaptions(x, 8, 300)).toBe(y);
  expect(shiftCaptions(x, 8, 300)).toBe(y);
});
it("distinguishes offset and drift from inconsistent references", () => {
  const times = [0, 150, 300, 450, 600].flatMap((n) =>
    after.slice(0, 16).map((v) => n + v),
  );
  const x = vtt(times),
    later = shiftCaptions(x, 2);
  expect(alignTimeline(x, [later])?.text).toBe(later);
  expect(alignTimeline(x, [later, x])).toBeUndefined();
  const drift = vtt(times.map((t) => t + t * 0.002));
  expect(alignTimeline(x, [drift])?.changes.length).toBe(2);
});
const original = vtt([...before, ...after]);
const reference = vtt(
  [
    169.6, 172, 176, 177.4, 178.7, 180.5, 183.8, 186.4, 190.2, 193, 195.8,
    197.4, 204.1, 209.1, 312, 324.4, 326.3, 329.2, 330.8, 332.9, 335.5, 338.7,
    341.1, 345.3, 350.1, 360.1, 361.6, 364.7, 368.5, 371.1, 375.1, 378,
  ],
  "Other language",
);
it("corrects a post-opening break without moving the first act or changing the language", () => {
  const result = alignBreaks(original, [reference]);
  expect(result?.changes).toEqual([{ at: 302600, delay: 9500 }]);
  expect(result?.text).toContain("00:03:29.500 --> 00:03:30.500");
  expect(result?.text).toContain("00:05:12.100 --> 00:05:13.100");
  expect(result?.text).not.toContain("Other language");
  expect(alignBreaks(result!.text, [reference])).toBeUndefined();
});
it("leaves weak, contradictory and uniform references alone", () => {
  expect(alignBreaks(original, [vtt(after)])).toBeUndefined();
  expect(alignBreaks(original, [reference, original])).toBeUndefined();
  expect(alignBreaks(original, [shiftCaptions(original, 8)])).toBeUndefined();
  expect(alignBreaks(original, [])).toBeUndefined();
});
it("keeps saved delays separate per file and source and clamps early cues", () => {
  expect(shiftCaptions(vtt([1, 59.5]), 8)).toBe(vtt([9, 67.5]));
  expect(shiftCaptions(vtt([1, 2.5, 8]), -3)).toContain(
    "00:00:00.000 --> 00:00:00.500",
  );
  expect(shiftCaptions(original, 0)).toBe(original);
  expect(shiftCaptions(vtt([100, 303]), 9.5, 240)).toBe(vtt([100, 312.5]));
  expect(onlineTimingKey("a", 1, "track")).not.toBe(
    onlineTimingKey("a", 2, "track"),
  );
  expect(onlineTimingKey("a", 1, "track")).not.toBe(
    onlineTimingKey("a", 1, "other"),
  );
});
