// Presence pruning, the presence-history gate and audit retention are
// exercised in tests/user-presence-route-broadcast.test.ts and
// tests/audit-trail.test.ts; frame and paint telemetry over the binary
// transport in tests/screen-feed-websocket-transport.test.ts, command
// telemetry in tests/ui/remote-control-transport-behavior.test.ts and
// tests/websocket-server-routing-coverage.test.ts.
import {
  getRemoteSupportRuntimeSnapshot,
  recordRemoteSupportCommandTelemetry,
  recordRemoteSupportFrameReceived,
  recordRemoteSupportViewerRendered,
  resetRemoteSupportMetrics,
} from "../server/services/remote-support-runtime/remoteSupportRuntime";

describe("remote support Phase 16 latency measurement", () => {
  beforeEach(() => {
    resetRemoteSupportMetrics();
  });

  it("measures capture, frame interval and producer/server/viewer latency", () => {
    const feedKey = "target\u0000tab-a";
    recordRemoteSupportFrameReceived({ feedKey, capturedAt: 1_000, serverReceivedAt: 1_100, captureDurationMs: 35 });
    recordRemoteSupportViewerRendered({ feedKey, capturedAt: 1_000, viewerRenderedAt: 1_180 });
    recordRemoteSupportFrameReceived({ feedKey, capturedAt: 2_000, serverReceivedAt: 2_080, captureDurationMs: 40 });
    recordRemoteSupportViewerRendered({ feedKey, capturedAt: 2_000, viewerRenderedAt: 2_160 });

    const latency = getRemoteSupportRuntimeSnapshot().metrics.latency;
    expect(latency.captureDurationMs.count).toBe(2);
    expect(latency.captureDurationMs.p95Ms).toBe(40);
    expect(latency.frameIntervalMs.p95Ms).toBe(1_000);
    expect(latency.clientToServerMs.p95Ms).toBe(100);
    expect(latency.serverToViewerMs.p95Ms).toBe(80);
    expect(latency.clientToViewerMs.p95Ms).toBe(180);
  });

  it("correlates click sent, executed and first post-execution rendered frame", () => {
    const feedKey = "target\u0000tab-a";
    recordRemoteSupportCommandTelemetry({
      event: "sent",
      commandId: "cmd-1",
      feedKey,
      commandType: "click",
      sentAt: 10_000,
    });
    recordRemoteSupportCommandTelemetry({
      event: "result",
      commandId: "cmd-1",
      feedKey,
      commandType: "click",
      sentAt: 10_000,
      executedAt: 10_090,
      status: "executed",
    });
    recordRemoteSupportViewerRendered({ feedKey, capturedAt: 10_120, viewerRenderedAt: 10_180 });

    const metrics = getRemoteSupportRuntimeSnapshot().metrics;
    expect(metrics.commandsSent).toBe(1);
    expect(metrics.commandsExecuted).toBe(1);
    expect(metrics.clickCommandsSent).toBe(1);
    expect(metrics.clickCommandsExecuted).toBe(1);
    expect(metrics.clickSuccessRate).toBe(1);
    expect(metrics.latency.commandSentToExecutedMs.p95Ms).toBe(90);
    expect(metrics.latency.commandExecutedToVisibleFrameMs.p95Ms).toBe(90);
    expect(metrics.latency.commandSentToVisibleFrameMs.p95Ms).toBe(180);
  });
});
