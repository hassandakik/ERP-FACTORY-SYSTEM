import { loadAppToaster, loadOfflineSavedWorkspace } from "./loadOfflineSavedWorkspace";

/** Store public bootstrap and saved-viewer assets separately from the bounded
 * ordinary page cache. No API responses or credentials are stored here. */
export async function prepareSavedWorkspaceAssets(): Promise<void> {
  const worker = navigator.serviceWorker?.controller;
  if (!worker) throw new Error("Reload online once so this browser can save the offline app shell.");
  const path = (url: string) => {
    const parsed = new URL(url, location.origin);
    return parsed.origin === location.origin && /^\/assets\/[^/]+-[\w-]{6,}\.(js|css)$/.test(parsed.pathname)
      ? parsed.pathname
      : null;
  };
  const entry = [...document.querySelectorAll<HTMLScriptElement>('script[type="module"][src]')]
    .map((script) => path(script.src))
    .find(Boolean);
  if (!entry) throw new Error("The current app build couldn't be identified.");
  await Promise.all([loadOfflineSavedWorkspace(), loadAppToaster()]);
  const manifest = document.querySelector<HTMLMetaElement>('meta[name="erp-offline-assets"]')?.content;
  if (!manifest) throw new Error("Offline workspace assets are missing. Reload online and try again.");
  const required = new Set<string>();
  for (const asset of manifest.split(" ")) {
    const safe = path(asset);
    if (!safe || safe !== asset) throw new Error("Invalid offline workspace asset.");
    required.add(safe);
  }
  if (!required.has(entry) || required.size > 140) throw new Error("Offline workspace build does not match this page.");
  required.delete(entry);
  const assets = [...required];
  await new Promise<void>((resolve, reject) => {
    const channel = new MessageChannel();
    const finish = (ready: boolean) => {
      clearTimeout(timeout);
      channel.port1.close();
      if (ready) resolve();
      else reject(new Error("The saved workspace couldn't be made reopenable. Reload online and try again."));
    };
    const timeout = setTimeout(() => finish(false), 30_000);
    channel.port1.onmessage = (event) => finish(event.data?.ready === true);
    worker.postMessage({ type: "PREPARE_OFFLINE_SHELL", entry, assets }, [channel.port2]);
  });
}
