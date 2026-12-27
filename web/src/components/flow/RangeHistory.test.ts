import { it, expect } from "vitest";
import { appendSample } from "./RangeHistory";
it("bounds history, deduplicates snapshots and resets after a restart", () => {
  const first = { time: 0, hit: 1, miss: 0, wait: 0, buffer: 12, write: 0 };
  let list: ReturnType<typeof appendSample> = [first];
  expect(appendSample(list, first)).toBe(list);
  for (let i = 1; i <= 80; i++)
    list = appendSample(list, { ...first, time: i * 1000 });
  expect(list.length).toBe(60);
  expect(list[0]?.time).toBe(21000);
  expect(appendSample(list, { ...first, time: 81000, hit: 0 })).toHaveLength(1);
});
