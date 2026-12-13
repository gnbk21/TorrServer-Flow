import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

// Keep a single source catalog for translators. Only English is preloaded
// as the fallback for every page, even when a different language is active.
export function localeChunks(): Plugin {
  return {
    name: "flow-english-settings",
    resolveId(id) {
      if (id === "virtual:flow-en-shell" || id === "virtual:flow-en-settings")
        return "\0" + id;
    },
    load(id) {
      if (
        id !== "\0virtual:flow-en-shell" &&
        id !== "\0virtual:flow-en-settings"
      )
        return;
      const file = fileURLToPath(
        new URL("../src/i18n/locales/en/translation.json", import.meta.url),
      );
      this.addWatchFile(file);
      const { settings, SettingsDialog, ...shell } = JSON.parse(
        readFileSync(file, "utf8"),
      );
      const { CacheSize, ...dialog } = SettingsDialog;
      const {
        apply,
        unsaved,
        unsavedHint,
        keepEditing,
        discard,
        integrationStatus,
        gstUnavailable,
        lanTitle,
        lanHint,
        lanRun,
        lanResult,
        draftConflict,
        fields,
        ...page
      } = settings;
      const { TrackTimecode, ...otherFields } = fields;
      return (
        "export default " +
        JSON.stringify(
          id.endsWith("-shell")
            ? {
                ...shell,
                SettingsDialog: { CacheSize },
                settings: {
                  apply,
                  unsaved,
                  unsavedHint,
                  keepEditing,
                  discard,
                  integrationStatus,
                  gstUnavailable,
                  lanTitle,
                  lanHint,
                  lanRun,
                  lanResult,
                  draftConflict,
                  fields: { TrackTimecode },
                },
              }
            : {
                settings: { ...page, fields: otherFields },
                SettingsDialog: dialog,
              },
        )
      );
    },
  };
}
