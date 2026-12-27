import { codeLabel } from "@/components/CodeLabel";
import { labelSet } from "@/i18n/labelSet";
/**
 * Pure helpers and lookup tables for the FactoryShippingContainers page.
 *
 * Extracted from FactoryShippingContainers.tsx during the Phase 4 god-file split.
 */

import type { ShippingColId } from "./types";
import { StatusBadge } from "@/components/StatusBadge";
import { factoryLoadingText } from "@/i18n/catalog/factory-loading";

export const LIST_KEY = "/api/factory/shipping-container-rows";

// ─── Status helpers ────────────────────────────────────────────────────────────

export const STATUS_LABEL: Record<string, string> = labelSet(
  {
    LOADING: "factory-loading.loading2",
    PENDING_VERIFICATION: "factory-loading.verified",
    VERIFIED: "factory-loading.verified",
    FINALIZED: "factory-loading.finalized",
    DRAFT: "factory-loading.draft",
    CANCELLED: "factory-loading.cancelled",
  },
  factoryLoadingText
);

export function statusLabel(s: string) {
  return STATUS_LABEL[s] ?? codeLabel(s);
}

/** StatusBadge kind for a shipping row; pending verification reads (and is coloured) as Verified. */
export function shippingStatusKind(s: string) {
  return s === "PENDING_VERIFICATION" ? "VERIFIED" : s;
}

/** The status pill of a shipping row, on the shared StatusBadge. */
export function ShippingStatusBadge({ status }: { status: string }) {
  return (
    <StatusBadge
      status={shippingStatusKind(status)}
      label={statusLabel(status)}
      showIcon={false}
      className="shipping-status whitespace-nowrap cursor-pointer"
    />
  );
}

export const STATUS_ORDER: Record<string, number> = {
  LOADING: 0,
  PENDING_VERIFICATION: 1,
  VERIFIED: 2,
  FINALIZED: 3,
  DRAFT: 4,
  CANCELLED: 5,
};

// ─── Column visibility config ──────────────────────────────────────────────────

export // ─── Column visibility config ──────────────────────────────────────────────────
const SHIPPING_COLS = [
  {
    id: "orderDate",
    get label() {
      return factoryLoadingText("factory-loading.orderDate");
    },
  },
  {
    id: "invoiceNumber",
    get label() {
      return factoryLoadingText("factory-loading.invoice2");
    },
  },
  {
    id: "clientName",
    get label() {
      return factoryLoadingText("factory-loading.client");
    },
  },
  {
    id: "status",
    get label() {
      return factoryLoadingText("factory-loading.status");
    },
  },
  {
    id: "containerNumber",
    get label() {
      return factoryLoadingText("factory-loading.container3");
    },
  },
  {
    id: "destination",
    get label() {
      return factoryLoadingText("factory-loading.destination");
    },
  },
  { id: "eta", label: "ETA" },
  {
    id: "arrived",
    get label() {
      return factoryLoadingText("factory-loading.arrived");
    },
  },
  {
    id: "finalized",
    get label() {
      return factoryLoadingText("factory-loading.finalized");
    },
  },
  {
    id: "shippingCo",
    get label() {
      return factoryLoadingText("factory-loading.shippingCo");
    },
  },
  {
    id: "documents",
    get label() {
      return factoryLoadingText("factory-loading.documents2");
    },
  },
  {
    id: "containerCost",
    get label() {
      return factoryLoadingText("factory-loading.containerCost");
    },
  },
  {
    id: "ciNumber",
    get label() {
      return factoryLoadingText("factory-loading.ciNo");
    },
  },
  {
    id: "note",
    get label() {
      return factoryLoadingText("factory-loading.note");
    },
  },
  {
    id: "anything",
    get label() {
      return factoryLoadingText("factory-loading.anything");
    },
  },
  {
    id: "whatsapp",
    get label() {
      return factoryLoadingText("factory-loading.whatsapp");
    },
  },
  {
    id: "done",
    get label() {
      return factoryLoadingText("factory-loading.done");
    },
  },
] as const;

export const DEFAULT_COL_VIS: Record<ShippingColId, boolean> = Object.fromEntries(
  SHIPPING_COLS.map((c) => [c.id, true])
) as Record<ShippingColId, boolean>;

// ─── Sticky column helpers ─────────────────────────────────────────────────────

export // ─── Sticky column helpers ─────────────────────────────────────────────────────
const stickyHeadBase = "sticky z-20 bg-background border-e border-border/50 text-xs";

export const stickyCellBase = "sticky z-10 bg-background border-e border-border/50";

export const INV_LEFT = 0;

export const CLI_LEFT = 130;

export const CTR_LEFT = 130 + 144; // 274

// ─── Document count indicator ──────────────────────────────────────────────────

export const AVAIL_KEY = "/api/factory/shipping-availability";

/** Today's date in the browser's local time zone as YYYY-MM-DD. */
export function localIsoDate(): string {
  const date = new Date();
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
