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
  // The viewer chunk may already be warm from an earlier preparation. Include
  // loaded scripts/styles, with bootstrap preloads taking priority.
  await Promise.all([loadOfflineSavedWorkspace(), loadAppToaster()]);
  const assets = [
    ...new Set(
      [
        ...[...document.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"],link[rel="stylesheet"]')].map(
          (link) => path(link.href)
        ),
        ...performance
          .getEntriesByType("resource")
          .slice()
          .reverse()
          .map((item) => path(item.name)),
      ].filter((item): item is string => item !== null)
    ),
  ].slice(0, 139);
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
