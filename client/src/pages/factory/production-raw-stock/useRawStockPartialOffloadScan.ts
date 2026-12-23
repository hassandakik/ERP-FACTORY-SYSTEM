// Extracted from ./useRawStockRecalculate.ts
import { useMutation, useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import type { PartialOffloadApplyResponse, RecalcRow } from "./rawstockrecalculate/types";
import { getRawStockErrorMessage, useRawStockRecalculateData } from "./getRawStockErrorMessage";
import { API } from "@/lib/api/endpoints";

export function useRawStockPartialOffloadScan({
  activeTab,
  modeApiRequest,
  toast,
}: Pick<Awaited<ReturnType<typeof useRawStockRecalculateData>>, "activeTab" | "modeApiRequest" | "toast">) {
  // ── Partial-offload legacy fix scan ──────────────────────────────────────
  const {
    data: partialOffloadScan,
    error: partialOffloadError,
    isLoading: partialOffloadLoading,
    refetch: refetchPartialOffload,
  } = useQuery<{ affected: RecalcRow[]; skippedFx: RecalcRow[]; totalScanned: number }>({
    queryKey: ["/api/factory/raw-stock/recalc/partial-offload-scan"],
    queryFn: async () => {
      const res = await modeApiRequest("GET", "/api/factory/raw-stock/recalc/partial-offload-scan");
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || "Scan failed");
      return res.json();
    },
    enabled: activeTab === "partialfix",
  });

  const partialOffloadApplyMutation = useMutation({
    mutationFn: async () => {
      const dryRun = await modeApiRequest("POST", "/api/factory/raw-stock/recalc/partial-offload-scan/apply", {});
      if (!dryRun.ok) throw new Error((await dryRun.json()).message || "Dry-run failed");
      const dryRunData = await dryRun.json();
      if (!dryRunData.confirmationToken) {
        return dryRunData; // nothing to fix
      }
      const res = await modeApiRequest("POST", "/api/factory/raw-stock/recalc/partial-offload-scan/apply", {
        confirm: true,
        confirmationToken: dryRunData.confirmationToken,
      });
      if (!res.ok) throw new Error((await res.json()).message || "Apply failed");
      return res.json() as Promise<PartialOffloadApplyResponse>;
    },
    onSuccess: (data) => {
      if (!data.applied) {
        toast({ title: "Nothing to fix", description: "All partial-offload containers already have correct costs." });
        return;
      }
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/recalc/partial-offload-scan"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/recalc/preview"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/raw-stock/recalc/full-audit"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
      toast({
        title: "Partial-offload costs corrected",
        description: `Fixed ${data.applied} container(s). ${data.skipped} skipped.`,
      });
    },
    onError: (err: unknown) => {
      toast({ title: "Fix failed", description: getRawStockErrorMessage(err), variant: "destructive" });
    },
  });
  return {
    partialOffloadApplyMutation,
    partialOffloadError,
    partialOffloadLoading,
    partialOffloadScan,
    refetchPartialOffload,
  };
}
