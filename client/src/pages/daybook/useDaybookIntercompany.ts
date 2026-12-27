// Extracted from ./Daybook.tsx to keep that module under the source-size cap.
import { gcChargeIdFromView } from "@shared/goldenCoastDaybookIds";
import { defined } from "@shared/defined";
import type { Dispatch, SetStateAction } from "react";
import { useMemo } from "react";
import { useMutation, useQueries, type UseQueryResult } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { invalidateCompanyApiFamily } from "@/lib/frontendDataArchitecture";
import { isVoucherMutationBlocked } from "@/lib/migratedVoucherGuard";
import type { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { useToast } from "@/hooks/use-toast";
import type { DaybookRow, Voucher } from "./types";
import { voucherEditPath } from "./voucherEditRoute";
import { API } from "@/lib/api/endpoints";
import { daybookText, daybookText as t, daybookCatalog } from "@/i18n/catalog/daybook";
import { useModuleTranslation } from "@/i18n/moduleCatalog";

const LINKED_IDS_PER_REQUEST = 100;
type LinkedVouchersResponse = { linked: Record<number, { tradeId: number; version: number }> };
const linkedVoucherIdsOf = (results: UseQueryResult<LinkedVouchersResponse>[]) =>
  results.flatMap((result) => Object.keys(result.data?.linked ?? {}).map(Number));

/** Ids of the loaded Daybook vouchers that belong to an intercompany container trade. */
export function useDaybookLinkedVoucherIds(companyId: number | undefined, loadedRows: DaybookRow[]) {
  const { t: mt } = useModuleTranslation(daybookCatalog);
  // The endpoint takes 100 ids. Rows only join at the end while scrolling, so earlier batches stay cached.
  const batches = useMemo(() => {
    const ids = loadedRows
      .filter((r) => r._type === "voucher" && r.data.id > 0 && gcChargeIdFromView(r.data.id) === null)
      .map((r) => r.data.id);
    return Array.from({ length: Math.ceil(ids.length / LINKED_IDS_PER_REQUEST) }, (_, index) =>
      ids.slice(index * LINKED_IDS_PER_REQUEST, (index + 1) * LINKED_IDS_PER_REQUEST).join(",")
    );
  }, [loadedRows]);
  const linked = useQueries({
    queries: batches.map((ids) => ({
      queryKey: ["/api/intercompany-container-trading/daybook-linked-vouchers", companyId, ids],
      enabled: !!companyId,
      queryFn: async (): Promise<LinkedVouchersResponse> => {
        const response = await fetch(`/api/intercompany-container-trading/daybook-linked-vouchers?ids=${ids}`, {
          credentials: "include",
        });
        if (!response.ok) {
          const issue = await response.json().catch(() => ({}));
          throw new Error(issue.message || mt("daybook.cannotVerifyIntercompanyVouche"));
        }
        return response.json();
      },
      staleTime: 0,
    })),
    combine: linkedVoucherIdsOf,
  });
  return useMemo(() => new Set(linked), [linked]);
}

/** Retail stock lists a deleted transfer changes. */
const RETAIL_TRANSFER_KEYS = [
  "retail-pos-items",
  "retail-products",
  "retail-catalog-facets",
  "retail-voucher-transfer-items",
  "retail-transfer-options",
  "retail-variant-movements",
  "retail-transfer-edit-items",
  "/api/net-position",
];

/** Lists any Daybook delete can change. */
const DELETE_KEYS = [
  "/api/intercompany-container-trading/daybook-linked-vouchers",
  "/api/intercompany-container-trading/lifecycle",
  "/api/purchase-orders",
  API.containers.list.path,
  API.suppliers.list.path,
];

function deleteToast(result: { linked: boolean; retailTransfer?: boolean; removedFromDaybook?: boolean }) {
  if (result.removedFromDaybook) {
    return {
      title: daybookText("daybook.removedFromDaybook"),
      description: daybookText("daybook.thisLocalPaymentWas"),
    };
  }
  const description = result.linked
    ? daybookText("daybook.linkedPosAndOriginal")
    : result.retailTransfer
      ? daybookText("daybook.stockTransferDeletedAnd")
      : daybookText("daybook.voucherDeleted");
  return { title: daybookText("daybook.deleted"), description };
}

/**
 * Daybook voucher delete. Intercompany-linked vouchers are deleted in both
 * companies through the linked endpoint; ownership is re-checked at delete time.
 */
export function useDaybookDeleteMutation({
  recordChanges,
  voucherToDelete,
  companyId,
  refreshBalances,
  toast,
  setDeleteDialogOpen,
}: {
  recordChanges: ReturnType<typeof useExistingRecordChangeAccess>;
  voucherToDelete: Voucher | null;
  companyId: number | undefined;
  refreshBalances: () => void;
  toast: ReturnType<typeof useToast>["toast"];
  setDeleteDialogOpen: Dispatch<SetStateAction<boolean>>;
}) {
  const { t: mt } = useModuleTranslation(daybookCatalog);
  return useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      if (gcChargeIdFromView(id) !== null) throw new Error(mt("daybook.useTheOriginalGolden"));
      if (voucherToDelete?.retailPurchaseId) throw new Error(mt("daybook.stockReceiptIsNot"));
      if (voucherToDelete?.retailTransferId) {
        if (voucherToDelete.retailTransferRevision === undefined)
          throw new Error(mt("daybook.refreshTheDaybookBefore"));
        await apiRequest("DELETE", `/api/daybook/retail-transfers/${voucherToDelete.retailTransferId}`, {
          expectedRevision: voucherToDelete.retailTransferRevision,
        });
        return { linked: false, retailTransfer: true };
      }
      // Refresh ownership at deletion time. Never silently fall back to a
      // single-company voucher delete when link lookup is stale or fails.
      const linkResponse = await fetch("/api/intercompany-container-trading/daybook-linked-vouchers?ids=" + id, {
        credentials: "include",
      });
      if (!linkResponse.ok) {
        const issue = await linkResponse.json().catch(() => ({}));
        throw new Error(issue.message || mt("daybook.cannotVerifyWhetherThis"));
      }
      const currentLinks = (await linkResponse.json()) as {
        linked: Record<number, { tradeId: number; version: number }>;
      };
      const linked = currentLinks.linked[id];
      const localRemoval = isOptionalIntercompanyPayment(voucherToDelete);
      if (localRemoval && linked) throw new Error(mt("daybook.thisPaymentIsLinked"));
      if (linked) {
        await apiRequest("POST", "/api/intercompany-container-trading/daybook-voucher/" + id + "/delete-linked", {
          expectedVersion: linked.version,
          confirmDeleteBothCompanies: true,
        });
        return { linked: true };
      }
      if (voucherToDelete && isVoucherMutationBlocked(voucherToDelete)) {
        throw new Error(mt("daybook.lockedVoucherCannotBe"));
      }
      if (localRemoval) {
        const response = await apiRequest("DELETE", `${API.vouchers.root.path}/${id}?daybook=1`);
        return { linked: false, removedFromDaybook: (await response.json()).removedFromDaybook === true };
      }
      await apiRequest("DELETE", `${API.vouchers.root.path}/${id}`);
      return { linked: false };
    },
    onSuccess: ({ linked, retailTransfer, removedFromDaybook }) => {
      void invalidateCompanyApiFamily(queryClient, API.vouchers.root.path, companyId);
      void invalidateCompanyApiFamily(queryClient, API.daybook.root.path, companyId);
      const keys = retailTransfer ? [...RETAIL_TRANSFER_KEYS, ...DELETE_KEYS] : DELETE_KEYS;
      for (const key of keys) void queryClient.invalidateQueries({ queryKey: [key] });
      refreshBalances();
      toast(deleteToast({ linked, retailTransfer, removedFromDaybook }));
      setDeleteDialogOpen(false);
    },
    onError: (error: Error) => {
      toast({ title: t("daybook.deletionRefused"), description: error.message, variant: "destructive" });
      setDeleteDialogOpen(false);
    },
  });
}

