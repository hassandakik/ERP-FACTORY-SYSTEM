// Extracted from ./useFactoryStockAllocationV5DataModel.ts
import { useState } from "react";
import { useSaveAction } from "@/hooks/use-save-action";
import { apiRequest } from "@/lib/queryClient";
import { fetchAllV5AllocationData } from "@/lib/v5AllocationPaginationClient";
import type { V5Row } from "./types";
import type { useFactoryStockAllocationV5State } from "./useFactoryStockAllocationV5State";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

/* ── Edit-Draft-Quantities dialog state ─────────────────────────────────── */
interface EditDraftArticle {
  articleCode: string;
  productName: string;
  currentExpectedQty: number;
  eligibleCount: number; // DRAFT containers with 0 loadedQty for this article
}

export function useFactoryStockAllocationV5DraftEditing({
  toast,
}: Pick<ReturnType<typeof useFactoryStockAllocationV5State>, "toast">) {
  const { t } = useModuleTranslation(factorySalesCatalog);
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
        title: t("factory-sales.unableToLoadDraft"),
        description: error instanceof Error ? error.message : t("factory-sales.theCompleteStockAllocation"),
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

  const editDraftMut = useSaveAction({
    mutationFn: editDraftRequest,
    invalidate: [["/api/factory/v5/stock-allocation"]],
    success: (data: { updated?: number }) =>
      t("factory-sales.draftQuantitiesUpdatedLines", { updated: String(data?.updated ?? 0) }),
    onSaved: () => {
      setEditDraftDialog(null);
    },
    errorTitle: t("factory-sales.errorUpdatingQuantities"),
    errorFallback: t("factory-sales.unknownError"),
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
        title: t("factory-sales.validationError"),
        description: t("factory-sales.quantitiesMustBeNon"),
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

async function editDraftRequest({
  proformaId,
  updates,
}: {
  proformaId: number;
  updates: { articleCode: string; expectedQty: number }[];
}) {
  const res = await apiRequest("PATCH", `/api/factory/v5/proforma/${proformaId}/draft-expected-lines`, { updates });
  return (await res.json()) as { updated?: number };
}
