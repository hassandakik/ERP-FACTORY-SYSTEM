// Error helpers shared by the FactoryWorkers model hooks.
export function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "An unexpected error occurred";
}

export { isHandledGlobally } from "@/lib/saveErrorToast";
