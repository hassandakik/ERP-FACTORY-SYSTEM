// Keep launch-time callers (native shell and error boundary) independent of
// the signed-in application's routing and query dependencies.
const SYSTEM_BACK = "workspace:system-back";

export function requestSystemBack() {
  return !window.dispatchEvent(new Event(SYSTEM_BACK, { cancelable: true }));
}

export function listenForSystemBack(back: () => boolean) {
  const listener = (event: Event) => {
    if (back()) event.preventDefault();
  };
  window.addEventListener(SYSTEM_BACK, listener);
  return () => window.removeEventListener(SYSTEM_BACK, listener);
}
