import { NO_LABEL_BRANDING } from "@/lib/labelPrintBranding";
import { routeBaleLabelJobs, type LabelPrintJob } from "@/lib/baleLabelPrinterRouting";
import { withGermanGoodsBaleBrand } from "@/lib/germanGoodsBaleLabels";
// Extracted from ./FactoryBaleRelabeling.tsx to keep that module under the source-size cap.
import { getErrorDetails } from "@shared/errorUtils";
import { useRef, useState, type Dispatch, type SetStateAction, type RefObject } from "react";
import { useLocation } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useSaveAction, type RefreshTargets } from "@/hooks/use-save-action";
import { useToast } from "@/hooks/use-toast";
import { factoryApiRequest } from "@/lib/factoryApi";
import { useDateFormat } from "@/contexts/DateFormatContext";
import {
  type A4DesignColor,
  generateA5LabelsHtml,
  generateCombinedLabelsHtml,
  generateStickerLabelsHtml,
  withSelectedLabelArtwork,
  type LabelData,
} from "@/lib/labelHtml";
import { useLabelDesignColors } from "@/hooks/useLabelDesignColors";
import { preparePriorityPrintLabels } from "@/lib/priorityPrintPreflight";
import type { ApplyItem, ParsedRow, RelabelSession, Step, ValidationResult } from "./types";
import { parseExcelFile } from "./utils";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";
import { saveErrorToast } from "@/lib/saveErrorToast";

/** The lists on screen that show a bale's new code. */
const RELABELED_BALE_QUERIES: RefreshTargets = [
  { queryKey: [API.factory.bales.path], refetchType: "active" },
  { queryKey: ["/api/factory/bales/relabel/sessions"], refetchType: "active" },
];

function buildRelabelPrintJobs(
  printFormats: Set<"A4" | "A5" | "STICKER">,
  labels: LabelData[],
  designColor: A4DesignColor
): LabelPrintJob[] {
  return Array.from(printFormats, (fmt) => ({
    format: fmt === "STICKER" ? "sticker" : fmt,
    render: withSelectedLabelArtwork(
      () =>
        fmt === "A4"
          ? generateCombinedLabelsHtml(labels, designColor)
          : fmt === "A5"
            ? generateA5LabelsHtml(labels, designColor)
            : generateStickerLabelsHtml(labels, designColor),
      labels,
      designColor
    ),
  }));
}

