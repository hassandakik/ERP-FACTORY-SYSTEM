// Extracted from ./App.tsx: the build-info polling behind the update notice.
import type { RefObject } from "react";
import { applyGlobalForceRefresh, shouldApplyGlobalForceRefresh } from "@/lib/globalForceRefresh";
import { markNewerBuildSeen } from "@/lib/newerBuild";

/** An unauthenticated login page is not a target of the admin command. */
export function isLoginPath(): boolean {
  return window.location.pathname === "/login" || window.location.pathname.startsWith("/login/");
}

/**
 * The server provides the current session's role-scoped refresh token
 * (regular users OR admins/owners/developers). Each tab watches only its
 * own group and shows the five-second notice when that token changes.
 * Returns true when the refresh was started.
 */
export function applyRequestedForceRefresh(data: { forceRefreshToken?: unknown; refreshAudience?: unknown }): boolean {
  if (
    typeof data.forceRefreshToken === "string" &&
    shouldApplyGlobalForceRefresh(
      data.forceRefreshToken,
      data.refreshAudience === "privileged" ? "privileged" : "regular"
    )
  ) {
    void applyGlobalForceRefresh(data.forceRefreshToken);
    return true;
  }
  return false;
}

/**
 * Remember the first real build version this mount sees; true once a later
 * check reports a different one, which is also recorded for the tab. Dev builds
 * and empty versions never count.
 */
export function isNewBuildVersion(ver: string, initialVersionRef: RefObject<string | null>): boolean {
  if (!ver || ver === "dev") return false;

  if (initialVersionRef.current === null) {
    initialVersionRef.current = ver;
    return false;
  }

  if (ver === initialVersionRef.current) return false;
  // A page file that fails to load from here on goes straight to the new build.
  markNewerBuildSeen();
  return true;
}

/**
 * A deploy restart (WebSocket reconnect) and an administrator's force refresh
 * (a realtime "build-info:check" nudge) dispatch erp:check-build-info, so
 * connected tabs react within seconds. The interval is only the fallback for a
 * tab without realtime. Browsers may suspend background tabs; checking on
 * focus/visibility catches them on return. Returns the unsubscribe.
 */
export const BUILD_INFO_FALLBACK_POLL_MS = 60_000;

export function subscribeBuildInfoChecks(checkVersion: () => Promise<void>): () => void {
  let lastCheck = Date.now();
  const handleServiceWorkerUpdate = () => {
    lastCheck = Date.now();
    void checkVersion();
  };

  void checkVersion();
  const checkOnResume = () => {
    if (document.visibilityState !== "visible" || Date.now() - lastCheck < 5000) return;
    handleServiceWorkerUpdate();
  };
  const id = setInterval(checkOnResume, BUILD_INFO_FALLBACK_POLL_MS);
  window.addEventListener("erp:service-worker-updated", handleServiceWorkerUpdate);
  window.addEventListener("erp:check-build-info", handleServiceWorkerUpdate);
  window.addEventListener("focus", checkOnResume);
  document.addEventListener("visibilitychange", checkOnResume);
  return () => {
    clearInterval(id);
    window.removeEventListener("erp:service-worker-updated", handleServiceWorkerUpdate);
    window.removeEventListener("erp:check-build-info", handleServiceWorkerUpdate);
    window.removeEventListener("focus", checkOnResume);
    document.removeEventListener("visibilitychange", checkOnResume);
  };
}
