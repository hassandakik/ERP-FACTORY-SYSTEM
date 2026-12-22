import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { apiRequest, queryClient, resetCsrfToken } from "@/lib/queryClient";
import { authenticatedUserQueryOptions } from "@/contracts/sessionQueryContracts";
import { clearBiometricCredentials } from "@/lib/biometricCredentials";
import { clearChristmasLoginEntrancePending } from "@/lib/christmasLoginEntrance";
import { revokeOfflineReadScope, wipeColdStartAccess } from "@/lib/offline/offlineReadCache";
import {
  assertBrowserPushAccount,
  BrowserPushAccountChangedError,
  clearBrowserPushBinding,
  fetchBrowserPush,
  getBrowserPushAccount,
  reconcileBrowserPushSubscriptionOnSignIn,
  setAuthenticatedBrowserPushAccount,
} from "@/lib/browserPushAccount";
import { clientLog } from "@/lib/clientLog";

/**
 * Manages the authenticated user session:
 *   - /api/auth/me query with runtime response validation
 *   - transient auth transport failures stay in a recoverable loading/error state
 *   - only a confirmed 401 resolves the user to null and permits a login redirect
 *   - handleLogout — clears cache, clears biometric credentials, redirects
 */
export function useAuthenticatedUser({ managePushAccount = false }: { managePushAccount?: boolean } = {}) {
  // authenticatedUserQueryOptions() owns the login-route guard
  // (window.location.pathname === "/login"; enabled: !isLoginRoute).
  // Keep the direct useQuery(authenticatedUserQueryOptions()) wiring here so
  // all authenticated-user consumers share the typed query contract.
  const { data: user, isLoading, error } = useQuery(authenticatedUserQueryOptions());
  const pushAccountId = user?.id == null ? null : String(user.id);
  useEffect(() => {
    // Only App owns this lifecycle; page-level session consumers must not clear it on unmount.
    if (!managePushAccount) return;
    const account = setAuthenticatedBrowserPushAccount(pushAccountId);
    // Check account ownership on sign-in even if the notification bell stays closed.
    // A failed check must not prevent access to the app; unknown endpoints are revoked by the helper.
    if (account && "serviceWorker" in navigator) {
      void reconcileBrowserPushSubscriptionOnSignIn(account).catch(() => undefined);
    }
    return () => {
      if (getBrowserPushAccount() === account) setAuthenticatedBrowserPushAccount(null);
    };
  }, [pushAccountId, managePushAccount]);

  const handleLogout = async (): Promise<void> => {
    const pushAccount = getBrowserPushAccount();
    clearChristmasLoginEntrancePending();
    // Plan batch 5: signing out wipes this account's cold-start key on this laptop.
    if (user?.id !== undefined && user?.id !== null) await wipeColdStartAccess(String(user.id));
    revokeOfflineReadScope();
    try {
      localStorage.setItem("erp_offline_logout_broadcast", String(Date.now()));
    } catch {
      // Browsers can disable localStorage; the current tab is already revoked.
    }
    try {
      // Stop active query traffic before destroying the server session. This
      // reduces the chance of an in-flight request racing the logout response.
      await queryClient.cancelQueries();
      // Revoke push on this device before destroying the authenticated session.
      // Push revocation failures must not prevent a user from signing out.
      try {
        if (!pushAccount) throw new BrowserPushAccountChangedError();
        const registration = await navigator.serviceWorker?.getRegistration("/");
        assertBrowserPushAccount(pushAccount);
        const subscription = await registration?.pushManager.getSubscription();
        assertBrowserPushAccount(pushAccount);
        if (subscription) {
          try {
            await fetchBrowserPush(pushAccount, "/api/notifications/push/unsubscribe", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ endpoint: subscription.endpoint }),
            });
          } catch (pushError) {
            if (pushError instanceof BrowserPushAccountChangedError) throw pushError;
          }
          // Also revoke when the server is unreachable, unless another account now owns the browser.
          assertBrowserPushAccount(pushAccount);
          await subscription.unsubscribe();
          assertBrowserPushAccount(pushAccount);
          clearBrowserPushBinding(pushAccount);
        }
      } catch {
        // The browser or server may be offline; the logout still proceeds.
      }
      await apiRequest("POST", "/api/auth/logout", {});
      queryClient.clear();
      resetCsrfToken();
      try {
        await clearBiometricCredentials();
      } catch {
        // Biometric support is optional and must not block logout.
      }
      window.location.replace("/login");
    } catch (logoutError: unknown) {
      clientLog.error("Logout failed:", logoutError);
    }
  };

  return { user, isLoading, error, handleLogout };
}
