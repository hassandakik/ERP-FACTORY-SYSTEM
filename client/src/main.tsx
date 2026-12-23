import { defined } from "@shared/defined";
import "./lib/zodJitless";
import "./lib/requestStormGuard";
import "./lib/forcedApiRefresh";
import "./lib/accountingRequestFetchGuard";
import "./lib/v5AllocationPaginationClient";
import "./lib/accountStatementPaginationClient";
import "./lib/containerPaginationClient";
import "./lib/operationalBandwidthFetch";
import "./lib/bandwidthFetch";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles/foundation/fonts.css";
import "./index.css";
import "./styles/mobile/mobile-browser-compat.css";
import "./styles/workspace-page-table.css";
import "./styles/mobile/factory-mobile-touch-targets.css";
import "./styles/mobile/mobile-touch-targets.css";
import "./styles/voucher-narration-cleanup.css";
import { installClientObservability } from "./lib/clientObservability";
import { installWebVitals } from "./lib/webVitals";
import { ObservabilityErrorBoundary } from "./components/ObservabilityErrorBoundary";
import { createStaleAssetRecoveryPanel } from "./createStaleAssetRecoveryPanel";
import { createStaleAssetRecoveryContent } from "./createStaleAssetRecoveryContent";
import { checkForNewerBuild } from "./lib/newerBuild";
import { OFFLINE_PAGE_READS_ENABLED } from "./lib/offlineReadFeature";

// Build-time capability marker used by the disconnected verification harness.
// It contains no identity or runtime state and prevents an incorrectly flagged
// bundle from being mistaken for a cold-start product failure.
document.documentElement.dataset.offlinePageReads = OFFLINE_PAGE_READS_ENABLED ? "enabled" : "disabled";

const ASSET_RECOVERY_PREFIX = "assetRecovery:";
const SCREEN_FEED_RECOVERY_PREFIX = "screenFeedAssetRecovery:";
const SCREEN_FEED_RECOVERY_COOLDOWN_MS = 5 * 60_000;
const LEGACY_RECOVERY_PREFIXES = ["swReload:", "chunkReload:", "chunkRetry:"];
const RECOVERY_STABLE_MS = 10_000;
let assetRecoveryInFlight = false;

function pathScopedKey(prefix: string) {
  return `${prefix}${window.location.pathname}`;
}

function isRecoveryMarker(key: string) {
  return key.startsWith(ASSET_RECOVERY_PREFIX) || LEGACY_RECOVERY_PREFIXES.some((prefix) => key.startsWith(prefix));
}

function removeRecoveryMarkersAfterStableLoad() {
  window.setTimeout(() => {
    try {
      const toDelete: string[] = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const key = sessionStorage.key(i);
        if (key && isRecoveryMarker(key)) {
          toDelete.push(key);
        }
      }
      toDelete.forEach((key) => sessionStorage.removeItem(key));
    } catch {
      /* sessionStorage may be blocked */
    }

    const url = new URL(window.location.href);
    const hadRecoveryParam = url.searchParams.has("_asset_recovery");
    const hadServiceWorkerParam = url.searchParams.has("_sw");
    const hadPwaUpdateParam = url.searchParams.has("_pwa_update");
    const hadForceRefreshParam = url.searchParams.has("_force_refresh");
    url.searchParams.delete("_asset_recovery");
    url.searchParams.delete("_sw");
    url.searchParams.delete("_pwa_update");
    url.searchParams.delete("_force_refresh");
    if (hadRecoveryParam || hadServiceWorkerParam || hadPwaUpdateParam || hadForceRefreshParam) {
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }, RECOVERY_STABLE_MS);
}

function showStaleAssetRecoveryMessage() {
  const staleAssetRecoveryPanel = createStaleAssetRecoveryPanel();
  if (staleAssetRecoveryPanel.done) return staleAssetRecoveryPanel.value;
  const { panel, content } = staleAssetRecoveryPanel;

  const staleAssetRecoveryContent = createStaleAssetRecoveryContent();
  const { title, description, button } = staleAssetRecoveryContent;
  const loadCurrentVersion = () => {
    try {
      sessionStorage.removeItem(pathScopedKey(ASSET_RECOVERY_PREFIX));
    } catch {
      /* sessionStorage may be blocked */
    }

    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete("_asset_recovery");
    cleanUrl.searchParams.delete("_sw");
    window.location.replace(cleanUrl.toString());
  };
  button.addEventListener("click", () => {
    button.disabled = true;
    void clearErpCachesForRecovery().then(loadCurrentVersion, loadCurrentVersion);
  });

  content.append(title, description, button);
  panel.append(content);
  document.body.append(panel);
}

async function clearErpCachesForRecovery() {
  if (!("serviceWorker" in navigator)) return;

  // Only for the button shown when the automatic reload did not help. That reload
  // clears nothing: files are named by content, and all would download again.
  const registration = await navigator.serviceWorker.getRegistration("/").catch(() => undefined);
  await registration?.update().catch(() => undefined);

  const controller = navigator.serviceWorker.controller;
  if (controller) {
    await new Promise<void>((resolve) => {
      const channel = new MessageChannel();
      const timeout = window.setTimeout(resolve, 1500);
      channel.port1.onmessage = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      controller.postMessage({ type: "CLEAR_APP_CACHES" }, [channel.port2]);
    });
    return;
  }

  if ("caches" in window) {
    const keys = await caches.keys().catch(() => []);
    await Promise.all(keys.filter((key) => key.startsWith("erp-")).map((key) => caches.delete(key)));
  }
}

