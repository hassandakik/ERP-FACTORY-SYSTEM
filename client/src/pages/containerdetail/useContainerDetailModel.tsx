import Decimal from "decimal.js";
import { useSaveAction } from "@/hooks/use-save-action";
import { z } from "zod";
import { apiRequest } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";

import { containerErpTotals } from "./containerErpTotals";
import { sumLinkedAmounts } from "@shared/linkedPurchaseOrderAmounts";
import { emptySale, useContainerDetailMutations, saleFormSchema } from "./useContainerDetailMutations";
import { heldOffloadSalesOf, reversedOffloadDescription } from "./reversedOffloadSalesText";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containersCatalog, containersText } from "@/i18n/catalog/containers";

/** Row returned by the container price-import preview endpoint. */
export interface ContainerPriceImportPreviewRow {
  barcode: string;
  itemName: string | null;
  lineItemIds?: number[];
  status: "invalid" | "invalid_price" | "not_found" | "not_in_container" | "no_change" | "will_update";
  currentRate: number | null;
  newRate: number | null;
}

type SaleFormValues = z.infer<typeof saleFormSchema>;
type ContainerDetailData = ReturnType<typeof useContainerDetailMutations>["d"]["containerData"];
type LinkedContainerTrade = NonNullable<NonNullable<ContainerDetailData>["linkedTrade"]>;

function linkedSaleTotals(received: NonNullable<LinkedContainerTrade["received"]>, commission: string) {
  const containerCost = sumLinkedAmounts([received.landedCost ?? "0", received.localChargeTotal ?? "0"]);
  const totalAmount = containerCost === null ? null : sumLinkedAmounts([containerCost, commission || "0"]);
  if (containerCost === null || totalAmount === null) throw new Error(containersText("containers.enterExactUsdCents"));
  return { containerCost, totalAmount };
}

function linkedContainerSalePayload(
  linked: LinkedContainerTrade,
  containerId: string | undefined,
  data: SaleFormValues
) {
  if (!linked.destinationView || !linked.received || !linked.saleAvailable)
    throw new Error(containersText("containers.verifiedReceivingCompanySale"));
  const { containerCost, totalAmount } = linkedSaleTotals(linked.received, data.commission);
  return {
    containerId: Number(containerId),
    customerId: Number(data.customerId),
    saleDate: data.saleDate,
    containerCost,
    commission: data.commission || "0",
    commissionAccountId: data.commissionAccountId ? Number(data.commissionAccountId) : undefined,
    totalAmount,
    currency: "USD",
    linkedTrade: { tradeId: linked.id, expectedVersion: linked.version, receiptId: linked.received.id },
  };
}

function containerSalePayload(
  containerData: ContainerDetailData,
  containerId: string | undefined,
  data: SaleFormValues
) {
  if (!containerData) throw new Error(containersText("containers.notFound"));
  const containerCost = new Decimal(containerErpTotals(containerData).grandTotal).toFixed(2);
  const totalAmount = new Decimal(containerCost).plus(data.commission).toFixed(2);
  return {
    containerId: parseInt(containerId ?? ""),
    customerId: parseInt(data.customerId),
    saleDate: data.saleDate,
    containerCost,
    commission: data.commission,
    commissionAccountId: data.commissionAccountId ? parseInt(data.commissionAccountId) : undefined,
    totalAmount,
  };
}

