import type { ClientErrorLike } from "@/lib/clientError";

type ShowToast = (message: { title: string; description?: string; variant: "destructive" }) => unknown;

/** True when the app already told the user about this error (offline queue, company switch, refused by the browser). */
export function isHandledGlobally(error: unknown): boolean {
  return Boolean((error as ClientErrorLike | null | undefined)?._handledGlobally);
}

/** Fits a plain `useMutation` (whose errors are `Error`) and a `useSaveAction` alike. */
interface SaveErrorHandler {
  (error: ClientErrorLike): void;
  (error: Error): void;
}

/**
 * The `onError` of a save: a red message with the server's reason, unless the app
 * already showed its own. Only one message fits on screen, so a second one would
 * replace "saved, waiting to send" with a failure.
 *
 *   useMutation({ mutationFn, onError: saveErrorToast(toast, { title: "Could not save the worker" }) })
 */
export function saveErrorToast(toast: ShowToast, { title }: { title: string }): SaveErrorHandler {
  return (error) => {
    if (isHandledGlobally(error)) return;
    toast({ title, description: error.message, variant: "destructive" });
  };
}
