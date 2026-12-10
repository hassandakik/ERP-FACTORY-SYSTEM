// Extracted from ./useFactoryProductionTargetsState.ts
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { useToast } from "@/hooks/use-toast";
import {
  type FactoryStaffTrackingTranslationKey,
  translateFactoryStaffTrackingText,
} from "@/i18n/factoryStaffTrackingTranslations";
import { factoryApiRequest } from "@/lib/factoryApi";
import { factoryActionCapabilities } from "@shared/factoryActionCapabilities";
import { queryClient } from "@/lib/queryClient";
import {
  addIsoDays,
  fetchProduction,
  localDateStr,
  periodFor,
  type PeriodType,
  type ProductionResponse,
  type ProductionRow,
  waitForReportPaint,
} from "../factoryProductionTargetsModel";
import type { ProductionTargetsDateRange } from "../productiontargets/ProductionTargetsDateRangeDialog";
import { useLocation } from "wouter";
import type { AuthMe, FactoryMyAccess } from "@shared/apiTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { API } from "@/lib/api/endpoints";

export function useFactoryProductionTargetsData() {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const { selectedCompany } = useCompany();
  const { data: access } = useQuery<FactoryMyAccess>({
    queryKey: companyQueryKey(API.factory.myAccess.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });
  const { data: session } = useQuery<AuthMe>({ queryKey: [API.auth.me.path], staleTime: 60000 });
  const bonusRole = session?.currentRole ?? session?.role;
  const canManageBonuses = factoryActionCapabilities({
    role: bonusRole,
    hasFactoryAccess: access?.companyId === selectedCompany?.id && access?.hasFactoryAccess === true,
  })["production.manage-bonuses"];
  const { language } = useApplicationLanguage();
  const tr = (key: FactoryStaffTrackingTranslationKey) => translateFactoryStaffTrackingText(key, language);
  const [periodType, setPeriodType] = useState<PeriodType>("daily");
  const [referenceDate, setReferenceDate] = useState(() => localDateStr(new Date()));
  const [customRange, setCustomRange] = useState<ProductionTargetsDateRange | null>(null);
  const [dateRangeOpen, setDateRangeOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());
  const [rows, setRows] = useState<ProductionRow[]>([]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [defaultsEditorOpen, setDefaultsEditorOpen] = useState(false);
  const [excelRangeOpen, setExcelRangeOpen] = useState(false);
  const productionReportRef = useRef<HTMLDivElement>(null);
  const period = useMemo(
    () =>
      periodType === "daily"
        ? periodFor("daily", referenceDate)
        : (customRange ?? periodFor(periodType, referenceDate)),
    [periodType, referenceDate, customRange]
  );

  const { data, isLoading } = useQuery<ProductionResponse>({
    queryKey: companyQueryKey(
      "/api/factory/staff-tracking",
      selectedCompany?.id,
      "production",
      periodType,
      period.start,
      period.end
    ),
    enabled: Boolean(selectedCompany?.id),
    queryFn: () => fetchProduction(periodType, period.start, period.end),
  });

  useEffect(() => {
    setRows([]);
    setEditorOpen(false);
    setDefaultsEditorOpen(false);
  }, [selectedCompany?.id, periodType, period.start, period.end]);

  useEffect(() => {
    if (data) setRows(data.rows);
  }, [data]);

  const finalized = Boolean(data?.finalized);

  const buildRecords = (sourceRows: ProductionRow[] = rows) =>
    sourceRows.map((row) => ({
      personType: row.personType,
      personId: row.personId,
      groupName: row.groupName || "",
      category: row.category,
      categoryOverridden: row.categoryOverridden === true,
      targetBales: row.targetBales,
      targetBalesOverridden: row.targetBalesOverridden === true,
      producedBales: null,
      status: row.status,
      notes: "",
    }));

  const sendProductionWhatsappImage = async (reportDate: string) => {
    // Always refresh first so each manual send reflects the latest available production
    // counts, targets/categories, and Attendance Register-driven statuses for that day.
    const latestSnapshot = await fetchProduction("daily", reportDate, reportDate);
    setRows(latestSnapshot.rows);
    await waitForReportPaint();

    if (!productionReportRef.current) throw new Error(tr("productionWhatsappImageFailed"));

    const html2canvas = (await import("html2canvas")).default;
    const canvas = await html2canvas(productionReportRef.current, {
      backgroundColor: "#111315",
      scale: 2,
      logging: false,
    });
    const title = `${tr("productionTargets")} — ${reportDate}`;
    const response = await factoryApiRequest("POST", "/api/factory/send-mix-batch-image-whatsapp", {
      imageBase64: canvas.toDataURL("image/png"),
      date: reportDate,
      fileName: `Production_${reportDate}.png`,
      caption: title,
      reportLabel: title,
      recipient: "production",
    });

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.message || tr("productionWhatsappImageFailed"));
    }
  };

  const sendWhatsappMutation = useMutation({
    mutationFn: () => sendProductionWhatsappImage(referenceDate),
    onSuccess: () => {
      toast({ title: tr("productionWhatsappImageSent") });
    },
    onError: (error: Error) => {
      toast({
        title: tr("productionWhatsappImageFailed"),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const endProductionMutation = useMutation({
    mutationFn: async () => {
      const response = await factoryApiRequest("POST", "/api/factory/staff-tracking/bulk", {
        page: "production",
        periodType: "daily",
        periodStart: referenceDate,
        periodEnd: referenceDate,
        finalize: true,
        records: buildRecords(),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.message || tr("endProductionFailed"));
      }
      return response.json();
    },
    onSuccess: () => {
      const endedDate = referenceDate;
      toast({ title: tr("productionEnded") });
      void queryClient.invalidateQueries({
        queryKey: ["/api/factory/staff-tracking"],
        refetchType: "active",
      });
      setReferenceDate(addIsoDays(endedDate, 1));
    },
    onError: (error: Error) => {
      toast({ title: tr("endProductionFailed"), description: error.message, variant: "destructive" });
    },
  });
  return {
    toast,
    navigate,
    canManageBonuses,
    tr,
    periodType,
    setPeriodType,
    referenceDate,
    setReferenceDate,
    customRange,
    setCustomRange,
    dateRangeOpen,
    setDateRangeOpen,
    search,
    setSearch,
    categoryFilter,
    setCategoryFilter,
    statusFilter,
    setStatusFilter,
    collapsedGroups,
    setCollapsedGroups,
    rows,
    editorOpen,
    setEditorOpen,
    defaultsEditorOpen,
    setDefaultsEditorOpen,
    excelRangeOpen,
    setExcelRangeOpen,
    productionReportRef,
    period,
    isLoading,
    finalized,
    sendWhatsappMutation,
    endProductionMutation,
  };
}
