import type { FlowStatusResponse } from "../types/flow";

export function playbackOverview(status: FlowStatusResponse, now: number) {
  const age = now - Date.parse(status.sampled_at || "");
  const session =
    status.sessions?.find((s) => s.active_readers > 0) ?? status.sessions?.[0];
  const fresh = Number.isFinite(age) && age >= 0 && age < 10_000;
  const bufferAge = now - (session?.buffer_sampled_at_ms ?? 0);
  const bufferFresh =
    fresh &&
    !!session?.buffer_sampled_at_ms &&
    bufferAge >= 0 &&
    bufferAge < 10000;
  let cause = "unknown";
  let action = "inspect";
  if (!fresh) cause = "stale";
  else if (status.startup?.state === "METADATA") {
    cause = "metadata";
    action = "waitMetadata";
  } else if (session?.state === "WARM_IDLE") {
    cause = "idle";
    action = "leaveOpen";
  } else if (session && session.active_readers > 0) {
    if (session.state === "SEEK_RECOVERY") {
      cause = "seek";
      action = "waitBlock";
    } else if (session.buffer_ahead_bytes > 0) {
      cause = bufferFresh ? "ready" : "unknown";
      action = bufferFresh ? "leaveOpen" : "inspect";
    } else if (
      (status.storage_io?.wait_p95_us ?? 0) > 250000 &&
      (status.storage_io?.queued_jobs ?? 0) > 0 &&
      (session.recent_server_read_stalls ?? 0) > 0
    ) {
      cause = "storage";
    } else if (
      ["medium", "high"].includes(session.wait_explanation?.confidence ?? "") &&
      session.required_piece_suppliers === 0 &&
      now - (status.sparse?.sampled_at_ms ?? 0) < 5000 &&
      now >= (status.sparse?.sampled_at_ms ?? 0)
    ) {
      cause = "missing";
      action = "waitSuppliers";
    } else if (
      session.wait_reason === "DISCOVERY" ||
      session.wait_reason === "CONNECTION"
    ) {
      cause = "discovery";
      action = "waitSuppliers";
    } else {
      cause = "block";
      action = "waitBlock";
    }
  } else if (
    status.startup?.progress &&
    status.startup.progress.blocked_on !== "NONE"
  ) {
    cause = "block";
    action = "waitBlock";
  } else if (status.startup?.state === "ADAPTIVE_PREBUFFER") {
    cause = "reserve";
    action = "waitBlock";
  } else if (
    status.startup?.state === "READY" ||
    status.startup?.state === "PLAYING"
  ) {
    cause = "phone";
    action = "setupPhone";
  }
  const confidence =
    !fresh || cause === "unknown"
      ? "unknown"
      : ["metadata", "idle", "seek", "ready", "reserve"].includes(cause)
        ? "high"
        : "medium";
  const adviser = !fresh
    ? "inspect"
    : cause === "storage"
      ? "inspectStorage"
      : cause === "phone"
        ? "setupPhone"
        : session?.buffer_warning
          ? "pausePlayer"
          : action;
  const startup = status.startup;
  const steps = [
    { key: "metadata", complete: (startup?.metadata_ready_ms ?? -1) >= 0 },
    {
      key: "connection",
      complete:
        (startup?.first_peer_ms ?? -1) >= 0 ||
        (session?.connected_peers ?? 0) > 0,
    },
    {
      key: "required",
      complete:
        ["READY", "PLAYING"].includes(startup?.state ?? "") ||
        ((startup?.bootstrap_complete_ms ?? 0) > 0 &&
          !["INDEX", "HEAD_AND_INDEX"].includes(
            startup?.progress?.blocked_on ?? "",
          )),
    },
    {
      key: "reserve",
      complete:
        (startup?.startup_prebuffer_ms ?? 0) > 0 ||
        ["READY", "PLAYING"].includes(startup?.state ?? ""),
    },
    {
      key: "http",
      complete:
        (session?.range_request_count ?? 0) > 0 &&
        (session?.last_ttfb_ms ?? -1) >= 0,
    },
  ];
  return {
    cause,
    action,
    age: Number.isFinite(age) && age >= 0 ? age : null,
    fresh,
    session,
    bufferFresh,
    confidence,
    adviser,
    steps,
  };
}