/** Daybook edit action: Purchase vouchers open their container; other types open their voucher editor. */
export function openDaybookVoucherEditor(
  v: Voucher,
  {
    vouchersBase,
    navigate,
    toast,
  }: { vouchersBase: string; navigate: (path: string) => void; toast: ReturnType<typeof useToast>["toast"] }
) {
  // Purchase lock icon → navigate directly to the container page for that PO
  if (v.voucherType === "Purchase") {
    const fallback = defined(voucherEditPath(v, vouchersBase), "purchase voucher edit path");
    fetch(`/api/vouchers/${v.id}/view-entries`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const po = data && !Array.isArray(data) ? data.purchaseOrder : null;
        navigate(po?.containerId ? `/containers/${po.containerId}` : fallback);
      })
      .catch(() => navigate(fallback));
    return;
  }
  const path = voucherEditPath(v, vouchersBase);
  if (path) navigate(path);
  else
    toast({
      title: daybookText("daybook.info"),
      description: daybookText("daybook.editingNotSupported", { voucherType: v.voucherType }),
      variant: "destructive",
    });
}

function isOptionalIntercompanyPayment(voucherToDelete: Voucher | null) {
  return (
    voucherToDelete?.optional &&
    voucherToDelete.sourceModule === "INTERCOMPANY_CONTAINER" &&
    voucherToDelete.voucherType === "Payment"
  );
}
