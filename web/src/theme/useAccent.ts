import { useLayoutEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../api/client";
import { browserAccent, isColor } from "./color";

export function useAccent(palette: string, custom: string) {
  const auto = palette === "adaptive";
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const [cached] = useState(() => {
    try {
      const value: unknown = JSON.parse(
        localStorage.getItem("flow.ui.lastAccent") || "null",
      );
      if (isColor(value)) return value;
    } catch {
      /* Storage unavailable */
    }
  });
  const [browser, setBrowser] = useState<string>();
  const desktop = useQuery({
    queryKey: ["desktop-accent"],
    enabled: auto && local,
    queryFn: ({ signal }) =>
      apiClient<{ accent: string }>("/flow/appearance", {
        signal,
        cache: "no-store",
        timeoutMs: 3000,
      }),
    refetchInterval: 30000,
    refetchOnWindowFocus: "always",
    retry: false,
  });
  useLayoutEffect(() => {
    if (!auto) return;
    const refresh = () => {
      if (!document.hidden) setBrowser(browserAccent());
    };
    refresh();
    const id = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [auto]);
  const windows =
    local && isColor(desktop.data?.accent) ? desktop.data.accent : undefined;
  const source = windows ? "windows" : browser ? "browser" : "fallback";
  const seed =
    palette === "custom"
      ? custom
      : auto
        ? (windows ??
          (desktop.isLoading ? cached : undefined) ??
          browser ??
          custom)
        : undefined;
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (seed) root.style.setProperty("--flow-seed", seed);
    else root.style.removeProperty("--flow-seed");
    if (auto && seed && !desktop.isLoading)
      try {
        localStorage.setItem("flow.ui.lastAccent", JSON.stringify(seed));
      } catch {
        /* in memory only */
      }
  }, [auto, seed, desktop.isLoading]);
  return { source, seed };
}
