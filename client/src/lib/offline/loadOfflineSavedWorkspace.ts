export function loadOfflineSavedWorkspace() {
  return import("@/components/OfflineSavedWorkspace").then((module) => ({ default: module.OfflineSavedWorkspace }));
}

export function loadAppToaster() {
  return import("@/components/ui/toaster").then((module) => ({ default: module.Toaster }));
}
