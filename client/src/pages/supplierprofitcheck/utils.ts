/**
 * Pure helpers and lookup tables for the SupplierProfitCheck page.
 *
 * Extracted from SupplierProfitCheck.tsx during the Phase 4 god-file split.
 */

import type { ColVisibility } from "./types";
import { formatNumber } from "@/lib/format/numbers";
import { supplierprofitcheckText } from "@/i18n/catalog/supplierprofitcheck";

export // ─── Column definitions ───────────────────────────────────────────────────────
const ALL_COLUMNS = [
  {
    key: "code",
    get label() {
      return supplierprofitcheckText("supplierprofitcheck.code");
    },
    default: true,
  },
  {
    key: "name",
    get label() {
      return supplierprofitcheckText("supplierprofitcheck.name");
    },
    default: true,
  },
  {
    key: "salesQty",
    get label() {
      return supplierprofitcheckText("supplierprofitcheck.salesQty");
    },
    default: true,
  },
  {
    key: "avgSell",
    get label() {
      return supplierprofitcheckText("supplierprofitcheck.avgSell");
    },
    default: true,
  },
  {
    key: "dubaiPrice",
    get label() {
      return supplierprofitcheckText("supplierprofitcheck.dubaiPrice");
    },
    default: true,
  },
  {
    key: "extraPerBale",
    get label() {
      return supplierprofitcheckText("supplierprofitcheck.extraBale");
    },
    default: true,
  },
  {
    key: "landingCost",
    get label() {
      return supplierprofitcheckText("supplierprofitcheck.landingCost");
    },
    default: true,
  },
  {
    key: "costProfit",
    get label() {
      return supplierprofitcheckText("supplierprofitcheck.costProfit");
    },
    default: true,
  },
  {
    key: "status",
    get label() {
      return supplierprofitcheckText("supplierprofitcheck.status");
    },
    default: true,
  },
  {
    key: "qtyToOrder",
    get label() {
      return supplierprofitcheckText("supplierprofitcheck.qtyToOrder");
    },
    default: true,
  },
  {
    key: "inventoryAvgCost",
    get label() {
      return supplierprofitcheckText("supplierprofitcheck.inventoryAvgCost");
    },
    default: false,
  },
  {
    key: "hassanPrice",
    get label() {
      return supplierprofitcheckText("supplierprofitcheck.hassanPrice");
    },
    default: false,
  },
  {
    key: "hassanProfit",
    get label() {
      return supplierprofitcheckText("supplierprofitcheck.hassanProfit");
    },
    default: false,
  },
  {
    key: "currentStock",
    get label() {
      return supplierprofitcheckText("supplierprofitcheck.currentStock");
    },
    default: false,
  },
] as const;

export const DEFAULT_COL_VISIBILITY: ColVisibility = Object.fromEntries(
  ALL_COLUMNS.map((c) => [c.key, c.default])
) as ColVisibility;

export const STORAGE_KEY_COLS = "spc_col_visibility_v2";

export function loadColVisibility(): ColVisibility {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_COLS);
    if (saved) return { ...DEFAULT_COL_VISIBILITY, ...JSON.parse(saved) };
  } catch {
    // Storage is unavailable in private mode and can throw on quota; the value is a convenience, not state we need.
  }
  return { ...DEFAULT_COL_VISIBILITY };
}

// ─── Status options ───────────────────────────────────────────────────────────

export // ─── Status options ───────────────────────────────────────────────────────────
const STATUS_OPTIONS = [
  {
    value: "gaining",
    get label() {
      return supplierprofitcheckText("supplierprofitcheck.gaining");
    },
    dot: "bg-emerald-500",
  },
  {
    value: "losing",
    get label() {
      return supplierprofitcheckText("supplierprofitcheck.losing");
    },
    dot: "bg-destructive",
  },
  {
    value: "break_even",
    get label() {
      return supplierprofitcheckText("supplierprofitcheck.breakEven");
    },
    dot: "bg-blue-500",
  },
  {
    value: "no_sales_data",
    get label() {
      return supplierprofitcheckText("supplierprofitcheck.noData2");
    },
    dot: "bg-amber-500",
  },
  {
    value: "missing_po",
    get label() {
      return supplierprofitcheckText("supplierprofitcheck.missingPoPrice");
    },
    dot: "bg-orange-500",
  },
];

// ─── Interfaces ───────────────────────────────────────────────────────────────

export // ─── Helpers ─────────────────────────────────────────────────────────────────
function fmt(n: number | null | undefined, decimals = 2): string {
  if (n == null) return "-";
  return formatNumber(n, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function isSupplierProfitQueryEnabled(
  supplierId: string,
  sourceType: "all" | "proforma" | "otw_containers",
  proformaId: string,
  otwContainerIds: readonly number[]
): boolean {
  return (
    Boolean(supplierId) &&
    (sourceType === "all" ||
      (sourceType === "proforma" && Boolean(proformaId)) ||
      (sourceType === "otw_containers" && otwContainerIds.length > 0))
  );
}
