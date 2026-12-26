import { factoryStaffText } from "@/i18n/catalog/factory-staff";
// Error helpers shared by the FactoryWorkers model hooks.
export function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : factoryStaffText("factory-staff.anUnexpectedErrorOccurred");
}

export { isHandledGlobally } from "@/lib/saveErrorToast";
