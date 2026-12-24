// Extracted from ./usePropertyRentalPageState.tsx
import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { usePropertyRentalPageUiState } from "./usePropertyRentalPageUiState";

export function usePostDueRent(apiBase: string, toast: ReturnType<typeof usePropertyRentalPageUiState>["toast"]) {
  const postDue = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", apiBase + "/accruals/post-due");
      return (await res.json()) as {
        accrued: number;
        scheduledPaymentsPosted: number;
        scheduledPaymentsFailed: number;
        skipped: unknown[];
      };
    },
    onSuccess: (result) => {
      const hasFailures = result.scheduledPaymentsFailed > 0;
      toast({
        title: hasFailures ? "Some scheduled rent payments failed" : "Due rent posting completed",
        description: `Rows accrued: ${result.accrued}; scheduled payments posted: ${result.scheduledPaymentsPosted}; failed: ${result.scheduledPaymentsFailed}; skipped (closed period): ${result.skipped.length}`,
        variant: hasFailures ? "destructive" : "default",
      });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/units"] });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/payments/scheduled"] });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/payments"] });
    },
    onError: (e: ClientErrorLike) => {
      toast({ title: "Could not post due accruals", description: e.message, variant: "destructive" });
    },
  });
  return postDue;
}

export function useRunMonthlyRent(apiBase: string, toast: ReturnType<typeof usePropertyRentalPageUiState>["toast"]) {
  return useMutation({
    mutationFn: () => apiRequest("POST", apiBase + "/run-monthly"),
    onSuccess: () => {
      toast({ title: "Monthly ledger updated" });
      void queryClient.invalidateQueries({ queryKey: [apiBase + "/units"] });
    },
    onError: (e) => toast({ title: "Update failed", description: e.message, variant: "destructive" }),
  });
}
