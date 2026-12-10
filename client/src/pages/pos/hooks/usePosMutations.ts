import type { ClientErrorLike } from "@/lib/clientError";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient, invalidateCustomerBalances, keyStartsWith } from "@/lib/queryClient";
import { invalidateLocationInventoryQueries } from "@/api/inventoryApi";
import { removePosDraftSummary, upsertPosDraftSummary } from "@/api/posApi";
import type { InvoiceSale } from "../pos-components/InvoiceTemplate";
import type { Location, PosSalePayload } from "../pos-components/posTypes";
import { submitPosSale, type UsePosMutationsParams } from "./submitPosSale";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

const GOLDEN_COAST_PHASE7_READINESS = "/api/sp/golden-coast/phase7/sales-cash-transfer/readiness";

export function usePosMutations({
  activeLocation,
  posUser,
  editVoucherId,
  editVoucher,
  isSpCompany,
  isGoldenCoastPhase6,
  goldenCoastParentCompanyId,
  clientSaleIdRef,
  rows,
  isCreditSale,
  paymentAccountType,
  paymentAccountId,
  selectedCustomerId,
  currentDraftId,
  notes,
  writesDisabled = false,
  lastSavedFingerprintRef,
  setSavedSale,
  setSaleJustCompleted,
  setShowPrintDialog,
  setCurrentDraftId,
  setLastAutosaved,
  setPendingAutoSend,
  setPendingStockSend,
  setStockWaStatus,
  toast,
}: UsePosMutationsParams) {
  const { t } = useModuleTranslation(posCatalog);

  const saveMutation = useMutation({
    mutationFn: async (saleData: PosSalePayload) => {
      return await submitPosSale(
        writesDisabled,
        editVoucherId,
        saleData,
        posUser,
        goldenCoastParentCompanyId,
        isSpCompany,
        isGoldenCoastPhase6,
        activeLocation,
        rows
      );
    },
    onSuccess: async (data) => {
      clientSaleIdRef.current = crypto.randomUUID();
      setSavedSale(data as InvoiceSale);
      if (!editVoucherId) setSaleJustCompleted(true);

      const locationId = activeLocation?.id || data.location?.id || editVoucher?.locationId;
      if (isSpCompany) {
        queryClient.invalidateQueries({ queryKey: ["/api/sp/stock"] });
        queryClient.invalidateQueries({ queryKey: [GOLDEN_COAST_PHASE7_READINESS] });
      } else invalidateLocationInventoryQueries(locationId);
      queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      if (editVoucherId) queryClient.invalidateQueries({ queryKey: [`/api/vouchers/${editVoucherId}`] });
      if (isSpCompany) {
        queryClient.invalidateQueries({ predicate: keyStartsWith("/api/sp/report/profit") });
      }
      invalidateCustomerBalances(data?.voucher?.customerId ?? undefined);

      toast({
        title: editVoucherId ? "Sale Updated" : "Sale Saved",
        description: `Sale ${data.voucher?.voucherNumber} has been ${editVoucherId ? "updated" : "saved"} successfully.`,
      });
      setShowPrintDialog(true);

      if (!editVoucherId) {
        const waGroupId =
          (activeLocation as unknown as (Location | null) & { whatsappGroupChatId: unknown })?.whatsappGroupChatId ||
          (data.location as unknown as { whatsappGroupChatId: unknown })?.whatsappGroupChatId;
        if (waGroupId && data.voucher?.id) {
          setPendingAutoSend({ voucherId: data.voucher.id, locationId: activeLocation?.id || data.location?.id });
          setStockWaStatus("sending");
          setTimeout(() => setPendingStockSend(true), 3000);
        } else {
          setStockWaStatus("not_configured");
        }
      }
    },
    onError: (error: ClientErrorLike) => {
      if (isGoldenCoastPhase6 && error.code === "POSTING_IDEMPOTENCY_CONFLICT") {
        clientSaleIdRef.current = crypto.randomUUID();
        toast({
          title: t("pos.usePosMutations.saleRequestRefreshed"),
          description: t("pos.usePosMutations.thePreviousSaleRequestNoLonger"),
          variant: "destructive",
        });
        return;
      }
      toast({
        title: t("pos.usePosMutations.saveFailed"),
        description: error.message || `Failed to ${editVoucherId ? "update" : "save"} sale`,
        variant: "destructive",
      });
    },
  });

  const deleteDraftMutation = useMutation({
    mutationFn: async (id: number) => {
      if (writesDisabled) throw new Error("This POS account is view-only.");
      return apiRequest("DELETE", `/api/pos/drafts/${id}`);
    },
    onSuccess: (_data, draftId) => {
      removePosDraftSummary(activeLocation?.id, draftId);
      toast({
        title: t("pos.usePosMutations.draftDeleted"),
        description: t("pos.usePosMutations.draftHasBeenDeletedSuccessfully"),
      });
    },
  });

  const saveDraftMutation = useMutation({
    mutationFn: async () => {
      if (writesDisabled) throw new Error("This POS account is view-only.");
      if (!activeLocation) throw new Error("No location selected");
      const validItems = rows.filter((r) => r.stockItemId && r.quantity > 0 && r.rate > 0);
      if (validItems.length === 0) throw new Error("No items to save");
      const draftData = {
        locationId: activeLocation.id,
        paymentAccountType: isCreditSale ? "credit" : paymentAccountType,
        paymentAccountId: isCreditSale
          ? selectedCustomerId
            ? parseInt(selectedCustomerId)
            : null
          : paymentAccountId
            ? parseInt(paymentAccountId)
            : null,
        isCreditSale,
        notes,
        items: validItems.map((row) => ({
          stockItemId: row.stockItemId,
          quantity: row.quantity.toString(),
          rate: row.rate.toString(),
          amount: row.amount.toString(),
        })),
      };
      if (currentDraftId) {
        const res = await apiRequest("PATCH", `/api/pos/drafts/${currentDraftId}`, draftData);
        return res.json();
      }
      const res = await apiRequest("POST", "/api/pos/drafts", draftData);
      return res.json();
    },
    onSuccess: (data) => {
      setCurrentDraftId(data.id);
      setLastAutosaved(new Date());
      const validItems = rows.filter((r) => r.stockItemId && r.quantity > 0 && r.rate > 0);
      upsertPosDraftSummary(activeLocation?.id, data, validItems);
      lastSavedFingerprintRef.current = JSON.stringify({
        items: validItems.map((r) => ({ id: r.stockItemId, qty: r.quantity, rate: r.rate })),
        notes,
        isCreditSale,
        paymentAccountType,
        paymentAccountId,
        selectedCustomerId,
      });
      toast({
        title: t("pos.usePosMutations.draftSaved"),
        description: t("pos.usePosMutations.yourTransactionHasBeenSavedAs"),
      });
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      toast({
        title: t("pos.usePosMutations.saveFailed"),
        description: error.message || "Failed to save draft",
        variant: "destructive",
      });
    },
  });

  return { saveMutation, deleteDraftMutation, saveDraftMutation };
}