export function playbackWaitExport(status: FlowStatusResponse, now: number) {
  const view = playbackOverview(status, now);
  const session = view.session;
  const nativeAge = now - (status.sparse?.sampled_at_ms ?? NaN);
  const nativeFresh =
    status.sparse?.known === true && nativeAge >= 0 && nativeAge < 5000;
  let reason = "unknown";
  if (view.cause === "stale") reason = "stale";
  else if (view.cause === "metadata") reason = "metadata";
  else if (
    view.cause === "discovery" ||
    status.startup?.wait_reason === "PEERS"
  )
    reason = "peerDiscovery";
  else if (
    nativeFresh &&
    (view.cause === "missing" || session?.wait_reason === "MISSING_CONNECTED")
  )
    reason = "missingPiece";
  else if (
    ["reserve", "storage"].includes(view.cause) ||
    session?.wait_reason === "CACHE_OR_PROBE"
  )
    reason = "serverBuffering";
  else if (
    (session?.active_readers ?? 0) > 0 &&
    (session?.download_rate ?? 0) > 0 &&
    view.bufferFresh
  )
    reason = "transfer";
  else if (view.cause === "ready") reason = "serverReady";
  else if (view.cause === "idle") reason = "idle";

  // Explicit allowlist. Never serialize the session, startup, or torrent object.
  const numberOrNull = (value?: number | null) =>
    typeof value === "number" && Number.isFinite(value) && value >= 0
      ? value
      : null;
  const events = status.timeline?.events ?? [];
  const latestEventMs = (kind: string): number | null => {
    for (let i = events.length - 1; i >= 0; i--) {
      const ev = events[i];
      if (!ev || ev.type !== kind) continue;
      if (
        typeof session?.file_index === "number" &&
        typeof ev.file === "number" &&
        ev.file !== session.file_index
      )
        continue;
      const ms = numberOrNull(ev.operation_ms) ?? numberOrNull(ev.elapsed_ms);
      if (ms !== null) return ms;
    }
    return null;
  };
  const warmReconnectCount = view.fresh
    ? numberOrNull(session?.warm_reconnect_count)
    : null;
  const warmReconnectTTFBMs =
    view.fresh && (session?.warm_reconnect_count ?? 0) > 0
      ? numberOrNull(session?.warm_reconnect_ttfb_ms)
      : null;
  const usefulPeerRecoveryMs = !view.fresh
    ? null
    : (status.network?.last_tracker_recovery_ms ?? 0) > 0
      ? numberOrNull(status.network?.last_tracker_recovery_ms)
      : (status.network?.last_address_recovery_ms ?? 0) > 0
        ? numberOrNull(status.network?.last_address_recovery_ms)
        : numberOrNull(status.startup?.first_peer_ms);
  const freshPieceDeliveryMs = !view.fresh
    ? null
    : (latestEventMs("first_block") ??
      numberOrNull(status.startup?.first_useful_block_ms) ??
      ((session?.cache_miss_bytes ?? 0) > 0
        ? (latestEventMs("recovery") ??
          numberOrNull(session?.seek_recovery_ms))
        : null));
  const cachedDeliveryMs = !view.fresh
    ? null
    : (session?.warm_reconnect_count ?? 0) > 0 &&
        warmReconnectTTFBMs !== null &&
        (session?.cache_miss_bytes ?? 0) === 0
      ? warmReconnectTTFBMs
      : (session?.cache_hit_bytes ?? 0) > 0 &&
          (session?.cache_miss_bytes ?? 0) === 0
        ? (latestEventMs("first_byte") ?? numberOrNull(session?.last_ttfb_ms))
        : null;
  const recoveredVia: "cached" | "fresh_piece" | "unknown" = !view.fresh
    ? "unknown"
    : cachedDeliveryMs !== null &&
        (freshPieceDeliveryMs === null ||
          ((session?.warm_reconnect_count ?? 0) > 0 &&
            (session?.cache_miss_bytes ?? 0) === 0))
      ? "cached"
      : freshPieceDeliveryMs !== null
        ? "fresh_piece"
        : "unknown";
  return {
    schema_version: 1,
    scope: "server_observation",
    wait_reason: reason,
    sample_age_ms: view.age,
    readable_buffer_bytes: view.bufferFresh
      ? numberOrNull(session?.readable_contiguous_bytes)
      : null,
    verified_buffer_bytes: view.bufferFresh
      ? numberOrNull(session?.verified_contiguous_bytes)
      : null,
    suppliers:
      nativeFresh && view.fresh
        ? numberOrNull(session?.required_piece_suppliers)
        : null,
    reconnect_timing: {
      warm_reconnect_count: warmReconnectCount,
      warm_reconnect_ttfb_ms: warmReconnectTTFBMs,
      cached_delivery_ms: cachedDeliveryMs,
      useful_peer_recovery_ms: usefulPeerRecoveryMs,
      fresh_piece_delivery_ms: freshPieceDeliveryMs,
      recovered_via: recoveredVia,
    },
  };
}
