// Extracted from ./useFactoryInvoiceDetailModel.tsx to keep that module under the source-size cap.
import { useSaveAction } from "@/hooks/use-save-action";
import { keyStartsWith } from "@/lib/queryClient";
import { exportFileName } from "@/lib/exportFile";
import { useFactoryInvoiceDetailState } from "./useFactoryInvoiceDetailState";
import { useFactoryInvoiceDetailOrderMutations } from "./useFactoryInvoiceDetailOrderMutations";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
import { downloadOrReport } from "@/lib/downloadOrReport";

export function useFactoryInvoiceDetailLineActions({
  assertCanChange,
  editValue,
  inputRef,
  modeApiRequest,
  orderId,
  repriceArticleMutation,
  setEditValue,
  setEditingArticleCode,
  setExchangeBale,
  setRemoveBaleState,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useFactoryInvoiceDetailState>> &
    Awaited<ReturnType<typeof useFactoryInvoiceDetailOrderMutations>>,
  | "assertCanChange"
  | "editValue"
  | "inputRef"
  | "modeApiRequest"
  | "orderId"
  | "repriceArticleMutation"
  | "setEditValue"
  | "setEditingArticleCode"
  | "setExchangeBale"
  | "setRemoveBaleState"
  | "toast"
>) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const exchangeMutation = useSaveAction({
    mutationFn: async ({ orderBaleId, newBaleReference }: { orderBaleId: number; newBaleReference: string }) => {
      assertCanChange();
      const res = await modeApiRequest("POST", `/api/factory/customer-orders/${orderId}/bales/exchange`, {
        orderBaleId,
        newBaleReference,
      });
      return res.json();
    },
    invalidate: [{ predicate: keyStartsWith(API.factory.customerOrders.path) }],
    success: { title: t("factory-sales.baleExchanged"), description: t("factory-sales.replacedSuccessfully") },
    onSaved: () => setExchangeBale(null),
    errorTitle: t("factory-sales.exchangeFailed"),
  });

  const removeBaleMutation = useSaveAction({
    mutationFn: async (orderBaleId: number) => {
      assertCanChange();
      const res = await modeApiRequest("DELETE", `/api/factory/customer-orders/${orderId}/bales/${orderBaleId}`);
      return res.json();
    },
    invalidate: [{ predicate: keyStartsWith(API.factory.customerOrders.path) }],
    success: { title: t("factory-sales.baleRemoved"), description: t("factory-sales.baleReturnedToStock") },
    onSaved: () => setRemoveBaleState(null),
    errorTitle: t("factory-sales.removeFailed"),
  });

  const startEdit = (articleCode: string, currentPrice: number) => {
    setEditingArticleCode(articleCode);
    setEditValue(String(currentPrice));
    setTimeout(() => inputRef.current?.select(), 30);
  };

  const commitEdit = (articleCode: string) => {
    const price = parseFloat(editValue);
    if (isNaN(price) || price < 0) {
      toast({
        title: t("factory-sales.invalidPrice"),
        description: t("factory-sales.pleaseEnterAValid"),
        variant: "destructive",
      });
      setEditingArticleCode(null);
      return;
    }
    repriceArticleMutation.mutate({ articleCode, pricePerBale: price });
  };

  const cancelEdit = () => {
    setEditingArticleCode(null);
    setEditValue("");
  };

  // Server-named exports: the shared helper sends auth cookies and reports the server's message.
  const downloadExport = (url: string, fallbackName: string) =>
    downloadOrReport(url, fallbackName, toast, {
      title: t("factory-sales.exportFailed"),
      fallback: t("factory-sales.pleaseTryAgain"),
    });

  const handleExportExcel = () => {
    if (!orderId) return;
    void downloadExport(`/api/factory/customer-orders/${orderId}/export-excel`, exportFileName("invoice", "xlsx"));
  };

  const handleExportExcelNoCharges = () => {
    if (!orderId) return;
    void downloadExport(
      `/api/factory/customer-orders/${orderId}/export-excel?noCharges=1`,
      exportFileName("invoice no charges", "xlsx")
    );
  };

  const handleExportPdf = () => {
    if (!orderId) return;
    void downloadExport(`/api/factory/customer-orders/${orderId}/export-pdf`, exportFileName("invoice", "pdf"));
  };

  const handleExportPdfNoCharges = () => {
    if (!orderId) return;
    void downloadExport(
      `/api/factory/customer-orders/${orderId}/export-pdf?noCharges=1`,
      exportFileName("invoice no charges", "pdf")
    );
  };

  const handleExportLoadingStatus = () => {
    if (!orderId) return;
    void downloadExport(
      `/api/factory/customer-orders/${orderId}/loading-status-export`,
      exportFileName("loading status", "xlsx")
    );
  };
  return {
    cancelEdit,
    commitEdit,
    exchangeMutation,
    handleExportExcel,
    handleExportExcelNoCharges,
    handleExportLoadingStatus,
    handleExportPdf,
    handleExportPdfNoCharges,
    removeBaleMutation,
    startEdit,
  };
}
