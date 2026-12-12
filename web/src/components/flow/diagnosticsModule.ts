import { lazy } from "react";
const load = () =>
  import("./FlowDiagnosticsDrawer").then((module) => ({
    default: module.FlowDiagnosticsDrawer,
  }));
let pending: ReturnType<typeof load> | undefined;
function fetchModule() {
  return (pending ??= load().catch((error) => {
    pending = undefined;
    throw error;
  }));
}
export const Diagnostics = lazy(fetchModule);
// Prefetch only the UI chunk. The open drawer owns telemetry requests.
export function prepareDiagnostics() {
  if (
    document.hidden ||
    (navigator as Navigator & { connection?: { saveData?: boolean } })
      .connection?.saveData
  )
    return;
  void fetchModule().catch(() => {
    /* A click can retry a failed preload. */
  });
}
