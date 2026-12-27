import { formatDate } from "@/lib/format";
import type {
  OtwContainer,
  PlannerRecord,
} from "@/pages/factory/production-raw-stock/FixedProductionPlannerDialogTypes";
import type { RawStockRow } from "@/pages/factory/production-raw-stock/RawStockTableHeader";
import type { OffloadSupplierOption } from "@/pages/factory/production-raw-stock/offloadDialogTypes";
import type { FixedPlanCategory } from "@/pages/factory/production-raw-stock/fixedProductionPlannerCalculations";
import { useMemo } from "react";
import { useMutation, type UseQueryResult } from "@tanstack/react-query";
import { translateFixedPlannerApiMessage } from "@/i18n/fixedProductionPlannerTranslations";
import { calculateFixedProductionCategoryRows, visibleFixedProductionRows } from "./fixedProductionPlannerCalculations";
import { API } from "@/lib/api/endpoints";
import { apiRequest } from "./FixedProductionPlannerDialogTypes";
import type { useFixedProductionPlannerData } from "./useFixedProductionPlannerData";

type UseFixedPlannerReportOptions = Pick<
  ReturnType<typeof useFixedProductionPlannerData>,
  | "toast"
  | "language"
  | "recordChanges"
  | "tr"
  | "reportRef"
  | "planQuery"
  | "otwQuery"
  | "planCategories"
  | "currentStock"
  | "currentSuppliers"
>;

/** The plan as a picture: to download, or to send by WhatsApp. */
function reportDateToday() {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join(
    "-"
  );
}

export function useFixedPlannerReport({
  toast,
  language,
  recordChanges,
  tr,
  reportRef,
  planQuery,
  otwQuery,
  planCategories,
  currentStock,
  currentSuppliers,
}: UseFixedPlannerReportOptions) {
  // WhatsApp images always use saved allocations, never unsaved edits.
  const reportRows = useReportRows({ planCategories, currentSuppliers, currentStock, otwQuery, planQuery });

  const reportDate = reportDateToday();
  const reportDateLabel = formatDate(reportDate);

  const captureImage = async (): Promise<string> => {
    if (!reportRef.current) throw new Error(tr("imageNotReady"));
    const html2canvas = (await import("html2canvas")).default;
    const canvas = await html2canvas(reportRef.current, {
      backgroundColor: "#ffffff",
      scale: 2,
      logging: false,
      useCORS: true,
    });
    return canvas.toDataURL("image/png");
  };

  const whatsappMutation = useMutation({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const imageBase64 = await captureImage();
      const res = await apiRequest("POST", API.factory.sendMixBatchImageWhatsapp.path, {
        imageBase64,
        date: reportDate,
        fileName: `FixedProductionPlan_${reportDate}.png`,
        caption: tr("reportCaption", { date: reportDateLabel }),
        reportLabel: tr("title"),
      });
      return res.json();
    },
    onSuccess: () => toast({ title: tr("sendSuccess") }),
    onError: (error: Error) =>
      toast({
        title: tr("sendError"),
        description: translateFixedPlannerApiMessage(error.message, language),
        variant: "destructive",
      }),
  });

  const downloadImage = async () => {
    try {
      const imageBase64 = await captureImage();
      const link = document.createElement("a");
      link.href = imageBase64;
      link.download = `FixedProductionPlan_${reportDate}.png`;
      link.click();
    } catch (error) {
      toast({
        title: tr("downloadError"),
        description: error instanceof Error ? error.message : tr("unknownError"),
        variant: "destructive",
      });
    }
  };

  return { reportRef, reportRows, reportDateLabel, whatsappMutation, downloadImage };
}

function useReportRows({
  planCategories,
  currentSuppliers,
  currentStock,
  otwQuery,
  planQuery,
}: {
  planCategories: FixedPlanCategory[];
  currentSuppliers: OffloadSupplierOption[];
  currentStock: RawStockRow[];
  otwQuery: UseQueryResult<OtwContainer[], Error>;
  planQuery: UseQueryResult<PlannerRecord, Error>;
}) {
  return useMemo(
    () =>
      visibleFixedProductionRows(
        calculateFixedProductionCategoryRows(
          planCategories,
          currentSuppliers,
          currentStock,
          otwQuery.data ?? [],
          planQuery.data?.allocations20t ?? {}
        )
      ),
    [planCategories, currentSuppliers, currentStock, otwQuery.data, planQuery.data?.allocations20t]
  );
}
