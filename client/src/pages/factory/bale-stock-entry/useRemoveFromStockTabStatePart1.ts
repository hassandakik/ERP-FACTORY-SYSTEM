// Extracted from ./useRemoveFromStockTabState.ts
import { getErrorDetails } from "@shared/errorUtils";
import { useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { isZebraMode, printRawZpl } from "@/lib/zebraPrint";
import { buildZplBatch } from "@/lib/zplBuilder";
import { getPaperFormat } from "@/components/LabelPrintSettings";
import { useLabelDesignColors } from "@/hooks/useLabelDesignColors";
import {
  type A4DesignColor,
  generateA5LabelsHtml,
  generateCombinedLabelsHtml,
  generateStickerLabelsHtml,
  type LabelData,
  prefetchBannersForPrint,
} from "@/lib/labelHtml";
import type { FactoryBaleProduct } from "@shared/schema";
import type { InStockBale, LabelPrintResult, WorkerOption } from "./RemoveFromStockTabTypes";

export function useRemoveFromStockTabStatePart1() {
  const [selectedLocationId, setSelectedLocationId] = useState<string>("");
  const [dateFilter, setDateFilter] = useState<string>("");
  const [selectedBaleIds, setSelectedBaleIds] = useState<Set<number>>(new Set());
  const [removeDialogOpen, setRemoveDialogOpen] = useState(false);
  const [supervisorUsername, setSupervisorUsername] = useState("");
  const [supervisorPassword, setSupervisorPassword] = useState("");
  const [removalReason, setRemovalReason] = useState("");
  const [authError, setAuthError] = useState("");
  const [viewMode, setViewMode] = useState<"condensed" | "detailed">("condensed");
  const [printWorkerBale, setPrintWorkerBale] = useState<InStockBale | null>(null);
  const [printWorkerIdSelected, setPrintWorkerIdSelected] = useState<string>("");
  const [assigningWorker, setAssigningWorker] = useState(false);
  useLabelDesignColors();
  const [, setImportingNames] = useState(false);
  const [, setReimporting] = useState(false);
  const namesFileRef = useRef<HTMLInputElement>(null);
  const reimportFileRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const { formatDisplayDate } = useDateFormat();

  const { data: workers = [] } = useQuery<WorkerOption[]>({ queryKey: ["/api/factory/workers?profile=picker"] });
  const { data: baleProducts } = useQuery<FactoryBaleProduct[]>({
    queryKey: ["/api/factory/bale-products?profile=picker"],
  });

  const bulkUpdateNamesMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/factory/bales/bulk-update-names", {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Upload failed");
      }
      return res.json();
    },
    onSuccess: (data) => {
      toast({
        title: "Names updated",
        description: `Updated ${data.updated} bale${data.updated !== 1 ? "s" : ""}, skipped ${data.skipped}.`,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/factory/bales"], refetchType: "active" });
    },
    onError: (err: Error) => {
      toast({ title: "Import failed", description: err.message, variant: "destructive" });
    },
    onSettled: () => setImportingNames(false),
  });

  const reimportMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/factory/bales/reimport", {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Reimport failed");
      }
      return res.json();
    },
    onSuccess: (data) => {
      toast({
        title: "Bales reimported",
        description: `Successfully reimported ${data.imported} bale(s) (${parseFloat(data.totalWeight).toFixed(1)} kg) with original reference numbers.`,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/factory/bales"], refetchType: "active" });
      queryClient.invalidateQueries({ queryKey: ["/api/factory/stock-entry/in-stock"] });
    },
    onError: (err: Error) => {
      toast({ title: "Reimport failed", description: err.message, variant: "destructive" });
    },
    onSettled: () => setReimporting(false),
  });

  const openBrowserPrint = (labels: LabelData[], designColor?: A4DesignColor) => {
    prefetchBannersForPrint();
    const paperFormat = getPaperFormat();
    const labelsForA4 = designColor ? labels : labels.filter((l) => l.designColor);

    if (labelsForA4.length > 0) {
      const labelHtml =
        paperFormat === "A5" ? generateA5LabelsHtml(labelsForA4) : generateCombinedLabelsHtml(labelsForA4, designColor);
      const a4Window = window.open("", "_blank");
      if (a4Window) {
        a4Window.document.write(labelHtml);
        a4Window.document.close();
        a4Window.focus();
        const a4Imgs = a4Window.document.images;
        let a4Loaded = 0;
        const a4Total = a4Imgs.length;
        const tryA4Print = () => {
          a4Loaded++;
          if (a4Loaded >= a4Total) setTimeout(() => a4Window.print(), 200);
        };
        if (a4Total === 0) {
          setTimeout(() => a4Window.print(), 200);
        } else {
          for (let i = 0; i < a4Total; i++) {
            if (a4Imgs[i].complete) tryA4Print();
            else a4Imgs[i].onload = a4Imgs[i].onerror = tryA4Print;
          }
        }
      }
    }

    const stickerWindow = window.open("", "_blank");
    if (stickerWindow) {
      stickerWindow.document.write(generateStickerLabelsHtml(labels));
      stickerWindow.document.close();
      stickerWindow.focus();
      const imgs = stickerWindow.document.images;
      let loaded = 0;
      const total = imgs.length;
      const tryPrint = () => {
        loaded++;
        if (loaded >= total) setTimeout(() => stickerWindow.print(), 300);
      };
      if (total === 0) {
        setTimeout(() => stickerWindow.print(), 300);
      } else {
        for (let i = 0; i < total; i++) {
          if (imgs[i].complete) tryPrint();
          else imgs[i].onload = imgs[i].onerror = tryPrint;
        }
      }
    }
  };

  const printDirectNoDesign = (labels: LabelData[]) => {
    const stickerWindow = window.open("", "_blank");
    if (stickerWindow) {
      stickerWindow.document.write(generateStickerLabelsHtml(labels));
      stickerWindow.document.close();
      stickerWindow.focus();
      const imgs = stickerWindow.document.images;
      let loaded = 0;
      const total = imgs.length;
      const tryPrint = () => {
        loaded++;
        if (loaded >= total) setTimeout(() => stickerWindow.print(), 300);
      };
      if (total === 0) {
        setTimeout(() => stickerWindow.print(), 300);
      } else {
        for (let i = 0; i < total; i++) {
          if (imgs[i].complete) tryPrint();
          else imgs[i].onload = imgs[i].onerror = tryPrint;
        }
      }
    }
  };

  const printSingleBale = async (bale: InStockBale) => {
    try {
      const labelResponse = await modeApiRequest("POST", "/api/bale-label-prints", {
        bales: [
          {
            productionBaleId: bale.id,
            productId: bale.productId,
            articleCode: bale.articleCode || "",
            pieces: 1,
            approxWeightKg: bale.weightKg || "0",
          },
        ],
      });
      if (!labelResponse.ok) throw new Error("Failed to create label");
      const { labelPrints, priorityAllocations = [] } = (await labelResponse.json()) as {
        labelPrints: LabelPrintResult[];
        priorityAllocations?: Array<{ baleId: number; color: string; orderId: number; priority: number }>;
      };
      const assignment = priorityAllocations.find((row) => row.baleId === bale.id);
      const labels: LabelData[] = labelPrints.map((lp: LabelPrintResult) => ({
        referenceNumber: lp.referenceNumber,
        articleCode: lp.articleCode || bale.articleCode || "",
        pieces: lp.pieces || 1,
        approxWeightKg: String(lp.approxWeightKg || bale.weightKg || "0"),
        productName: bale.productName || "",
        ...(assignment
          ? {
              priorityColor: assignment.color,
              priorityOrderId: assignment.orderId,
              priorityNumber: assignment.priority,
            }
          : {}),
      }));
      const product = baleProducts?.find((p) => p.id === bale.productId);
      const assignedColor = (product?.labelDesignColor as A4DesignColor | null | undefined) ?? undefined;
      if (isZebraMode() && !labels.some((label) => label.priorityColor)) {
        try {
          await printRawZpl(buildZplBatch(labels, true));
          toast({ title: "Label sent to Zebra printer" });
        } catch {
          if (assignedColor) openBrowserPrint(labels, assignedColor);
          else printDirectNoDesign(labels);
        }
      } else {
        if (assignedColor) openBrowserPrint(labels, assignedColor);
        else printDirectNoDesign(labels);
      }
    } catch (error) {
      toast({ title: "Print Error", description: getErrorDetails(error).message, variant: "destructive" });
    }
  };
  return {
    selectedLocationId,
    setSelectedLocationId,
    dateFilter,
    setDateFilter,
    selectedBaleIds,
    setSelectedBaleIds,
    removeDialogOpen,
    setRemoveDialogOpen,
    supervisorUsername,
    setSupervisorUsername,
    supervisorPassword,
    setSupervisorPassword,
    removalReason,
    setRemovalReason,
    authError,
    setAuthError,
    viewMode,
    setViewMode,
    printWorkerBale,
    setPrintWorkerBale,
    printWorkerIdSelected,
    setPrintWorkerIdSelected,
    assigningWorker,
    setAssigningWorker,
    setImportingNames,
    setReimporting,
    namesFileRef,
    reimportFileRef,
    toast,
    modeApiRequest,
    formatDisplayDate,
    workers,
    bulkUpdateNamesMutation,
    reimportMutation,
    printSingleBale,
  };
}
