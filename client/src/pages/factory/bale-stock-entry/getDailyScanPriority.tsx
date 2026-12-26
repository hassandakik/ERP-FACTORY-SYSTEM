// Extracted from ./DailyScan.tsx to keep that module under the source-size cap.
import { Badge } from "@/components/ui/badge";
import type { DayBale } from "./DailyScanTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export interface SavedScan {
  id: number;
  scan_date: string;
  reference_number: string;
  scanned_at: string;
}

export function StatusBadge({
  status,
  isInLoadingOrder,
  isDeleted,
}: {
  status: string;
  isInLoadingOrder: boolean;
  isDeleted: boolean;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  if (isDeleted)
    return (
      <Badge className="daily-scan-status bg-destructive text-white border-0">{t("factory-production.deleted")}</Badge>
    );
  const s = (status || "").toUpperCase();
  if (isInLoadingOrder || s === "LOADING" || s === "LOADED")
    return (
      <Badge variant="warning" className="daily-scan-status border-0">
        {t("factory-production.pendingLoading")}
      </Badge>
    );
  if (s === "IN_STOCK")
    return (
      <Badge variant="success" className="daily-scan-status border-0">
        {t("factory-production.inStock")}
      </Badge>
    );
  if (s === "SOLD")
    return (
      <Badge className="daily-scan-status bg-destructive text-white border-0">{t("factory-production.sold")}</Badge>
    );
  if (s === "RESERVED_FOR_ORDER")
    return <Badge className="daily-scan-status border-0">{t("factory-production.reserved")}</Badge>;
  return <Badge variant="outline">{status || "—"}</Badge>;
}

export interface ScanFeedback {
  type: "success" | "error" | "warn";
  refCode: string;
  productName?: string | null;
  articleCode?: string | null;
  message: string;
}

function getDailyScanPriority(bale: DayBale): number {
  if (bale.is_deleted) return 2;

  const status = (bale.status || "").toUpperCase();

  // Match the visible status badge: a bale already tied to a loading is no
  // longer an "In Stock" priority row even if its underlying bale status is
  // still IN_STOCK (V5 loading flow keeps that status until finalization).
  if (
    bale.is_in_loading_order ||
    status === "LOADING" ||
    status === "LOADED" ||
    status === "PENDING" ||
    status === "PENDING_LOADING" ||
    status === "SOLD" ||
    status === "DISPATCHED"
  ) {
    return 2;
  }

  if (status === "IN_STOCK") return 0;
  return 1;
}

export function prioritizeDailyScanBales(bales: DayBale[]): DayBale[] {
  return bales
    .map((bale, index) => ({ bale, index }))
    .sort((a, b) => getDailyScanPriority(a.bale) - getDailyScanPriority(b.bale) || a.index - b.index)
    .map(({ bale }) => bale);
}

export interface DailyScanView {
  dayBales: DayBale[];
  baleByReference: Map<string, DayBale>;
  scannedRefMap: Map<string, { id: number; scanned_at: string }>;
  unscanned: DayBale[];
  scanned: DayBale[];
  totalKg: number;
  scannedKg: number;
}

const EMPTY_DAY: DayBale[] = [];

/** Every list, lookup and total the Daily Scan page shows for one day's response. */
export function deriveDailyScanView(data: DayBale[] | undefined): DailyScanView {
  const dayBales = data ?? EMPTY_DAY;
  const baleByReference = new Map<string, DayBale>();
  const scannedRefMap = new Map<string, { id: number; scanned_at: string }>();
  const unscannedRows: DayBale[] = [];
  const scannedRows: DayBale[] = [];
  let totalKg = 0;
  for (const bale of dayBales) {
    // First match wins, as Array.prototype.find did before.
    if (!baleByReference.has(bale.reference_number)) baleByReference.set(bale.reference_number, bale);
    if (bale.scan_id != null && bale.scanned_at) {
      scannedRefMap.set(bale.reference_number, { id: bale.scan_id, scanned_at: bale.scanned_at });
    }
    (bale.scan_id == null ? unscannedRows : scannedRows).push(bale);
    totalKg += parseFloat(bale.weight_kg || "0");
  }
  const scanned = prioritizeDailyScanBales(scannedRows);
  // Summed in the displayed order, exactly as the previous reduce over `scanned`.
  const scannedKg = scanned.reduce((s, b) => s + parseFloat(b.weight_kg || "0"), 0);
  return {
    dayBales,
    baleByReference,
    scannedRefMap,
    unscanned: prioritizeDailyScanBales(unscannedRows),
    scanned,
    totalKg,
    scannedKg,
  };
}
