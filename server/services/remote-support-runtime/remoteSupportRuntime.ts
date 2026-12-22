import {
  startedAt,
  metrics,
  latencySamples,
  frameReceivedAt,
  commandTimings,
  finiteTimestamp,
  recordLatency,
  frameTimingKey,
  metricsSnapshot,
  type RemoteSupportMetricsSnapshot,
} from "./remoteSupportRuntimeHelpers";
export {
  recordRemoteSupportMetric,
  recordRemoteSupportViewerRendered,
  type RemoteSupportLatencySummary,
  type RemoteSupportLatencySnapshot,
  type RemoteSupportMetricsSnapshot,
} from "./remoteSupportRuntimeHelpers";

export type RemoteSupportFlagName =
  "screenFeedEnabled" | "fastScreenFeed" | "remoteControl" | "keyboardControl" | "sensitiveActionProtection";

export interface RemoteSupportFlags {
  screenFeedEnabled: boolean;
  fastScreenFeed: boolean;
  remoteControl: boolean;
  keyboardControl: boolean;
  sensitiveActionProtection: boolean;
}

export interface RemoteSupportRuntimeSnapshot {
  flags: RemoteSupportFlags;
  revision: number;
  updatedAt: string;
  updatedBy: string;
  hardDisabled: boolean;
  metrics: RemoteSupportMetricsSnapshot;
}

const HARD_DISABLED = process.env.DISABLE_SCREEN_FEED === "true";
const MAX_FRAME_TIMING_ENTRIES = 2048;
const MAX_COMMAND_TIMING_ENTRIES = 2048;

function productionFeatureEnabled(environmentKey: string): boolean {
  if (HARD_DISABLED || process.env.NODE_ENV !== "production") return false;
  return process.env[environmentKey]?.trim().toLowerCase() !== "false";
}

function fastScreenFeedBootEnabled(): boolean {
  if (HARD_DISABLED) return false;
  return process.env.REMOTE_SUPPORT_FAST_SCREEN_FEED?.trim().toLowerCase() !== "false";
}

const productionRemoteControlEnabled = productionFeatureEnabled("REMOTE_SUPPORT_REMOTE_CONTROL");
const productionKeyboardControlEnabled =
  productionRemoteControlEnabled && productionFeatureEnabled("REMOTE_SUPPORT_KEYBOARD_CONTROL");

const bootFlags: RemoteSupportFlags = {
  screenFeedEnabled: !HARD_DISABLED,
  // The binary WebSocket transport is the normal screen-view path. Deployments
  // can explicitly opt out, and the Developer runtime switch remains an
  // immediate rollback path.
  fastScreenFeed: fastScreenFeedBootEnabled(),
  remoteControl: productionRemoteControlEnabled,
  keyboardControl: productionKeyboardControlEnabled,
  sensitiveActionProtection: true,
};

let flags: RemoteSupportFlags = { ...bootFlags };
let revision = 1;
let updatedAt = startedAt;
let updatedBy = "system";

const lastCapturedAtByFeed = new Map<string, number>();

function normalizeFlags(next: RemoteSupportFlags): RemoteSupportFlags {
  const normalized = { ...next };

  if (HARD_DISABLED || !normalized.screenFeedEnabled) {
    normalized.screenFeedEnabled = false;
    normalized.fastScreenFeed = false;
    normalized.remoteControl = false;
    normalized.keyboardControl = false;
  }

  if (!normalized.remoteControl) {
    normalized.keyboardControl = false;
  }

  if (normalized.remoteControl || normalized.keyboardControl) {
    normalized.sensitiveActionProtection = true;
  }

  return normalized;
}

function trimOldestMapEntries<K, V>(map: Map<K, V>, maximum: number): void {
  while (map.size > maximum) {
    const first = map.keys().next();
    if (first.done) return;
    map.delete(first.value);
  }
}

export function getRemoteSupportRuntimeSnapshot(): RemoteSupportRuntimeSnapshot {
  return {
    flags: { ...flags },
    revision,
    updatedAt: updatedAt.toISOString(),
    updatedBy,
    hardDisabled: HARD_DISABLED,
    metrics: metricsSnapshot(),
  };
}

export function isRemoteSupportEnabled(flag: RemoteSupportFlagName): boolean {
  return flags[flag];
}

export function updateRemoteSupportFlags(
  patch: Partial<RemoteSupportFlags>,
  actor: string
): RemoteSupportRuntimeSnapshot {
  const allowedKeys: RemoteSupportFlagName[] = [
    "screenFeedEnabled",
    "fastScreenFeed",
    "remoteControl",
    "keyboardControl",
    "sensitiveActionProtection",
  ];

  const safePatch = Object.fromEntries(
    Object.entries(patch).filter(
      ([key, value]) => allowedKeys.includes(key as RemoteSupportFlagName) && typeof value === "boolean"
    )
  ) as Partial<RemoteSupportFlags>;

  flags = normalizeFlags({ ...flags, ...safePatch });
  revision += 1;
  updatedAt = new Date();
  updatedBy = actor || "unknown";
  return getRemoteSupportRuntimeSnapshot();
}

