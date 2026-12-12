// Extracted from ./remoteSupportRuntime.ts

export interface RemoteSupportLatencySummary {
  count: number;
  averageMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  lastMs: number | null;
}

export interface RemoteSupportLatencySnapshot {
  captureDurationMs: RemoteSupportLatencySummary;
  frameIntervalMs: RemoteSupportLatencySummary;
  clientToServerMs: RemoteSupportLatencySummary;
  serverToViewerMs: RemoteSupportLatencySummary;
  clientToViewerMs: RemoteSupportLatencySummary;
  commandSentToExecutedMs: RemoteSupportLatencySummary;
  commandExecutedToVisibleFrameMs: RemoteSupportLatencySummary;
  commandSentToVisibleFrameMs: RemoteSupportLatencySummary;
}

export interface RemoteSupportMetricsSnapshot {
  watcherStatusPolls: number;
  viewerPolls: number;
  liveStatusConnections: number;
  liveViewerConnections: number;
  framesAccepted: number;
  framesRejected: number;
  framesPushed: number;
  totalFrameBytes: number;
  averageFrameBytes: number;
  lastFrameBytes: number | null;
  lastFrameAcceptedAt: string | null;
  lastViewerPollAt: string | null;
  commandsSent: number;
  commandsExecuted: number;
  clickCommandsSent: number;
  clickCommandsExecuted: number;
  clickSuccessRate: number | null;
  latency: RemoteSupportLatencySnapshot;
  startedAt: string;
}

type RemoteSupportMetric =
  | "watcherStatusPoll"
  | "viewerPoll"
  | "liveStatusConnected"
  | "liveViewerConnected"
  | "frameAccepted"
  | "frameRejected"
  | "framePushed";

type LatencyName = keyof RemoteSupportLatencySnapshot;

interface CommandTiming {
  commandId: string;
  feedKey: string;
  commandType: string;
  sentAt: number;
  executedAt: number | null;
  status: string | null;
}

export const startedAt = new Date();

const MAX_LATENCY_SAMPLES = 512;

const MAX_REASONABLE_LATENCY_MS = 5 * 60 * 1000;

export const metrics = {
  watcherStatusPolls: 0,
  viewerPolls: 0,
  liveStatusConnections: 0,
  liveViewerConnections: 0,
  framesAccepted: 0,
  framesRejected: 0,
  framesPushed: 0,
  totalFrameBytes: 0,
  lastFrameBytes: null as number | null,
  lastFrameAcceptedAt: null as Date | null,
  lastViewerPollAt: null as Date | null,
  commandsSent: 0,
  commandsExecuted: 0,
  clickCommandsSent: 0,
  clickCommandsExecuted: 0,
};

export const latencySamples: Record<LatencyName, number[]> = {
  captureDurationMs: [],
  frameIntervalMs: [],
  clientToServerMs: [],
  serverToViewerMs: [],
  clientToViewerMs: [],
  commandSentToExecutedMs: [],
  commandExecutedToVisibleFrameMs: [],
  commandSentToVisibleFrameMs: [],
};

export const frameReceivedAt = new Map<string, number>();

export const commandTimings = new Map<string, CommandTiming>();

export function finiteTimestamp(value: unknown): number | null {
  const numberValue = typeof value === "number" ? value : Number(value);
  return Number.isFinite(numberValue) && numberValue > 0 ? numberValue : null;
}

export function recordLatency(name: LatencyName, value: unknown): void {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > MAX_REASONABLE_LATENCY_MS) return;
  const rounded = Math.round(numeric * 100) / 100;
  const samples = latencySamples[name];
  samples.push(rounded);
  if (samples.length > MAX_LATENCY_SAMPLES) samples.splice(0, samples.length - MAX_LATENCY_SAMPLES);
}

function percentile(sorted: readonly number[], ratio: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * ratio) - 1));
  return sorted[index] ?? 0;
}

