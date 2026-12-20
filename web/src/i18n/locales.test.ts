import { describe, it, expect } from "vitest";
import diagnostics from "virtual:flow-en-diagnostics";
import shell from "virtual:flow-en-shell";
import settings from "virtual:flow-en-settings";
import en from "./locales/en/translation.json";
const resources = import.meta.glob<{ default: Record<string, unknown> }>(
  "./locales/*/translation.json",
  { eager: true },
);
function flatten(
  value: Record<string, unknown>,
  prefix = "",
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, v]) =>
      typeof v === "string"
        ? [[prefix + key, v]]
        : v && typeof v === "object"
          ? Object.entries(
              flatten(v as Record<string, unknown>, prefix + key + "."),
            )
          : [],
    ),
  );
}
describe("modern language coverage", () => {
  const english = flatten(en);
  it("splits the fallback without losing settings keys or shared player labels", () => {
    const startup = flatten(shell);
    const deferred = { ...flatten(settings), ...flatten(diagnostics) };
    for (const name of ["lanTitle", "lanHint", "lanRun", "lanResult"])
      expect(startup["settings." + name]).toBeTruthy();
    expect(startup["settings.fields.TrackTimecode"]).toBeTruthy();
    expect(startup["SettingsDialog.CacheSize"]).toBeTruthy();
    expect(startup["settings.tabs.general"]).toBeUndefined();
    expect(Object.keys(deferred).length).toBeGreaterThan(100);
    expect(Object.keys(deferred).filter((key) => key in startup)).toEqual([]);
    expect({ ...startup, ...deferred }).toEqual(english);
  });
  const keys = Object.keys(english).filter((key) =>
    /^(look|aboutFlow|studio|nav|status|dashboard|flow|torrent|pairing|search|settings|runtime|app|reliability)\./.test(
      key,
    ),
  );
  for (const [name, module] of Object.entries(resources))
    it(name, () => {
      const translated = flatten(module.default);
      for (const key of keys) {
        expect(translated[key], key).toBeTruthy();
        expect(translated[key]?.match(/{{\w+}}/g) || [], key).toEqual(
          english[key]?.match(/{{\w+}}/g) || [],
        );
      }
    });
});
