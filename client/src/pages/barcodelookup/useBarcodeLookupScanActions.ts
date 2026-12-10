// Extracted from ./useBarcodeLookupModel.tsx
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { searchAny } from "@shared/searchNormalization";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { BaleProduct } from "@shared/schema";
import type { ArticleLookupResult } from "./types";
import type { useBarcodeLookupApi } from "./useBarcodeLookupApi";
import type { useBarcodeLookupUiState } from "./useBarcodeLookupUiState";
import { invalidateBaleCorrectionQueries } from "./invalidateBaleCorrectionQueries";
import { API } from "@/lib/api/endpoints";

export function isGloballyHandledError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "_handledGlobally" in error &&
    (error as { _handledGlobally?: boolean })._handledGlobally === true
  );
}

export async function readError(response: Response, fallback: string): Promise<Error> {
  try {
    const body = (await response.json()) as { message?: string };
    return new Error(body.message || fallback);
  } catch {
    return new Error(fallback);
  }
}

export function useBarcodeLookupScanActions({
  modeApiRequest,
  setArticleResult,
  setReferenceResult,
  toast,
  recordChanges,
  showChangeProductDialog,
  changeProductSearch,
  setShowDeleteDialog,
  setSearchValue,
}: Pick<ReturnType<typeof useBarcodeLookupApi>, "modeApiRequest"> &
  Pick<
    ReturnType<typeof useBarcodeLookupUiState>,
    | "setArticleResult"
    | "setReferenceResult"
    | "toast"
    | "recordChanges"
    | "showChangeProductDialog"
    | "changeProductSearch"
    | "setShowDeleteDialog"
    | "setSearchValue"
  >) {
  const queryClient = useQueryClient();
  const articleLookup = useMutation({
    mutationFn: async (lookup: string | { search: string; productId: number }): Promise<ArticleLookupResult> => {
      const articleCode = typeof lookup === "string" ? lookup : lookup.search;
      const selection = typeof lookup === "string" ? "" : `?factoryProductId=${lookup.productId}`;
      const response = await modeApiRequest("GET", `/api/lookup/article/${encodeURIComponent(articleCode)}${selection}`);
      if (!response.ok) throw await readError(response, "Lookup failed");
      return (await response.json()) as ArticleLookupResult;
    },
    onSuccess: (data) => {
      setArticleResult(data);
      setReferenceResult(null);
    },
    onError: (error: unknown) => {
      if (isGloballyHandledError(error)) return;
      toast({
        title: "Not Found",
        description: error instanceof Error ? error.message : "Request failed",
        variant: "destructive",
      });
      setArticleResult(null);
    },
  });

  const markScanned = useMutation({
    mutationFn: async (refNum: string) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await modeApiRequest("POST", `/api/lookup/reference/${encodeURIComponent(refNum)}/scan`, {});
      if (!response.ok) throw await readError(response, "Failed to mark as scanned");
      return (await response.json()) as {
        scannedAt: string;
        scannedByUserId?: number | string | null;
        scannedByName?: string | null;
      };
    },
    onSuccess: (data) => {
      setReferenceResult((previous) =>
        previous?.labelPrint
          ? {
              ...previous,
              labelPrint: {
                ...previous.labelPrint,
                scannedAt: data.scannedAt,
                scannedByUserId: data.scannedByUserId == null ? null : String(data.scannedByUserId),
                scannedByName: data.scannedByName ?? null,
              },
            }
          : previous
      );
      toast({ title: "Scanned", description: "Label marked as scanned" });
    },
    onError: (error: unknown) => {
      if (isGloballyHandledError(error)) return;
      toast({
        title: "Scan failed",
        description: error instanceof Error ? error.message : "Request failed",
        variant: "destructive",
      });
    },
  });

  const { data: currentUser } = useQuery<{ role: string }>({ queryKey: [API.auth.me.path] });
  const isAdmin = hasRolePermission(currentUser?.role, "company.privileged");

  const { data: baleProductsList } = useQuery<BaleProduct[]>({
    queryKey: ["/api/factory/bale-products?profile=picker"],
    enabled: showChangeProductDialog,
  });

  const filteredBaleProducts = (baleProductsList || []).filter((product) => {
    if (!changeProductSearch.trim()) return true;
    return searchAny(changeProductSearch, product.name, product.articleCode, product.code);
  });

  const deleteBaleMutation = useMutation({
    mutationFn: async (refNum: string) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await modeApiRequest(
        "DELETE",
        `/api/lookup/reference/${encodeURIComponent(refNum)}/delete-everywhere`,
        {}
      );
      if (!response.ok) throw await readError(response, "Failed to delete bale");
      return response.json();
    },
    onSuccess: () => {
      invalidateBaleCorrectionQueries(queryClient);
      setShowDeleteDialog(false);
      setReferenceResult(null);
      setSearchValue("");
      toast({ title: "Deleted", description: "Bale has been deleted from all linked records." });
    },
    onError: (error: Error) => {
      toast({
        title: "Delete failed",
        description: error instanceof Error ? error.message : "Request failed",
        variant: "destructive",
      });
    },
  });
  return { articleLookup, markScanned, isAdmin, filteredBaleProducts, deleteBaleMutation };
}
