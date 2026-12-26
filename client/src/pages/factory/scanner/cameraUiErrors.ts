import { factorySetupText } from "@/i18n/catalog/factory-setup";
/**
 * Presentation-only camera error messages. No decoder, scan transport,
 * permissions or offline queue behavior belongs in this helper.
 */
export function factoryCameraErrorMessage(error: unknown, fallback = "Camera unavailable. Try manual entry."): string {
  const name = error && typeof error === "object" && "name" in error ? String(error.name) : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return factorySetupText("factory-setup.cameraPermissionDeniedAllow");
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return factorySetupText("factory-setup.noCompatibleRearCamera");
  }
  if (name === "NotReadableError" || name === "AbortError") {
    return factorySetupText("factory-setup.cameraIsAlreadyIn");
  }
  return error instanceof Error ? error.message : fallback;
}
