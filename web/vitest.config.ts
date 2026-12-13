import { defineConfig } from "vitest/config";
import { localeChunks } from "./scripts/localeChunks.ts";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react(), localeChunks()],
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    restoreMocks: true,
  },
});
