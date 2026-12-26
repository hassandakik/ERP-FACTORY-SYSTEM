import { useMutation, type UseMutationOptions, type MutationFunction } from "@tanstack/react-query";
import { useExistingRecordChangeAccess } from "./useExistingRecordChangeAccess";
import { panelsText } from "@/i18n/catalog/panels";

/** For business changes only. Verified creates must use their endpoint-specific canCreate check. */
export function useRecordChangeMutation<TData = unknown, TError = Error, TVariables = void, TContext = unknown>(
  options: UseMutationOptions<TData, TError, TVariables, TContext> & { mutationFn: MutationFunction<TData, TVariables> }
) {
  const access = useExistingRecordChangeAccess();
  return useMutation<TData, TError, TVariables, TContext>({
    ...options,
    mutationFn: async (...args) => {
      if (!access.allowed) throw new Error(access.reason ?? panelsText("panels.recordChangeDenied"));
      return options.mutationFn(...args);
    },
  });
}
