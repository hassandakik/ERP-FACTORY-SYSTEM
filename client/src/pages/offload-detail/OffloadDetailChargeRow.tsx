import { formatDate } from "@/lib/format";
import { useCompactDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
// Extracted from ./OffloadDetail.tsx to keep that module under the source-size cap.
import { Zap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offloadDetailCatalog } from "@/i18n/catalog/offload-detail";

export function formatDisplayDate(date: Date) {
  return formatDate(date);
}

export interface OffloadItem {
  id: number;
  stockItemId: number;
  stockItemName: string | null;
  stockItemCode: string | null;
  quantity: string;
  rate: string;
  totalValue: string;
  returnedQty?: string;
  netQty?: string;
}

interface PoCharges {
  freight: number;
  surcharge: number;
  fumigation: number;
  documentCharges: number;
  discount: number;
  otherCharges: number;
  total: number;
}

interface AdditionalCharge {
  id: number;
  chargeType: string;
  amount: string;
}

interface LiveCharges {
  duties: number;
  officeCharges: number;
  transportFees: number;
  transferCharges: number;
  additionalCharges: number;
  totalOffloadCharges: number;
  totalAllCharges: number;
  additionalCostPerBale: number;
  hasVouchers: boolean;
  localRows?: AdditionalCharge[];
}

export interface OffloadDetailData {
  id: number;
  containerId: number;
  containerNumber: string;
  locationId: number;
  locationName: string | null;
  duties: string;
  officeCharges: string;
  transferCharges: string;
  transportFees: string;
  totalCharges: string;
  totalBales: string;
  netTotalBales?: string;
  additionalCostPerBale: string;
  offloadedAt: string;
  containerChargesTotal: string;
  optional: boolean;
  goldenCoastOffload?: boolean;
  postedLandedValue?: string;
  linkedReceipt?: boolean;
  linkedTradeId?: number;
  linkedDestinationPoId?: number | null;
  linkedTradeVersion?: number;
  linkedPartialReturnAvailable?: boolean;
  linkedReceiptHistoricalAmendmentAvailable?: boolean;
  linkedPartialReturn?: {
    revisionId: number;
    reference?: string;
    documentReference: string;
    totalCredit: string;
    netLandedCost: string;
    documentCharges: string;
    inventoryRelief: string;
    rows: { receiptItemId: number; reference: string; quantity: string }[];
  };
  receiptJournalId?: number | null;
  linkedReceiptLifecycleVersion?: number;
  linkedReceiptCorrectionAvailable?: boolean;
  linkedReceiptGitDateOnlyAvailable?: boolean;
  linkedReceiptHoldAvailable?: boolean;
  linkedReceiptHold?: boolean;
  linkedReceiptPeriodic?: boolean;
  linkedReceiptReverseAvailable?: boolean;
  linkedReceiptStockSuspended?: boolean;
  liveLandedValue?: string | null;
  companyId: number;
  items: OffloadItem[];
  poCharges: PoCharges;
  additionalCharges: AdditionalCharge[];
  liveCharges?: LiveCharges;
  managementCostDelta?: string;
  managementCostCorrection?: {
    charges: { id: number; number: string; amount: string; revision: number }[];
    stock: {
      stockItemId: number;
      code: string;
      name: string;
      received: string;
      locationId: number | null;
      locationName: string | null;
      available: string | null;
    }[];
    history: unknown[];
  } | null;
}

function LiveBadge({ original, live }: { original: number; live: number }) {
  const { t, tNode } = useModuleTranslation(offloadDetailCatalog);
  const formatAmount = useCompactDisplayUsdFormatter();
  const changed = Math.abs(live - original) >= 0.01;
  if (!changed) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant="warning" className="gap-1 ms-2 text-[11px] px-1 py-0">
          <Zap className="w-2.5 h-2.5" />
          {t("offload-detail.updated")}
        </Badge>
      </TooltipTrigger>
      <TooltipContent>
        <p>{tNode("offload-detail.originalAtOffload", { original: formatAmount(original) })}</p>
        <p>{tNode("offload-detail.currentVoucher", { live: formatAmount(live) })}</p>
      </TooltipContent>
    </Tooltip>
  );
}

export function ChargeRow({
  label,
  original,
  live,
  isSubtotal = false,
  isNegative = false,
  indent = false,
}: {
  label: string;
  original: number;
  live?: number;
  isSubtotal?: boolean;
  isNegative?: boolean;
  indent?: boolean;
}) {
  const formatAmount = useCompactDisplayUsdFormatter();
  const displayValue = live !== undefined ? live : original;
  if (displayValue === 0 && (live === undefined || live === 0)) return null;
  return (
    <tr className={isSubtotal ? "border-t bg-muted/20 font-medium" : "border-b"}>
      <td className={`p-3 ${indent ? "ps-5" : ""} flex items-center gap-1`}>
        {label}
        {live !== undefined && <LiveBadge original={original} live={live} />}
      </td>
      <td className={`p-3 text-end font-mono ${isNegative ? "text-destructive-soft-foreground" : ""}`}>
        {isNegative ? `-${formatAmount(displayValue)}` : formatAmount(displayValue)}
      </td>
    </tr>
  );
}
