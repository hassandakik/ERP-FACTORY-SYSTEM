import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { BellRing, BellOff, Loader2 } from "lucide-react";
import { NotificationPushPreferencesControl } from "./NotificationPushPreferencesControl";
import { useQuery } from "@tanstack/react-query";
import { authenticatedUserQueryOptions } from "@/contracts/sessionQueryContracts";
import {
  assertBrowserPushAccount,
  BrowserPushAccountChangedError,
  clearBrowserPushBinding,
  fetchBrowserPush,
  isBrowserPushAccountCurrent,
  reconcileBrowserPushAccount,
  rememberBrowserPushSubscription,
  useBrowserPushAccount,
  type BrowserPushAccount,
} from "@/lib/browserPushAccount";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";

interface PushConfig {
  enabled: boolean;
  publicKey: string | null;
}

function decodeVapidKey(encoded: string): ArrayBuffer {
  const normalized = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0)).buffer;
}

function canUseWebPush(): boolean {
  return (
    typeof window !== "undefined" &&
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    window.isSecureContext
  );
}

export function PushNotificationControl() {
  const { t, tNode } = useModuleTranslation(panelsCatalog);
  const { data: user } = useQuery(authenticatedUserQueryOptions());
  const userId = user?.id == null ? null : String(user.id);
  const account = useBrowserPushAccount();
  const [config, setConfig] = useState<PushConfig | null>(null);
  const [configAccount, setConfigAccount] = useState<BrowserPushAccount | null>(null);
  const [checkedAccount, setCheckedAccount] = useState<BrowserPushAccount | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deviceCount, setDeviceCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setBusy(false);
    const check = async () => {
      if (!account || account.userId !== userId) return;
      const active = () => !cancelled && isBrowserPushAccountCurrent(account);
      try {
        const response = await fetchBrowserPush(account, "/api/notifications/push/config", {
          cache: "no-store",
        });
        if (!active()) return;

        if (!response.ok) return;
        const data = (await response.json()) as PushConfig;
        if (!active()) return;

        setConfig(data);
        setConfigAccount(account);
        setSubscribed(false);
        setDeviceCount(null);
        setError(null);
        if (data.enabled) {
          const status = await reconcileBrowserPushAccount(account);
          if (active()) {
            setDeviceCount(status.deviceCount);
            setSubscribed(status.subscribed);
          }
        }
      } catch {
        if (active()) setError("Could not check push settings");
      } finally {
        if (active()) setCheckedAccount(account);
      }
    };
    void check();
    return () => {
      cancelled = true;
    };
  }, [userId, account]);

  const enable = async () => {
    if (!account || account.userId !== userId || !config?.publicKey || !canUseWebPush()) return;
    setBusy(true);
    setError(null);
    let createdSubscription: PushSubscription | null = null;
    try {
      assertBrowserPushAccount(account);
      // Browser permission prompts must originate directly from a user click.
      const permission = await Notification.requestPermission();
      assertBrowserPushAccount(account);
      if (permission !== "granted") {
        setError("Notifications are blocked. Change your browser permission settings to enable them.");
        return;
      }
      const previousStatus = await reconcileBrowserPushAccount(account);
      assertBrowserPushAccount(account);
      const registration = await navigator.serviceWorker.ready;
      assertBrowserPushAccount(account);
      let subscription = await registration.pushManager.getSubscription();
      assertBrowserPushAccount(account);
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeVapidKey(config.publicKey),
        });
        createdSubscription = subscription;
        assertBrowserPushAccount(account);
      }
      const raw = subscriptionDetails(subscription);
      const response = await fetchBrowserPush(account, "/api/notifications/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: raw.endpoint, keys: raw.keys }),
      });
      if (!response.ok) throw new Error("Could not register this device");
      await rememberBrowserPushSubscription(account, subscription);
      assertBrowserPushAccount(account);
      setSubscribed(true);
      setDeviceCount(previousStatus.deviceCount + (previousStatus.subscribed ? 0 : 1));
    } catch (cause) {
      await handleSubscriptionFailure(account, createdSubscription, cause);
    } finally {
      if (isBrowserPushAccountCurrent(account)) setBusy(false);
    }
  };

  const disable = async () => {
    if (!account || account.userId !== userId || !canUseWebPush()) return;
    setBusy(true);
    setError(null);
    try {
      assertBrowserPushAccount(account);
      const registration = await navigator.serviceWorker.getRegistration("/");
      assertBrowserPushAccount(account);
      const subscription = await registration?.pushManager.getSubscription();
      assertBrowserPushAccount(account);
      if (subscription) {
        const response = await fetchBrowserPush(account, "/api/notifications/push/unsubscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        if (!response.ok) throw new Error("Could not remove this device from the server");
        await subscription.unsubscribe();
        assertBrowserPushAccount(account);
        clearBrowserPushBinding(account);
      }
      setSubscribed(false);
      setDeviceCount((count) => (count === null ? null : Math.max(0, count - 1)));
    } catch (cause) {
      if (isBrowserPushAccountCurrent(account))
        setError(cause instanceof Error ? cause.message : "Could not disable notifications");
    } finally {
      if (isBrowserPushAccountCurrent(account)) setBusy(false);
    }
  };

  const disableAll = async () => {
    if (!account || account.userId !== userId) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetchBrowserPush(account, "/api/notifications/push/disable-all", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) throw new Error("Could not disable all devices");
      const registration = canUseWebPush() ? await navigator.serviceWorker.getRegistration("/") : undefined;
      assertBrowserPushAccount(account);
      const subscription = await registration?.pushManager.getSubscription();
      assertBrowserPushAccount(account);
      await subscription?.unsubscribe();
      assertBrowserPushAccount(account);
      clearBrowserPushBinding(account);
      setSubscribed(false);
      setDeviceCount(0);
    } catch (cause) {
      if (isBrowserPushAccountCurrent(account))
        setError(cause instanceof Error ? cause.message : "Could not disable all devices");
    } finally {
      if (isBrowserPushAccountCurrent(account)) setBusy(false);
    }
  };

  if (!account || account.userId !== userId || configAccount !== account || !config?.enabled) return null;
  const supported = canUseWebPush();
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  async function handleSubscriptionFailure(
    account: BrowserPushAccount,
    createdSubscription: PushSubscription | null,
    cause: unknown
  ) {
    // Do not leave an unregistered browser endpoint looking enabled after a failed save.
    if (
      createdSubscription &&
      isBrowserPushAccountCurrent(account) &&
      !(cause instanceof BrowserPushAccountChangedError)
    ) {
      await createdSubscription.unsubscribe().catch(() => undefined);
      if (isBrowserPushAccountCurrent(account)) clearBrowserPushBinding(account);
    }
    if (isBrowserPushAccountCurrent(account)) {
      setError(cause instanceof Error ? cause.message : "Could not enable notifications");
    }
  }
  return (
    <div className="border-b px-4 py-2 space-y-1" data-testid="push-device-controls">
      <PushDeviceToggle
        busy={busy}
        supported={supported}
        accountChecked={checkedAccount === account}
        subscribed={subscribed}
        onToggle={() => void (subscribed ? disable() : enable())}
      />
      {deviceCount !== null && deviceCount > 0 && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">{tNode("panels.registeredDeviceS", { deviceCount })}</span>
          <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={busy} onClick={() => void disableAll()}>
            {t("panels.disableAllDevices")}
          </Button>
        </div>
      )}
      <NotificationPushPreferencesControl />
      {!supported && <p className="text-xs text-muted-foreground">{t("panels.webPushNotAvailable")}</p>}
      {supported && /iPhone|iPad|iPod/.test(navigator.userAgent) && !standalone && (
        <p className="text-xs text-muted-foreground">{t("panels.iphoneIpadAddDakzo")}</p>
      )}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
          <ErrorHelpButton />
        </p>
      )}
    </div>
  );
}

function PushDeviceToggle({
  busy,
  supported,
  accountChecked,
  subscribed,
  onToggle,
}: {
  busy: boolean;
  supported: boolean;
  accountChecked: boolean;
  subscribed: boolean;
  onToggle: () => void;
}) {
  const { t } = useModuleTranslation(panelsCatalog);
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs text-muted-foreground">{t("panels.phoneDesktopPush")}</span>
      <Button
        size="sm"
        variant="outline"
        className="h-7 gap-1 text-xs"
        disabled={busy || !supported || !accountChecked}
        onClick={onToggle}
      >
        {busy ? (
          <Loader2 className="h-3 w-3 animate-spin" />
        ) : subscribed ? (
          <BellOff className="h-3 w-3" />
        ) : (
          <BellRing className="h-3 w-3" />
        )}
        {subscribed ? t("panels.disable") : t("panels.enable")}
      </Button>
    </div>
  );
}

function subscriptionDetails(subscription: PushSubscription) {
  const raw = subscription.toJSON();
  if (!raw.endpoint || !raw.keys?.p256dh || !raw.keys?.auth) {
    throw new Error("The browser did not return a valid subscription");
  }
  return raw;
}
