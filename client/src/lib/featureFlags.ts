/**
 * DEVELOPER FEATURE FLAGS
 * ─────────────────────────────────────────────────────────────────────────────
 * Controls system-wide features. Changes here apply to ALL users immediately.
 *
 * OFFLINE_MODE_ENABLED
 *   true  – Full offline/sync system is active (pings server every 30s,
 *            polls IndexedDB every 15s, shows OfflineBanner + PendingSyncIndicator).
 *   false – Offline system is completely disabled. No background polling,
 *            no IndexedDB access, no UI indicators. Best for performance.
 */
export const OFFLINE_MODE_ENABLED = false;

// Narrow, independently reversible rollout. The wider offline stack stays off.
export const OFFLINE_POS_CASH_ENABLED = import.meta.env.VITE_OFFLINE_POS_CASH_ENABLED === "1";
export const SHOW_BROWSER_OFFLINE_CONTROLS = OFFLINE_MODE_ENABLED || OFFLINE_POS_CASH_ENABLED;