export function emergencyDisableRemoteSupport(actor: string): RemoteSupportRuntimeSnapshot {
  flags = {
    screenFeedEnabled: false,
    fastScreenFeed: false,
    remoteControl: false,
    keyboardControl: false,
    sensitiveActionProtection: true,
  };
  revision += 1;
  updatedAt = new Date();
  updatedBy = actor || "unknown";
  return getRemoteSupportRuntimeSnapshot();
}

export function restoreRemoteSupportBootDefaults(actor: string): RemoteSupportRuntimeSnapshot {
  flags = normalizeFlags({ ...bootFlags });
  revision += 1;
  updatedAt = new Date();
  updatedBy = actor || "unknown";
  return getRemoteSupportRuntimeSnapshot();
}

/** Records capture cost and producer→server timing for the real binary frame path. */
export function recordRemoteSupportFrameReceived(input: {
  feedKey: string;
  capturedAt: number;
  serverReceivedAt?: number;
  captureDurationMs?: number | null;
}): void {
  const capturedAt = finiteTimestamp(input.capturedAt);
  const serverReceivedAt = finiteTimestamp(input.serverReceivedAt ?? Date.now());
  if (!capturedAt || !serverReceivedAt || !input.feedKey) return;

  recordLatency("clientToServerMs", serverReceivedAt - capturedAt);
  if (input.captureDurationMs != null) recordLatency("captureDurationMs", input.captureDurationMs);

  const previous = lastCapturedAtByFeed.get(input.feedKey);
  if (previous && capturedAt > previous) recordLatency("frameIntervalMs", capturedAt - previous);
  lastCapturedAtByFeed.set(input.feedKey, capturedAt);

  frameReceivedAt.set(frameTimingKey(input.feedKey, capturedAt), serverReceivedAt);
  trimOldestMapEntries(frameReceivedAt, MAX_FRAME_TIMING_ENTRIES);
}

export function recordRemoteSupportCommandTelemetry(input: {
  event: "sent" | "result";
  commandId: string;
  feedKey: string;
  commandType?: string;
  sentAt?: number;
  executedAt?: number;
  status?: string;
}): void {
  const commandId = String(input.commandId ?? "")
    .trim()
    .slice(0, 128);
  const feedKey = String(input.feedKey ?? "").slice(0, 320);
  if (!commandId || !feedKey) return;

  if (input.event === "sent") {
    return resolveSentTimestamp(input, commandId, feedKey);
  }

  const existing = commandTimings.get(commandId);
  const sentAt = finiteTimestamp(input.sentAt) ?? existing?.sentAt ?? null;
  const executedAt = finiteTimestamp(input.executedAt);
  if (!sentAt || !executedAt) return;
  const commandType = String(input.commandType ?? existing?.commandType ?? "unknown").slice(0, 80);
  const status = String(input.status ?? "").slice(0, 40);

  if (!existing) {
    metrics.commandsSent += 1;
    if (commandType === "click") metrics.clickCommandsSent += 1;
  }
  if (status === "executed" && existing?.status !== "executed") {
    metrics.commandsExecuted += 1;
    if (commandType === "click") metrics.clickCommandsExecuted += 1;
  }
  recordLatency("commandSentToExecutedMs", executedAt - sentAt);

  if (status !== "executed") {
    commandTimings.delete(commandId);
    return;
  }

  commandTimings.set(commandId, {
    commandId,
    feedKey,
    commandType,
    sentAt,
    executedAt,
    status,
  });
  trimOldestMapEntries(commandTimings, MAX_COMMAND_TIMING_ENTRIES);
}

export function resetRemoteSupportMetrics(): RemoteSupportRuntimeSnapshot {
  metrics.watcherStatusPolls = 0;
  metrics.viewerPolls = 0;
  metrics.liveStatusConnections = 0;
  metrics.liveViewerConnections = 0;
  metrics.framesAccepted = 0;
  metrics.framesRejected = 0;
  metrics.framesPushed = 0;
  metrics.totalFrameBytes = 0;
  metrics.lastFrameBytes = null;
  metrics.lastFrameAcceptedAt = null;
  metrics.lastViewerPollAt = null;
  metrics.commandsSent = 0;
  metrics.commandsExecuted = 0;
  metrics.clickCommandsSent = 0;
  metrics.clickCommandsExecuted = 0;
  for (const samples of Object.values(latencySamples)) samples.length = 0;
  lastCapturedAtByFeed.clear();
  frameReceivedAt.clear();
  commandTimings.clear();
  return getRemoteSupportRuntimeSnapshot();
}

function resolveSentTimestamp(
  input: {
    event: "sent" | "result";
    commandId: string;
    feedKey: string;
    commandType?: string;
    sentAt?: number;
    executedAt?: number;
    status?: string;
  },
  commandId: string,
  feedKey: string
) {
  const sentAt = finiteTimestamp(input.sentAt);
  if (!sentAt) return;
  const commandType = String(input.commandType ?? "unknown").slice(0, 80);
  const existing = commandTimings.get(commandId);
  if (!existing) {
    metrics.commandsSent += 1;
    if (commandType === "click") metrics.clickCommandsSent += 1;
  }
  commandTimings.set(commandId, {
    commandId,
    feedKey,
    commandType,
    sentAt,
    executedAt: existing?.executedAt ?? null,
    status: existing?.status ?? null,
  });
  trimOldestMapEntries(commandTimings, MAX_COMMAND_TIMING_ENTRIES);
  return;
}