export function useContainerDetailModel({ id: idProp, forceErp }: { id?: string; forceErp?: boolean }) {
  const { t } = useModuleTranslation(containersCatalog);
  const mutations = useContainerDetailMutations(idProp, forceErp);
  const {
    d,
    handleExportContainer,
    handleExportContainerNoCost,
    backUrl,
    form,
    deletePOMutation,
    deleteContainerMutation,
    syncVoucherMutation,
  } = mutations;

  // Reverse Offload mutation
  const reverseOffloadMutation = useSaveAction({
    mutationFn: async (id: number) => {
      if (!d.recordChanges.allowed) throw new Error(d.recordChanges.reason ?? "");
      const response = await apiRequest("POST", `/api/containers/${id}/reverse-offload`, {});
      return heldOffloadSalesOf(await response.json());
    },
    invalidate: [[`/api/containers/${d.containerId}`], ["/api/containers/active", d.selectedCompany?.id]],
    onSaved: (held) => {
      d.toast({ title: t("containers.offloadReversed"), description: reversedOffloadDescription(held) });
    },
    errorTitle: t("containers.reverseFailed"),
    errorFallback: t("containers.failedReverseOffload"),
  });

  // Sell Container mutation
  const sellContainerMutation = useSaveAction({
    mutationFn: async (data: z.infer<typeof saleFormSchema>) => {
      const linked = d.containerData?.linkedTrade;
      if (linked) {
        await apiRequest("POST", API.containerSales.root.path, linkedContainerSalePayload(linked, d.containerId, data));
        return;
      }
      await apiRequest("POST", "/api/container-sales", containerSalePayload(d.containerData, d.containerId, data));
    },
    invalidate: [
      ["/api/container-sales", d.selectedCompany?.id],
      [`/api/containers/${d.containerId}`],
      ["/api/containers/active", d.selectedCompany?.id],
      ["/api/containers/sold", d.selectedCompany?.id],
    ],
    onSaved: () => {
      d.toast({ title: t("containers.containerSold"), description: t("containers.containerSale") });
      d.setShowSellDialog(false);
      form.reset(emptySale());
    },
    errorTitle: t("containers.saleFailed"),
    errorFallback: t("containers.failedRecord"),
  });

  const handleDeletePO = async (poId: number, _poNumber: string) => {
    d.setPendingDelete(() => () => deletePOMutation.mutate(poId));
  };

  const handleDeleteContainer = async () => {
    d.setPendingDelete(() => () => deleteContainerMutation.mutate(parseInt(d.containerId ?? "")));
  };

  const handleSellSubmit = async (data: z.infer<typeof saleFormSchema>) => {
    await sellContainerMutation.mutateAsync(data);
  };

  const saleCustomer = d.customers.find((c) => c.id === d.containerSale?.customerId);

  return {
    formatDisplayDate: d.formatDisplayDate,
    containerId: d.containerId,
    showOffloadDialog: d.showOffloadDialog,
    setShowOffloadDialog: d.setShowOffloadDialog,
    showSellDialog: d.showSellDialog,
    setShowSellDialog: d.setShowSellDialog,
    pendingDelete: d.pendingDelete,
    setPendingDelete: d.setPendingDelete,
    setLocation: d.setLocation,
    formatAmount: d.formatAmount,
    isSupplierPartner: d.isSupplierPartner,
    isDeveloper: d.isDeveloper,
    containerData: d.containerData,
    isLoading: d.isLoading,
    containerError: d.containerError,
    retryContainer: d.retryContainer,
    spContainerData: d.spContainerData,
    spDetailLoading: d.spDetailLoading,
    showSpOffloadDialog: d.showSpOffloadDialog,
    setShowSpOffloadDialog: d.setShowSpOffloadDialog,
    suppliers: d.suppliers,
    customers: d.customers,
    incomeAccounts: d.incomeAccounts,
    containerSale: d.containerSale,
    showPriceImportDialog: d.showPriceImportDialog,
    setShowPriceImportDialog: d.setShowPriceImportDialog,
    priceImportPreview: d.priceImportPreview,
    setPriceImportPreview: d.setPriceImportPreview,
    priceImportParsing: d.priceImportParsing,
    priceImportError: d.priceImportError,
    setPriceImportError: d.setPriceImportError,
    priceImportFileRef: d.priceImportFileRef,
    pricePreviewMutation: d.pricePreviewMutation,
    priceApplyMutation: d.priceApplyMutation,
    handlePriceImportFile: d.handlePriceImportFile,
    handleExportContainer,
    handleExportContainerNoCost,
    backUrl,
    form,
    deletePOMutation,
    deleteContainerMutation,
    syncVoucherMutation,
    reverseOffloadMutation,
    sellContainerMutation,
    handleDeletePO,
    handleDeleteContainer,
    handleSellSubmit,
    handlePrint: d.handlePrint,
    saleCustomer,
    canChangeExistingRecords: d.recordChanges.allowed,
    canCreate: d.recordChanges.canCreate,
  } as const;
}