function latencySummary(name: LatencyName): RemoteSupportLatencySummary {
  const samples = latencySamples[name];
  if (samples.length === 0) {
    return { count: 0, averageMs: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, maxMs: 0, lastMs: null };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const total = samples.reduce((sum, value) => sum + value, 0);
  return {
    count: samples.length,
    averageMs: Math.round((total / samples.length) * 100) / 100,
    p50Ms: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    p99Ms: percentile(sorted, 0.99),
    maxMs: sorted[sorted.length - 1] ?? 0,
    lastMs: samples[samples.length - 1] ?? null,
  };
}

export function frameTimingKey(feedKey: string, capturedAt: number): string {
  return `${feedKey}\u0001${Math.round(capturedAt)}`;
}

function latencySnapshot(): RemoteSupportLatencySnapshot {
  return {
    captureDurationMs: latencySummary("captureDurationMs"),
    frameIntervalMs: latencySummary("frameIntervalMs"),
    clientToServerMs: latencySummary("clientToServerMs"),
    serverToViewerMs: latencySummary("serverToViewerMs"),
    clientToViewerMs: latencySummary("clientToViewerMs"),
    commandSentToExecutedMs: latencySummary("commandSentToExecutedMs"),
    commandExecutedToVisibleFrameMs: latencySummary("commandExecutedToVisibleFrameMs"),
    commandSentToVisibleFrameMs: latencySummary("commandSentToVisibleFrameMs"),
  };
}

export function metricsSnapshot(): RemoteSupportMetricsSnapshot {
  return {
    watcherStatusPolls: metrics.watcherStatusPolls,
    viewerPolls: metrics.viewerPolls,
    liveStatusConnections: metrics.liveStatusConnections,
    liveViewerConnections: metrics.liveViewerConnections,
    framesAccepted: metrics.framesAccepted,
    framesRejected: metrics.framesRejected,
    framesPushed: metrics.framesPushed,
    totalFrameBytes: metrics.totalFrameBytes,
    averageFrameBytes: metrics.framesAccepted > 0 ? Math.round(metrics.totalFrameBytes / metrics.framesAccepted) : 0,
    lastFrameBytes: metrics.lastFrameBytes,
    lastFrameAcceptedAt: metrics.lastFrameAcceptedAt?.toISOString() ?? null,
    lastViewerPollAt: metrics.lastViewerPollAt?.toISOString() ?? null,
    commandsSent: metrics.commandsSent,
    commandsExecuted: metrics.commandsExecuted,
    clickCommandsSent: metrics.clickCommandsSent,
    clickCommandsExecuted: metrics.clickCommandsExecuted,
    clickSuccessRate:
      metrics.clickCommandsSent > 0
        ? Math.round((metrics.clickCommandsExecuted / metrics.clickCommandsSent) * 10_000) / 10_000
        : null,
    latency: latencySnapshot(),
    startedAt: startedAt.toISOString(),
  };
}

export function recordRemoteSupportMetric(metric: RemoteSupportMetric, value?: number): void {
  switch (metric) {
    case "watcherStatusPoll":
      metrics.watcherStatusPolls += 1;
      return;
    case "viewerPoll":
      metrics.viewerPolls += 1;
      metrics.lastViewerPollAt = new Date();
      return;
    case "liveStatusConnected":
      metrics.liveStatusConnections += 1;
      return;
    case "liveViewerConnected":
      metrics.liveViewerConnections += 1;
      return;
    case "frameRejected":
      metrics.framesRejected += 1;
      return;
    case "framePushed":
      metrics.framesPushed += Number.isFinite(value) && (value ?? 0) > 0 ? Math.floor(value as number) : 1;
      return;
    case "frameAccepted": {
      const safeBytes = Number.isFinite(value) && (value ?? 0) > 0 ? Math.floor(value as number) : 0;
      metrics.framesAccepted += 1;
      metrics.totalFrameBytes += safeBytes;
      metrics.lastFrameBytes = safeBytes;
      metrics.lastFrameAcceptedAt = new Date();
      return;
    }
  }
}

/** Records the time the viewer painted a frame and closes any command→visible samples. */
export function recordRemoteSupportViewerRendered(input: {
  feedKey: string;
  capturedAt: number;
  viewerRenderedAt: number;
}): void {
  const capturedAt = finiteTimestamp(input.capturedAt);
  const viewerRenderedAt = finiteTimestamp(input.viewerRenderedAt);
  if (!capturedAt || !viewerRenderedAt || !input.feedKey) return;

  const frameKey = frameTimingKey(input.feedKey, capturedAt);
  const receivedAt = frameReceivedAt.get(frameKey);
  if (receivedAt) {
    recordLatency("serverToViewerMs", viewerRenderedAt - receivedAt);
    frameReceivedAt.delete(frameKey);
  }
  recordLatency("clientToViewerMs", viewerRenderedAt - capturedAt);

  for (const [commandId, timing] of commandTimings) {
    if (timing.feedKey !== input.feedKey || timing.executedAt == null || timing.status !== "executed") continue;
    // Only a frame captured after execution can contain the result of that
    // command. The viewer paint timestamp closes the full visible-latency span.
    if (capturedAt < timing.executedAt) continue;
    recordLatency("commandExecutedToVisibleFrameMs", viewerRenderedAt - timing.executedAt);
    recordLatency("commandSentToVisibleFrameMs", viewerRenderedAt - timing.sentAt);
    commandTimings.delete(commandId);
  }
}
