// Extracted from ./ConnectivityContext.tsx
import { type ReactNode } from "react";

export type ConnectivityStatus = "online" | "offline" | "syncing" | "error";

export interface ConnectivityContextValue {
  status: ConnectivityStatus;
  isOnline: boolean;
  isSyncing: boolean;
  lastSyncedAt: number | null;
  pendingCount: number;
  failedCount: number;
  conflictCount: number;
  triggerSync: () => void;
  refreshCounts: () => Promise<void>;
}

const PING_TIMEOUT_MS = 5_000;

let pendingPing: Promise<boolean> | undefined;

export function pingServer(): Promise<boolean> {
  pendingPing ??= checkHealth().finally(() => {
    pendingPing = undefined;
  });
  return pendingPing;
}

async function checkHealth(): Promise<boolean> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), PING_TIMEOUT_MS);
  try {
    const res = await fetch("/api/health", {
      credentials: "include",
      signal: controller.signal,
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export interface Props {
  children: ReactNode;
}
