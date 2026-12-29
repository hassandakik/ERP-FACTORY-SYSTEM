import type { ReactNode } from "react";
import {
  useMutation,
  type InvalidateQueryFilters,
  type NetworkMode,
  type QueryKey,
  type UseMutationResult,
} from "@tanstack/react-query";

import { useSaveErrorText } from "@/hooks/use-save-error-text";
import { useToast } from "@/hooks/use-toast";
import type { ClientErrorLike } from "@/lib/clientError";
import { queryClient } from "@/lib/queryClient";
import { isHandledGlobally } from "@/lib/saveErrorToast";

interface SaveMessage {
  title: string;
  description?: ReactNode;
  /** Red, for a save that worked but leaves something to look at. */
  variant?: "default" | "destructive";
}

/** Query keys, or filters for anything else, to load again after a save. */
export type RefreshTargets = readonly (QueryKey | InvalidateQueryFilters)[];

export interface SaveActionOptions<TData, TVariables> {
  /** Sends the change. Throw (or reject) to report a failure. */
  mutationFn: (variables: TVariables) => Promise<TData>;
  /** "always" for a save that must be tried, and may fail, while the device is offline. */
  networkMode?: NetworkMode;
  /** What to load again after a save: query keys, or filters for anything else. */
  invalidate?: RefreshTargets | ((data: TData, variables: TVariables) => RefreshTargets);
  /** Keep the save running until the lists are loaded again, so nobody acts on an old row. */
  waitForRefresh?: boolean;
  /** The message after a save. Leave it out, or return nothing, when the screen itself shows the result. */
  success?: string | SaveMessage | ((data: TData, variables: TVariables) => string | SaveMessage | undefined);
  /** Runs last after a save: close the dialog, clear the form. */
  onSaved?: (data: TData, variables: TVariables) => void;
  /** Title of the message when the save fails; the server's reason goes under it. */
  errorTitle: string;
  /** Shown when the failure carries no reason of its own. */
  errorFallback?: string;
  /** The reason to show, when the server's own words need changing first. */
  errorText?: (error: ClientErrorLike) => string | undefined;
  /** Runs after any failure, also one the app already explained: close the question, reset the scan. */
  onFailed?: (error: ClientErrorLike, variables: TVariables) => void;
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
  networkMode,
  invalidate = [],
  waitForRefresh = false,
  success,
  onSaved,
  errorTitle,
  errorFallback,
  errorText,
  onFailed,
}: SaveActionOptions<TData, TVariables>) {
  const { toast } = useToast();
  const saveErrorText = useSaveErrorText();
  return useMutation<TData, ClientErrorLike, TVariables>({
    mutationFn: (variables) => mutationFn(variables),
    networkMode,
    onSuccess: (data, variables) => {
      const refreshes = resolve(invalidate, data, variables).map((target) =>
        queryClient.invalidateQueries(Array.isArray(target) ? { queryKey: target } : (target as InvalidateQueryFilters))
      );
      const finish = () => {
        const message = resolve(success, data, variables);
        if (message !== undefined) toast(typeof message === "string" ? { title: message } : message);
        onSaved?.(data, variables);
      };
      if (!waitForRefresh) return finish();
      return Promise.all(refreshes).then(finish);
    },
    onError: (error, variables) => {
      onFailed?.(error, variables);
      if (isHandledGlobally(error)) return;
      const reason = errorText ? errorText(error) : saveErrorText(error ?? {}, errorFallback);
      toast({ title: errorTitle, description: reason, variant: "destructive" });
    },
  });
}