export function useFactoryBaleRelabelingState() {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const { formatDisplayDate } = useDateFormat();
  const fileRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<Step>("upload");
  const [fileName, setFileName] = useState("");
  const [parsedRows, setParsedRows] = useState<ParsedRow[]>([]);
  const [parseError, setParseError] = useState("");

  const [validationResults, setValidationResults] = useState<ValidationResult[]>([]);
  const [printFormats, setPrintFormats] = useState<Set<"A4" | "A5" | "STICKER">>(new Set(["A4"]));
  const [designColor, setDesignColor] = useState<A4DesignColor>("purple");
  const { colors } = useLabelDesignColors(true);
  const { data: myAccess } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    staleTime: 5 * 60000,
  });
  const hiddenTabs =
    myAccess?.companyId === selectedCompany?.id && myAccess?.hasFactoryAccess === true
      ? myAccess.hiddenCostFields
      : ["hide_tab_relabeling_main", "hide_tab_relabeling_wipers"];
  const showRelabeling = !hiddenTabs.includes("hide_tab_relabeling_main");
  const showWipersReEntry = !hiddenTabs.includes("hide_tab_relabeling_wipers");

  const toggleFormat = (fmt: "A4" | "A5" | "STICKER") => {
    setPrintFormats((prev) => {
      const next = new Set(prev);
      if (next.has(fmt)) {
        if (next.size === 1) return prev;
        next.delete(fmt);
      } else {
        next.add(fmt);
      }
      return next;
    });
  };

  const printFormatLabel = Array.from(printFormats).join("+");

  const [applyResult, setApplyResult] = useState<{ sessionId: number; items: ApplyItem[] } | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [showLabelPreview, setShowLabelPreview] = useState(true);

  const validRows = validationResults.filter((r) => r.valid);
  const invalidRows = validationResults.filter((r) => !r.valid);

  const { data: sessions = [] } = useQuery<RelabelSession[]>({
    queryKey: companyQueryKey("/api/factory/bales/relabel/sessions", selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => {
      const res = await factoryApiRequest("GET", "/api/factory/bales/relabel/sessions");
      return res.json();
    },
    refetchOnWindowFocus: false,
  });

  const validateMutation = useMutation({
    mutationFn: async (rows: ParsedRow[]) => {
      const res = await factoryApiRequest("POST", "/api/factory/bales/relabel/validate", {
        rows: rows.map((r) => ({ currentRef: r.currentRef })),
      });
      return res.json();
    },
    onSuccess: (data) => {
      setValidationResults(data.results);
      setStep("validate");
    },
    onError: saveErrorToast(toast, { title: t("factory-stock.validationFailed") }),
  });

  const applyMutation = useSaveAction({
    mutationFn: async () => {
      const res = await factoryApiRequest("POST", "/api/factory/bales/relabel/apply", {
        rows: validRows.map((r) => ({ currentRef: r.currentRef })),
        printFormat: printFormatLabel,
        designColor: designColor === NO_LABEL_BRANDING ? undefined : designColor,
        filename: fileName,
      });
      return res.json();
    },
    invalidate: RELABELED_BALE_QUERIES,
    success: (data) => ({
      title: t("factory-stock.relabelingApplied"),
      description: t("factory-stock.balesRecodedSuccessfully", { count: String(data.items.length) }),
    }),
    onSaved: (data) => {
      setApplyResult(data);
      setStep("done");
    },
    errorTitle: t("factory-stock.applyFailed"),
  });

  const handleFileSelect = createHandleFileSelect({ setFileName, setParseError, setParsedRows, fileRef });

  const handlePrint = async () => {
    if (!applyResult) return;
    const labels: LabelData[] = applyResult.items.map((item) => ({
      referenceNumber: item.newRef,
      articleCode: item.articleCode || "",
      pieces: 1,
      approxWeightKg: item.weightKg || "0",
      productName: item.productName || "",
    }));

    let preparedLabels: LabelData[];
    try {
      preparedLabels = withGermanGoodsBaleBrand(
        await preparePriorityPrintLabels(labels, factoryApiRequest),
        selectedCompany?.name
      );
    } catch (error) {
      toast({
        title: t("factory-stock.priorityPrintingFailed"),
        description: getErrorDetails(error).message,
        variant: "destructive",
      });
      return;
    }

    const jobs = buildRelabelPrintJobs(printFormats, preparedLabels, designColor);
    routeBaleLabelJobs(jobs, { toast });
  };

  const handleReset = () => {
    setStep("upload");
    setFileName("");
    setParsedRows([]);
    setParseError("");
    setValidationResults([]);
    setApplyResult(null);
  };

  const [, navigate] = useLocation();
  return {
    applyMutation,
    applyResult,
    colors,
    designColor,
    fileName,
    fileRef,
    formatDisplayDate,
    handleFileSelect,
    handlePrint,
    handleReset,
    invalidRows,
    navigate,
    parseError,
    parsedRows,
    printFormatLabel,
    printFormats,
    sessions,
    setDesignColor,
    setShowHistory,
    setShowLabelPreview,
    showHistory,
    showLabelPreview,
    showRelabeling,
    showWipersReEntry,
    step,
    toggleFormat,
    validRows,
    validateMutation,
    validationResults,
  };
}

function createHandleFileSelect({
  setFileName,
  setParseError,
  setParsedRows,
  fileRef,
}: {
  setFileName: Dispatch<SetStateAction<string>>;
  setParseError: Dispatch<SetStateAction<string>>;
  setParsedRows: Dispatch<SetStateAction<ParsedRow[]>>;
  fileRef: RefObject<HTMLInputElement | null>;
}) {
  return async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setParseError("");
    setParsedRows([]);
    try {
      const rows = await parseExcelFile(file);
      setParsedRows(rows);
    } catch (err) {
      setParseError(getErrorDetails(err).message);
    }
    if (fileRef.current) fileRef.current.value = "";
  };
}
