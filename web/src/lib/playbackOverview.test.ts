import { expect, test } from "vitest";
import { playbackOverview, playbackWaitExport } from "./playbackOverview";
import type { FlowStatusResponse, FlowSession } from "../types/flow";

const now = Date.parse("2026-10-22T10:00:00Z");
const session = {
  active_readers: 1,
  state: "PLAYING",
  buffer_ahead_bytes: 0,
  required_piece_suppliers: 0,
  wait_explanation: { confidence: "high" },
  buffer_sampled_at_ms: now,
} as FlowSession;
const status = {
  hash: "fixture",
  sampled_at: new Date(now).toISOString(),
  sessions: [session],
  sparse: { known: true, sampled_at_ms: now },
} as FlowStatusResponse;
test("stale or future evidence cannot diagnose the swarm", () => {
  expect(playbackOverview(status, now + 11000).cause).toBe("stale");
  expect(playbackOverview(status, now + 11000).age).toBe(11000);
  expect(playbackOverview(status, now + 11000).confidence).toBe("unknown");
  expect(playbackOverview(status, now - 1).cause).toBe("stale");
  expect(
    playbackOverview(
      { ...status, sparse: { known: true, sampled_at_ms: now - 6000 } },
      now,
    ).cause,
  ).toBe("block");
});
test("seeks, idle, supplier evidence and buffer are distinct", () => {
  expect(playbackOverview(status, now).cause).toBe("missing");
  expect(
    playbackOverview(
      { ...status, sessions: [{ ...session, state: "SEEK_RECOVERY" }] },
      now,
    ).cause,
  ).toBe("seek");
  expect(
    playbackOverview(
      {
        ...status,
        sessions: [{ ...session, state: "WARM_IDLE", active_readers: 0 }],
      },
      now,
    ).cause,
  ).toBe("idle");
  const view = playbackOverview(
    { ...status, sessions: [{ ...session, buffer_ahead_bytes: 1024 }] },
    now,
  );
  expect(view.cause).toBe("ready");
  expect(view.bufferFresh).toBe(true);
  for (const timestamp of [undefined, 0, now - 11000, now + 1000]) {
    const stale = playbackOverview(
      {
        ...status,
        sessions: [
          {
            ...session,
            buffer_ahead_bytes: 1024,
            buffer_sampled_at_ms: timestamp,
          },
        ],
      },
      now,
    );
    expect(stale.cause).toBe("unknown");
    expect(stale.bufferFresh).toBe(false);
  }
  expect(
    playbackOverview(
      {
        ...status,
        sessions: [{ ...session, buffer_sampled_at_ms: undefined }],
      },
      now,
    ).bufferFresh,
  ).toBe(false);
});

test("playback export only contains known reasons and numeric evidence", () => {
  const snapshot = {
    ...status,
    hash: "hidden-torrent-id",
    sessions: [
      {
        ...session,
        group: "hidden-peer-address",
        media_path: "hidden-file-path",
        stream_url: "hidden-url-and-token",
        readable_contiguous_bytes: 1234,
        verified_contiguous_bytes: 1000,
      },
    ],
  };
  expect(playbackWaitExport(snapshot, now)).toEqual({
    schema_version: 1,
    scope: "server_observation",
    wait_reason: "missingPiece",
    sample_age_ms: 0,
    readable_buffer_bytes: 1234,
    verified_buffer_bytes: 1000,
    suppliers: 0,
    reconnect_timing: {
      warm_reconnect_count: null,
      warm_reconnect_ttfb_ms: null,
      cached_delivery_ms: null,
      useful_peer_recovery_ms: null,
      fresh_piece_delivery_ms: null,
      recovered_via: "unknown",
    },
  });
  expect(
    playbackWaitExport(
      {
        ...snapshot,
        startup: {
          ...snapshot.startup!,
          first_peer_ms: 420,
          first_useful_block_ms: 910,
        },
        sessions: [
          {
            ...session,
            warm_reconnect_count: 1,
            warm_reconnect_ttfb_ms: 18,
            cache_hit_bytes: 65536,
            cache_miss_bytes: 0,
          },
        ],
        timeline: {
          source: "server",
          dropped: 0,
          events: [
            {
              time: "2026-10-22T09:59:59Z",
              elapsed_ms: 910,
              operation_ms: 45,
              type: "first_block",
              file: 0,
            },
          ],
        },
      },
      now,
    ).reconnect_timing,
  ).toEqual({
    warm_reconnect_count: 1,
    warm_reconnect_ttfb_ms: 18,
    cached_delivery_ms: 18,
    useful_peer_recovery_ms: 420,
    fresh_piece_delivery_ms: 45,
    recovered_via: "cached",
  });
  const freshPayload = playbackWaitExport(
    {
      ...snapshot,
      network: {
        state: "ADDRESS_READY",
        connectivity: "ONLINE",
        addresses: ["203.0.113.10"],
        checked_at: "2026-10-22T10:00:00Z",
        changed_at: "2026-10-22T09:59:00Z",
        next_check_seconds: 10,
        reannounce_count: 1,
        last_tracker_recovery_ms: 680,
      },
      sessions: [
        {
          ...session,
          warm_reconnect_count: 1,
          warm_reconnect_ttfb_ms: 1450,
          cache_hit_bytes: 0,
          cache_miss_bytes: 16384,
          seek_recovery_ms: 1450,
        },
      ],
    },
    now,
  );
  expect(freshPayload.reconnect_timing).toEqual({
    warm_reconnect_count: 1,
    warm_reconnect_ttfb_ms: 1450,
    cached_delivery_ms: null,
    useful_peer_recovery_ms: 680,
    fresh_piece_delivery_ms: 1450,
    recovered_via: "fresh_piece",
  });
  const serialized = JSON.stringify(freshPayload);
  for (const secret of [
    "hidden-torrent-id",
    "hidden-peer-address",
    "hidden-file-path",
    "hidden-url-and-token",
    "203.0.113.10",
  ]) {
    expect(serialized).not.toContain(secret);
  }
  const stalePayload = playbackWaitExport(snapshot, now + 11000);
  expect(stalePayload.wait_reason).toBe("stale");
  expect(stalePayload.reconnect_timing).toEqual({
    warm_reconnect_count: null,
    warm_reconnect_ttfb_ms: null,
    cached_delivery_ms: null,
    useful_peer_recovery_ms: null,
    fresh_piece_delivery_ms: null,
    recovered_via: "unknown",
  });
  expect(
    playbackWaitExport(
      {
        ...snapshot,
        sessions: [],
        startup: { ...snapshot.startup!, state: "METADATA" },
      },
      now,
    ).wait_reason,
  ).toBe("metadata");
  expect(
    playbackWaitExport(
      {
        ...snapshot,
        sessions: [],
        startup: { ...snapshot.startup!, wait_reason: "PEERS" },
      },
      now,
    ).wait_reason,
  ).toBe("peerDiscovery");
  expect(
    playbackWaitExport(
      {
        ...snapshot,
        sessions: [
          { ...session, buffer_ahead_bytes: 1234, download_rate: 1234 },
        ],
      },
      now,
    ).wait_reason,
  ).toBe("transfer");
});
