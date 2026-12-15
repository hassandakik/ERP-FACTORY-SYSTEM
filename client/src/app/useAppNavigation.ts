import { forgetViewFields } from "@/lib/workspace-memory";
import { DISCARD_VISIT } from "@/lib/workspace-visit";
import { hasUnsavedEdits, REQUEST_LEAVE } from "@/lib/escape-guards";
import { useState, useCallback, useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { useEscapeBack } from "@/hooks/use-escape-back";
import { getParentRoute } from "@/lib/parent-routes";
import {
  getWorkspaceHistoryEntryKey,
  goBackToPreviousErpLocation,
  hasScopedWorkspaceHistory,
  requestWorkspaceBack,
} from "@/lib/erp-navigation-history";
import { useGlobalScrollKeys } from "./useGlobalScrollKeys";

declare global {
  interface Window {
    __escBackGuard?: () => boolean;
    __escBackConfirm?: () => void;
  }
}

// Back to another document bypasses the workspace's popstate handler.
// Only the browser can offer a confirmation before the current document exits.
function guardDocumentExit(event: BeforeUnloadEvent) {
  if (!hasUnsavedEdits()) return;
  event.preventDefault();
  event.returnValue = true;
}

function getSupplierPartnerParent(pathname: string): string | null {
  const cleanPath = pathname.split("?")[0].split("#")[0];

  // SP Reports is the Supplier Partner home; the old /sp Overview redirects there.
  if (cleanPath === "/sp/setup") return "/sp/reports";
  if (cleanPath === "/sp/migration" || cleanPath === "/sp/gc-migration") {
    return "/sp/setup";
  }

  return null;
}

/**
 * Manages app-level navigation state:
 *   - Leave-confirmation dialog (scoped to the visit requesting it)
 *   - navigateToParent / handleGoBack / handleConfirmLeave callbacks
 *   - Global arrow / PageUp / PageDown / Home / End / Escape key handling
 *     via useGlobalScrollKeys
 */
export function useAppNavigation() {
  const [, setLocation] = useLocation();
  const [showLeaveConfirm, setOpen] = useState(false);
  const pending = useRef<{ entry: string | null; url: string } | null>(null);
  const setShowLeaveConfirm = useCallback((open: boolean) => {
    pending.current = open ? { entry: getWorkspaceHistoryEntryKey(), url: window.location.href } : null;
    setOpen(open);
  }, []);

  useEffect(() => {
    const request = () => setShowLeaveConfirm(true);
    const cancel = () => setShowLeaveConfirm(false);
    window.addEventListener("beforeunload", guardDocumentExit);
    window.addEventListener(REQUEST_LEAVE, request);
    window.addEventListener("popstate", cancel);
    window.addEventListener("pushState", cancel);
    return () => {
      window.removeEventListener("beforeunload", guardDocumentExit);
      window.removeEventListener(REQUEST_LEAVE, request);
      window.removeEventListener("popstate", cancel);
      window.removeEventListener("pushState", cancel);
    };
  }, [setShowLeaveConfirm]);

  const navigateToParent = useCallback(() => {
    // Workspace navigation is history-first so Esc/Back returns to the exact page,
    // tab, query and list context that opened the current page. The helper
    // only succeeds for entries in the same company session.
    if (goBackToPreviousErpLocation()) return;

    const pathname = window.location.pathname;
    const parent = getSupplierPartnerParent(pathname) ?? getParentRoute(pathname);
    if (parent) {
      setLocation(parent);
    }
  }, [setLocation]);

  const handleGoBack = useCallback(() => {
    if (hasScopedWorkspaceHistory()) {
      requestWorkspaceBack();
      return;
    }
    if (hasUnsavedEdits()) {
      setShowLeaveConfirm(true);
      return;
    }
    navigateToParent();
  }, [navigateToParent, setShowLeaveConfirm]);

  const handleConfirmLeave = useCallback(() => {
    const request = pending.current;
    setShowLeaveConfirm(false);
    if (!request || request.entry !== getWorkspaceHistoryEntryKey() || request.url !== window.location.href) return;
    forgetViewFields((entry) => entry === request.entry);
    window.dispatchEvent(new Event(DISCARD_VISIT));
    if (window.__escBackConfirm) {
      window.__escBackConfirm();
    }
    navigateToParent();
  }, [navigateToParent, setShowLeaveConfirm]);

  // Keep one app-level Escape handler registered so every ERP page goes
  // through the same exact-history path even when it has no page-specific hook.
  useEscapeBack(handleGoBack, { priority: "app", confirm: () => setShowLeaveConfirm(true) });
  useGlobalScrollKeys(handleGoBack);

  return { showLeaveConfirm, setShowLeaveConfirm, handleGoBack, handleConfirmLeave };
}
