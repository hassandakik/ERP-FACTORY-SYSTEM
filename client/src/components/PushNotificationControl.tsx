import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { BellRing, BellOff, Loader2 } from "lucide-react";
import { NotificationPushPreferencesControl } from "./NotificationPushPreferencesControl";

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
  const [config, setConfig] = useState<PushConfig | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deviceCount, setDeviceCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const response = await fetch("/api/notifications/push/config", {
          credentials: "include",
          cache: "no-store",
        });
        if (!response.ok) return;
        const data = (await response.json()) as PushConfig;
        if (!cancelled) setConfig(data);
        if (data.enabled) {
          const devices = await fetch("/api/notifications/push/devices", { credentials: "include" });
          if (devices.ok && !cancelled) {
            const rows = (await devices.json()) as unknown[];
            setDeviceCount(rows.length);
          }
        }
        if (canUseWebPush()) {
          const registration = await navigator.serviceWorker.getRegistration("/");
          const subscription = await registration?.pushManager.getSubscription();
          if (!cancelled) setSubscribed(!!subscription);
        }
      } catch {
        if (!cancelled) setError("Could not check push settings");
      }
    };
    void check();
    return () => {
      cancelled = true;
    };
  }, []);

  const enable = async () => {
    if (!config?.publicKey || !canUseWebPush()) return;
    setBusy(true);
    setError(null);
    try {
      // Browser permission prompts must originate directly from a user click.
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setError("Notifications are blocked. Change your browser permission settings to enable them.");
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeVapidKey(config.publicKey),
        });
      }
      const raw = subscription.toJSON();
      if (!raw.endpoint || !raw.keys?.p256dh || !raw.keys?.auth) {
        throw new Error("The browser did not return a valid subscription");
      }
      const response = await fetch("/api/notifications/push/subscribe", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: raw.endpoint, keys: raw.keys }),
      });
      if (!response.ok) throw new Error("Could not register this device");
      setSubscribed(true);
      setDeviceCount((count) => (count === null ? 1 : Math.max(count, 1)));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not enable notifications");
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    if (!canUseWebPush()) return;
    setBusy(true);
    setError(null);
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        const response = await fetch("/api/notifications/push/unsubscribe", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        if (!response.ok) throw new Error("Could not remove this device from the server");
        await subscription.unsubscribe();
      }
      setSubscribed(false);
      setDeviceCount((count) => (count === null ? null : Math.max(0, count - 1)));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not disable notifications");
    } finally {
      setBusy(false);
    }
  };

  const disableAll = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/notifications/push/disable-all", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) throw new Error("Could not disable all devices");
      const registration = canUseWebPush() ? await navigator.serviceWorker.getRegistration("/") : undefined;
      await (await registration?.pushManager.getSubscription())?.unsubscribe();
      setSubscribed(false);
      setDeviceCount(0);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not disable all devices");
    } finally {
      setBusy(false);
    }
  };

  if (!config?.enabled) return null;
  const supported = canUseWebPush();
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return (
    <div className="border-b px-4 py-2 space-y-1" data-testid="push-device-controls">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">Phone and desktop push</span>
        <Button
          size="sm"
          variant="outline"
          className="h-7 gap-1 text-xs"
          disabled={busy || !supported}
          onClick={() => void (subscribed ? disable() : enable())}
        >
          {busy ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : subscribed ? (
            <BellOff className="h-3 w-3" />
          ) : (
            <BellRing className="h-3 w-3" />
          )}
          {subscribed ? "Disable" : "Enable"}
        </Button>
      </div>
      {deviceCount !== null && deviceCount > 0 && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">{deviceCount} registered device(s)</span>
          <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={busy} onClick={() => void disableAll()}>
            Disable all devices
          </Button>
        </div>
      )}
      <NotificationPushPreferencesControl />
      {!supported && (
        <p className="text-xs text-muted-foreground">Web Push is not available in this browser or context.</p>
      )}
      {supported && /iPhone|iPad|iPod/.test(navigator.userAgent) && !standalone && (
        <p className="text-xs text-muted-foreground">
          On iPhone or iPad, add Dakzo Systems to your Home Screen before enabling push.
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
