import type { ReactNode } from "react";
import { useMutation, type InvalidateQueryFilters, type QueryKey, type UseMutationResult } from "@tanstack/react-query";

import { useSaveErrorText } from "@/hooks/use-save-error-text";
import { useToast } from "@/hooks/use-toast";
import type { ClientErrorLike } from "@/lib/clientError";
import { queryClient } from "@/lib/queryClient";
import { isHandledGlobally } from "@/lib/saveErrorToast";

interface SaveMessage {
  title: string;
  description?: ReactNode;
}

/** Query keys, or filters for anything else, to load again after a save. */
export type RefreshTargets = readonly (QueryKey | InvalidateQueryFilters)[];

export interface SaveActionOptions<TData, TVariables> {
  /** Sends the change. Throw (or reject) to report a failure. */
  mutationFn: (variables: TVariables) => Promise<TData>;
  /** What to load again after a save: query keys, or filters for anything else. */
  invalidate?: RefreshTargets | ((data: TData, variables: TVariables) => RefreshTargets);
  /** The message after a save. Leave it out when the screen itself shows the result. */
  success?: string | SaveMessage | ((data: TData, variables: TVariables) => string | SaveMessage);
  /** Runs last after a save: close the dialog, clear the form. */
  onSaved?: (data: TData, variables: TVariables) => void;
  /** Title of the message when the save fails; the server's reason goes under it. */
  errorTitle: string;
  /** Shown when the failure carries no reason of its own. */
  errorFallback?: string;
}

/** What useSaveAction returns, for a component that is handed the save. */
export type SaveActionResult<TData, TVariables = void> = UseMutationResult<TData, ClientErrorLike, TVariables>;

const resolve = <T, TData, TVariables>(
  value: T | ((data: TData, variables: TVariables) => T),
  data: TData,
  variables: TVariables
): T => (typeof value === "function" ? (value as (data: TData, variables: TVariables) => T)(data, variables) : value);

/**
 * The one save action: send, load the changed lists again, say it worked, or say
 * why it did not. An error the app already explained (saved on this device while
 * offline, another company opened) gets no second message, because only one
 * message is shown at a time and the second would replace the right one. A 409
 * because someone else saved the document first gets the shared text for that.
 */
export function useSaveAction<TData = unknown, TVariables = void>({
  mutationFn,
  invalidate = [],
  success,
  onSaved,
  errorTitle,
  errorFallback,
}: SaveActionOptions<TData, TVariables>) {
  const { toast } = useToast();
  const saveErrorText = useSaveErrorText();
  return useMutation<TData, ClientErrorLike, TVariables>({
    mutationFn: (variables) => mutationFn(variables),
    onSuccess: (data, variables) => {
      for (const target of resolve(invalidate, data, variables)) {
        const filters = Array.isArray(target) ? { queryKey: target } : (target as InvalidateQueryFilters);
        void queryClient.invalidateQueries(filters);
      }
      if (success !== undefined) {
        const message = resolve(success, data, variables);
        toast(typeof message === "string" ? { title: message } : message);
      }
      onSaved?.(data, variables);
    },
    onError: (error) => {
      if (isHandledGlobally(error)) return;
      toast({ title: errorTitle, description: saveErrorText(error ?? {}, errorFallback), variant: "destructive" });
    },
  });
}
