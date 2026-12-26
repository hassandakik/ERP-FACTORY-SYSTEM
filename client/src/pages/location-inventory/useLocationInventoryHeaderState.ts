// Extracted from ./LocationInventoryHeader.tsx
import { getErrorDetails } from "@shared/errorUtils";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, MapPin, Link2, RadioTower } from "lucide-react";
import { useCompany } from "@/contexts/CompanyContext";
import { useLocation } from "@/contexts/LocationContext";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { AuthMe } from "@shared/apiTypes";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog, locationInventoryText } from "@/i18n/catalog/location-inventory";

export interface LocationInventoryHeaderProps {
  posUser?: AuthMe;
  showNegativeStock: boolean;
  setShowNegativeStock: (v: boolean) => void;
  landing?: boolean;
  locationsCount?: number | null;
  negativeCount?: number | null;
  linkedGroupsCount?: number | null;
  activeReportsCount?: number | null;
}

type SendMode = "with_cost" | "no_cost" | null;

function newIdempotencyToken(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function useLocationInventoryHeaderState({
  posUser,
  locationsCount = null,
  negativeCount = null,
  linkedGroupsCount = null,
  activeReportsCount = null,
}: Pick<
  LocationInventoryHeaderProps,
  "posUser" | "locationsCount" | "negativeCount" | "linkedGroupsCount" | "activeReportsCount"
>) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const { selectedLocation } = useLocation();
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const [sendMode, setSendMode] = useState<SendMode>(null);
  const sendLockRef = useRef(false);
  const companyId = selectedCompany?.id;

  const { canManageWhatsapp, canSendWithCost } = useWhatsappReportAccess(posUser, companyId);
  const whatsappReady = Boolean(selectedLocation?.whatsappGroupChatId && selectedLocation?.whatsappStockReportsEnabled);

  const handleSendStock = async (includeCost: boolean) => {
    if (!selectedLocation || sendMode || sendLockRef.current) return;
    if (includeCost && !canSendWithCost) {
      toast({
        title: locationInventoryText("location-inventory.costReportRestricted"),
        description: locationInventoryText("location-inventory.yourRoleDoesNot"),
        variant: "destructive",
      });
      return;
    }

    sendLockRef.current = true;
    const mode: SendMode = includeCost ? "with_cost" : "no_cost";
    const idempotencyKey = newIdempotencyToken();
    setSendMode(mode);
    try {
      const response = await apiRequest("POST", `/api/locations/${selectedLocation.id}/send-stock-whatsapp`, {
        includeCost,
        idempotencyKey,
      });
      const result = await response.json();
      toast({
        title: result.duplicate
          ? locationInventoryText("location-inventory.stockReportAlreadySent")
          : locationInventoryText("location-inventory.stockSentToWhatsapp"),
        description: locationInventoryText(
          result.duplicate ? "location-inventory.alreadySentReport" : "location-inventory.sentReport",
          {
            items: locationInventoryText("location-inventory.itemsPhrase", { count: result.itemCount ?? 0 }),
            pages: result.pageCount
              ? ` ${locationInventoryText("location-inventory.inPdfPages", { count: Number(result.pageCount), pageCount: result.pageCount })}`
              : "",
            cost: locationInventoryText(
              includeCost ? "location-inventory.withCost3" : "location-inventory.withoutCost2"
            ),
          }
        ),
      });
    } catch (error) {
      toast({
        title: locationInventoryText("location-inventory.whatsappSendFailed"),
        description:
          getErrorDetails(error).optionalMessage || locationInventoryText("location-inventory.couldNotSendThe"),
        variant: "destructive",
      });
    } finally {
      sendLockRef.current = false;
      setSendMode(null);
      await queryClient.invalidateQueries({
        queryKey: [API.locations.list.path, selectedLocation.id, "whatsapp-deliveries"],
      });
    }
  };

  const whatsappButtonTitle = !selectedLocation
    ? t("location-inventory.openALocationTo")
    : !selectedLocation.whatsappGroupChatId
      ? t("location-inventory.linkAWhatsappGroup")
      : !selectedLocation.whatsappStockReportsEnabled
        ? t("location-inventory.enableWhatsappStockReports")
        : t("location-inventory.sendStockTo", {
            whatsappGroupName: selectedLocation.whatsappGroupName || t("location-inventory.theLinkedWhatsappGroup"),
          });

  const overviewStats = [
    {
      id: "locations",
      label: t("location-inventory.locations"),
      value: locationsCount,
      icon: MapPin,
      tone: "border-violet-200/80 bg-violet-50/90 text-violet-700 dark:border-violet-400/35 dark:bg-violet-500/15 dark:text-violet-100",
      iconTone: "bg-violet-100 text-violet-700 dark:bg-violet-600/40 dark:text-violet-100",
    },
    {
      id: "negative",
      label: t("location-inventory.negativeStock2"),
      value: negativeCount,
      icon: AlertCircle,
      tone: "border-rose-200/80 bg-rose-50/80 text-destructive-soft-foreground dark:border-rose-400/30 dark:bg-rose-500/10",
      iconTone: "bg-destructive-soft text-destructive-soft-foreground",
    },
    {
      id: "linked",
      label: t("location-inventory.whatsappLinked"),
      value: linkedGroupsCount,
      icon: Link2,
      tone: "border-amber-200/80 bg-amber-50/80 text-warning-soft-foreground dark:border-amber-400/30 dark:bg-amber-500/10",
      iconTone: "bg-warning-soft text-warning-soft-foreground",
    },
    {
      id: "reports",
      label: t("location-inventory.reportsEnabled"),
      value: activeReportsCount,
      icon: RadioTower,
      tone: "border-sky-200/80 bg-sky-50/80 text-sky-700 dark:border-sky-400/30 dark:bg-sky-500/10 dark:text-sky-100",
      iconTone: "bg-sky-100 text-sky-700 dark:bg-sky-600/30 dark:text-sky-100",
    },
  ];
  return {
    selectedLocation,
    recordChanges,
    sendMode,
    companyId,
    canManageWhatsapp,
    canSendWithCost,
    whatsappReady,
    handleSendStock,
    whatsappButtonTitle,
    overviewStats,
  };
}

/** Whether this user may manage the WhatsApp stock report, and whether it may show cost. */
function useWhatsappReportAccess(posUser: LocationInventoryHeaderProps["posUser"], companyId: number | undefined) {
  const { data: whatsappCapability } = useQuery<{ canManage: boolean }>({
    queryKey: companyId ? ["/api/location-inventory/whatsapp/capability", companyId] : [],
    queryFn: async () => {
      const response = await fetch("/api/location-inventory/whatsapp/capability", { credentials: "include" });
      if (!response.ok) return { canManage: false };
      return response.json();
    },
    enabled: !posUser && !!companyId,
    staleTime: 5 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const canManageWhatsapp = !posUser && whatsappCapability?.canManage === true;

  const { data: costCapability } = useQuery<{ canSendWithCost: boolean }>({
    queryKey: companyId ? ["/api/location-inventory/whatsapp/cost-capability", companyId] : [],
    queryFn: async () => {
      const response = await fetch("/api/location-inventory/whatsapp/cost-capability", { credentials: "include" });
      if (!response.ok) return { canSendWithCost: false };
      return response.json();
    },
    enabled: canManageWhatsapp && !!companyId,
    staleTime: 5 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const canSendWithCost = costCapability?.canSendWithCost === true;
  return { canManageWhatsapp, canSendWithCost };
}