async function recoverFromStaleAssets() {
  if (assetRecoveryInFlight || import.meta.env.DEV) return;

  const currentUrl = new URL(window.location.href);
  const recoveryKey = pathScopedKey(ASSET_RECOVERY_PREFIX);
  let alreadyAttempted = currentUrl.searchParams.has("_asset_recovery");

  try {
    alreadyAttempted = alreadyAttempted || !!sessionStorage.getItem(recoveryKey);
  } catch {
    /* the URL marker still prevents loops when storage is blocked */
  }

  if (alreadyAttempted) {
    showStaleAssetRecoveryMessage();
    return;
  }

  assetRecoveryInFlight = true;
  if (!(await checkForNewerBuild())) {
    // Same build: the file is still there. The page offers its own retry.
    assetRecoveryInFlight = false;
    return;
  }
  try {
    sessionStorage.setItem(recoveryKey, String(Date.now()));
  } catch {
    /* continue with the URL marker */
  }

  currentUrl.searchParams.set("_asset_recovery", String(Date.now()));
  window.location.replace(currentUrl.toString());
}

// React.lazy errors are caught by ErrorBoundary, not unhandledrejection.
// Recover once by loading the current HTML, if a newer build replaced this one.
window.addEventListener("erp:asset-load-failed", () => {
  if (import.meta.env.DEV || !navigator.onLine) return;
  void recoverFromStaleAssets();
});

// Unlike an unhandled promise rejection, a failed screen-feed import is
// caught by the capture scheduler. Recover that particular stale chunk once,
// and keep a cooldown through reload so a missing asset cannot loop forever.
window.addEventListener("erp:screen-feed-module-load-failed", () => {
  if (import.meta.env.DEV || !navigator.onLine) return;
  const key = pathScopedKey(SCREEN_FEED_RECOVERY_PREFIX);
  try {
    const previous = Number(sessionStorage.getItem(key));
    if (previous > 0 && Date.now() - previous < SCREEN_FEED_RECOVERY_COOLDOWN_MS) {
      showStaleAssetRecoveryMessage();
      return;
    }
    sessionStorage.setItem(key, String(Date.now()));
  } catch {
    // The existing recovery URL marker still bounds the first reload.
  }
  void recoverFromStaleAssets();
});

window.addEventListener("erp:screen-feed-module-loaded", () => {
  try {
    sessionStorage.removeItem(pathScopedKey(SCREEN_FEED_RECOVERY_PREFIX));
  } catch {
    /* sessionStorage may be blocked */
  }
});

window.addEventListener("unhandledrejection", (event) => {
  const reason = event.reason;
  const candidates: string[] = [];

  if (typeof reason === "string") {
    candidates.push(reason);
  } else if (reason && typeof reason === "object") {
    if (reason.message) candidates.push(String(reason.message));
    if (reason.name) candidates.push(String(reason.name));
    try {
      candidates.push(reason.toString());
    } catch {
      /* ignore */
    }
  }

  const combined = candidates.join(" ");
  const isChunkFailure =
    combined.includes("dynamically imported module") ||
    combined.includes("Loading chunk") ||
    combined.includes("Importing a module script failed") ||
    combined.includes("Unable to preload CSS") ||
    combined.includes("ChunkLoadError") ||
    reason?.name === "ChunkLoadError";

  // A cancelled request is not a stale build. Reloading the page over one
  // discards whatever the user was doing to recover from nothing.
  const isCancellation = reason?.name === "AbortError" || reason?.name === "CancelledError";

  if (isChunkFailure && !isCancellation) {
    event.preventDefault();
    void recoverFromStaleAssets();
  }
});

if ("serviceWorker" in navigator) {
  // Service workers cache Vite's /src and /node_modules/.vite requests. In
  // development that can mix modules from different HMR generations (most
  // visibly as duplicate React invalid-hook warnings), so only install the
  // production worker.
  if (!import.meta.env.DEV) {
    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .catch(() => {
          return navigator.serviceWorker.register("/sw.js");
        })
        .catch(() => undefined);
    });
  } else {
    // Remove workers installed by older preview builds. Merely stopping new
    // registration is not enough: an existing worker continues intercepting
    // requests until it is explicitly unregistered.
    void navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => Promise.all(registrations.map((registration) => registration.unregister())))
      .then(() => ("caches" in window ? caches.keys() : []))
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("erp-")).map((key) => caches.delete(key))))
      .catch(() => undefined);
  }

  navigator.serviceWorker.addEventListener("message", (event) => {
    if (event?.data?.type === "SW_UPDATED") {
      // Do not reload every controlled tab. The existing production version
      // banner will offer one user-controlled refresh when the build changes.
      window.dispatchEvent(
        new CustomEvent("erp:service-worker-updated", {
          detail: { version: String(event.data.version || "unknown") },
        })
      );
    } else if (event?.data?.type === "TRIGGER_SYNC") {
      void import("./lib/featureFlags").then(({ OFFLINE_MODE_ENABLED }) => {
        if (OFFLINE_MODE_ENABLED) {
          import("./lib/syncEngine")
            .then(({ runSync }) => runSync())
            .catch(() => {
              // A failed sync leaves the queue intact; the next trigger or reconnect retries it.
            });
        }
      });
    }
  });
}

installClientObservability();
installWebVitals();

createRoot(defined(document.getElementById("root"), "#root element")).render(
  <ObservabilityErrorBoundary>
    <App />
  </ObservabilityErrorBoundary>
);
removeRecoveryMarkersAfterStableLoad();
// Android hardware Back: close dialogs, then go back, then leave the app (no-op in browsers).
void import("./lib/nativeBackButton")
  .then(({ installNativeBackButton }) => installNativeBackButton())
  .catch(() => {
    // Not in the native shell (or the plugin is missing): the browser handles Back itself.
  });
