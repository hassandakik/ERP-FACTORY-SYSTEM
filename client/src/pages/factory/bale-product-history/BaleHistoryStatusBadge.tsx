import { codeLabel } from "@/components/CodeLabel";
import { Badge } from "@/components/ui/badge";
import type { BaleItem } from "./types";
import { statusPillClass, tonePillClass } from "@/lib/statusColors";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

// Use the same display status in filters, desktop tables, and mobile cards.
// An in-stock bale currently assigned to loading must be shown as Loading.
export function getBaleHistoryDisplayStatus(bale: BaleItem): string {
  if (bale.status === "IN_STOCK" && bale.isInLoadingOrder) return "LOADING";
  if (bale.status === "REMOVED") return "DELETED";
  return bale.status;
}

const statusAppearance: Record<string, { label: string; className: string }> = {
  IN_STOCK: {
    get label() {
      return factoryProductionText("factory-production.inStock");
    },
    className: statusPillClass("success"),
  },
  LOADING: {
    get label() {
      return factoryProductionText("factory-production.loading2");
    },
    className: statusPillClass("warning"),
  },
  SOLD: {
    get label() {
      return factoryProductionText("factory-production.sold");
    },
    className: tonePillClass("blue"),
  },
  RESERVED_FOR_ORDER: {
    get label() {
      return factoryProductionText("factory-production.reservedForOrder");
    },
    className: statusPillClass("accent"),
  },
  DISPATCHED: {
    get label() {
      return factoryProductionText("factory-production.dispatched");
    },
    className: tonePillClass("cyan"),
  },
  DELETED: {
    get label() {
      return factoryProductionText("factory-production.deleted");
    },
    className: statusPillClass("danger"),
  },
};

/** The badge's text, also used by the Excel export. */
export function getBaleHistoryStatusLabel(bale: BaleItem): string {
  const status = getBaleHistoryDisplayStatus(bale);
  return statusAppearance[status]?.label ?? codeLabel(status);
}

export function BaleHistoryStatusBadge({ bale }: { bale: BaleItem }) {
  const status = getBaleHistoryDisplayStatus(bale);
  const appearance = statusAppearance[status];

  return (
    <Badge
      variant="outline"
      className={`w-fit text-[11px] px-1.5 py-0.5 font-medium no-default-active-elevate ${appearance?.className ?? ""}`}
    >
      {getBaleHistoryStatusLabel(bale)}
    </Badge>
  );
}
