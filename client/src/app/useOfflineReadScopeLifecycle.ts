import { useEffect } from "react";
import type { CompanyType } from "@/contracts/sessionContracts";
import { SHOW_ENCRYPTED_OFFLINE_READS } from "@/lib/offlineReadFeature";
import { SHOW_BROWSER_OFFLINE_CONTROLS } from "@/lib/featureFlags";

/** Follow the authenticated company, and only run preparation while a verified
 * account has explicitly prepared/unlocked its encrypted vault. */
export function useOfflineReadScopeLifecycle(
  selectedCompanyId: number | null,
  authenticatedUserId: string,
  companyType?: CompanyType,
  role?: string | null
): void {
  useEffect(() => {
    if (!SHOW_ENCRYPTED_OFFLINE_READS && !SHOW_BROWSER_OFFLINE_CONTROLS) return;
    let stopped = false;
    let stopPreparation: (() => void) | undefined;
    void import("@/lib/offline/offlineReadCache")
      .then(async ({ revokeOfflineReadScope, verifyOfflineReadScope }) => {
        if (stopped) return;
        revokeOfflineReadScope();
        if (selectedCompanyId && navigator.onLine) {
          if (SHOW_BROWSER_OFFLINE_CONTROLS) void import("@/lib/offline/browserCapture").catch(() => undefined);
          const actor = await verifyOfflineReadScope(selectedCompanyId);
          if (actor && companyType) {
            void import("@/lib/offline/syntheticPreviewAutoPreparation")
              .then(({ startSyntheticPreviewAutoPreparation }) =>
                startSyntheticPreviewAutoPreparation(actor, companyType)
              )
              .catch(() => undefined);
          }
        }
        if (!SHOW_ENCRYPTED_OFFLINE_READS) return;
        if (stopped || !selectedCompanyId || !authenticatedUserId || !companyType) return;
        const { startOfflineBackgroundPreparation } = await import("@/lib/offline/offlineBackgroundPreparation");
        if (!stopped)
          stopPreparation = startOfflineBackgroundPreparation(
            { companyId: selectedCompanyId, userId: authenticatedUserId },
            companyType,
            role
          );
      })
      .catch(() => undefined);

    const restoreVerification = () => {
      if (stopped || !selectedCompanyId) return;
      void import("@/lib/offline/offlineReadCache")
        .then(async ({ verifyOfflineReadScope, isVerifiedOfflineReadVaultUnlocked, isColdStartReadOnly }) => {
          if (stopped) return;
          // The scheduler performs a new live verification for an already
          // unlocked online session without losing its in-memory vault key.
          const actor = { companyId: selectedCompanyId, userId: authenticatedUserId };
          if (!isColdStartReadOnly() && isVerifiedOfflineReadVaultUnlocked(actor)) return;
          await verifyOfflineReadScope(selectedCompanyId);
        })
        .catch(() => undefined);
    };
    const permissionDenied = () => {
      if (stopped || !selectedCompanyId || !authenticatedUserId) return;
      void import("@/lib/offline/offlineReadCache")
        .then(async ({ getVerifiedOfflineReadScope, revokeOfflineReadScope, wipeColdStartAccess }) => {
          if (stopped) return;
          const scope = getVerifiedOfflineReadScope();
          if (scope?.companyId !== selectedCompanyId || scope.userId !== authenticatedUserId) return;
          revokeOfflineReadScope();
          await wipeColdStartAccess(authenticatedUserId, selectedCompanyId);
          if (!stopped && navigator.onLine) await restoreVerification();
        })
        .catch(() => undefined);
    };
    const onOtherTabIdentityChanged = (event: StorageEvent) => {
      if (event.key === "erp:permissions-revalidate") {
        permissionDenied();
        return;
      }
      if (event.key === "erp_offline_logout_broadcast" || event.key === "selectedCompanyId" || event.key === null) {
        void import("@/lib/offline/offlineReadCache")
          .then(({ revokeOfflineReadScope }) => {
            if (!stopped) revokeOfflineReadScope();
          })
          .catch(() => undefined);
      }
    };
    window.addEventListener("online", restoreVerification);
    window.addEventListener("storage", onOtherTabIdentityChanged);
    window.addEventListener("erp:permissions-revalidate", permissionDenied);
    return () => {
      stopped = true;
      stopPreparation?.();
      window.removeEventListener("online", restoreVerification);
      window.removeEventListener("storage", onOtherTabIdentityChanged);
      window.removeEventListener("erp:permissions-revalidate", permissionDenied);
      void import("@/lib/offline/offlineReadCache")
        .then(({ revokeOfflineReadScope, getVerifiedOfflineReadScope }) => {
          const scope = getVerifiedOfflineReadScope();
          if (scope?.companyId === selectedCompanyId && scope.userId === authenticatedUserId) revokeOfflineReadScope();
        })
        .catch(() => undefined);
    };
  }, [selectedCompanyId, authenticatedUserId, companyType, role]);
}
