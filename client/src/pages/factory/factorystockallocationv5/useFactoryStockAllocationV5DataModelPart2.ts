// Extracted from ./useFactoryStockAllocationV5DataModel.ts
import type { ClientErrorLike } from "@/lib/clientError";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { fetchAllV5AllocationData } from "@/lib/v5AllocationPaginationClient";
import type { V5Row } from "./types";
import type { useFactoryStockAllocationV5DataModelPart1 } from "./useFactoryStockAllocationV5DataModelPart1";

/* ── Edit-Draft-Quantities dialog state ─────────────────────────────────── */
interface EditDraftArticle {
  articleCode: string;
  productName: string;
  currentExpectedQty: number;
  eligibleCount: number; // DRAFT containers with 0 loadedQty for this article
}

export function useFactoryStockAllocationV5DataModelPart2({
  toast,
}: Pick<ReturnType<typeof useFactoryStockAllocationV5DataModelPart1>, "toast">) {
  const [editDraftDialog, setEditDraftDialog] = useState<{
    proformaId: number;
    proformaName: string;
    articles: EditDraftArticle[];
  } | null>(null);
  const [editDraftQtys, setEditDraftQtys] = useState<Record<string, number>>({});

  async function openEditDraft(proformaId: number, proformaName: string, _currentRows: V5Row[]) {
    // Always load the complete catalog, not only the stock-allocation rows
    // currently displayed by progressive pagination.
    let currentRows: V5Row[];
    try {
      const complete = await fetchAllV5AllocationData(new URLSearchParams());
      currentRows = complete.rows as V5Row[];
    } catch (error) {
      toast({
        title: "Unable to load draft products",
        description: error instanceof Error ? error.message : "The complete stock allocation list could not be loaded.",
        variant: "destructive",
      });
      return;
    }
    const articles: EditDraftArticle[] = [];
    for (const row of currentRows) {
      const pd = row.proformaDetails.find((p) => p.proformaId === proformaId);
      if (!pd) continue;
      const eligible = pd.containers.filter((c) => c.status === "DRAFT" && c.loadedQty === 0);
      if (eligible.length === 0) continue;
      articles.push({
        articleCode: row.articleCode,
        productName: row.productName,
        currentExpectedQty: eligible[0].expectedQty,
        eligibleCount: eligible.length,
      });
    }
    setEditDraftDialog({ proformaId, proformaName, articles });
    const initQtys: Record<string, number> = {};
    articles.forEach((a) => {
      initQtys[a.articleCode] = a.currentExpectedQty;
    });
    setEditDraftQtys(initQtys);
  }

  const editDraftMut = useMutation({
    mutationFn: async ({
      proformaId,
      updates,
    }: {
      proformaId: number;
      updates: { articleCode: string; expectedQty: number }[];
    }) => {
      const res = await apiRequest("PATCH", `/api/factory/v5/proforma/${proformaId}/draft-expected-lines`, { updates });
      return (await res.json()) as { updated?: number };
    },
    onSuccess: (data: { updated?: number }) => {
      toast({ title: `Draft quantities updated (${data?.updated ?? 0} lines changed).` });
      setEditDraftDialog(null);
      queryClient.invalidateQueries({ queryKey: ["/api/factory/v5/stock-allocation"] });
    },
    onError: (err: ClientErrorLike) => {
      toast({
        title: "Error updating quantities",
        description: err.message ?? "Unknown error",
        variant: "destructive",
      });
    },
  });

  function submitEditDraft() {
    if (!editDraftDialog) return;
    const updates = editDraftDialog.articles.map((a) => ({
      articleCode: a.articleCode,
      expectedQty: editDraftQtys[a.articleCode] ?? a.currentExpectedQty,
    }));
    const invalid = updates.find((u) => !Number.isInteger(u.expectedQty) || u.expectedQty < 0);
    if (invalid) {
      toast({
        title: "Validation error",
        description: "Quantities must be non-negative integers.",
        variant: "destructive",
      });
      return;
    }
    editDraftMut.mutate({ proformaId: editDraftDialog.proformaId, updates });
  }
  return {
    editDraftDialog,
    setEditDraftDialog,
    editDraftQtys,
    setEditDraftQtys,
    openEditDraft,
    editDraftMut,
    submitEditDraft,
  };
}
