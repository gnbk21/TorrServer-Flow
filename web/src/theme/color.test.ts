import { describe, it, expect } from "vitest";
import { dominantColor, isColor } from "./color";
describe("theme colors", () => {
  it("only accepts a six digit RGB color", () => {
    expect(isColor("#1aAB03")).toBe(true);
    for (const v of [
      null,
      "#fff",
      "black",
      "red;",
      "var(--x)",
      "#00000000",
      ["#ff0000"],
    ])
      expect(isColor(v)).toBe(false);
  });
  it("excludes transparent pixels and discounts black bars", () => {
    const sample = new Uint8ClampedArray([
      0, 0, 0, 255, 0, 0, 0, 255, 17, 100, 203, 255, 127, 255, 224, 0,
    ]);
    expect(dominantColor(sample)).toEqual("#1164cb");
    expect(() => dominantColor(new Uint8ClampedArray(4))).toThrow();
  });
});
