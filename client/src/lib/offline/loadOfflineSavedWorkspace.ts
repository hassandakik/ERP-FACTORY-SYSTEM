export function loadOfflineSavedWorkspace() {
  return import("@/components/OfflineSavedWorkspace").then((module) => ({ default: module.OfflineSavedWorkspace }));
}
