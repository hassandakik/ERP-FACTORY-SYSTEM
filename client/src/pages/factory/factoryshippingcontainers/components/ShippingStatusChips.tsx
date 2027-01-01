import { CheckCircle2, CircleAlert, ClipboardCheck, FileX2, PackageCheck, Ship, Truck } from "lucide-react";
import type { ReactNode } from "react";
import type { DisplayRow } from "../types";
import { isShippingEtaOverdue } from "./ShippingDashboardOverview";
import type { DocsFilter } from "./FilterPanel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

export type ShippingQuickMode = "all" | "overdue" | "arrived";
export type ShippingQuickSelection =
  "all" | "LOADING" | "VERIFIED" | "FINALIZED" | "overdue" | "arrived" | "missing" | "has";

const STATUS_CHIPS = ["LOADING", "VERIFIED", "FINALIZED"] as const;

/** Which single chip reads as pressed; the quick modes win over documents, documents over status. */
function activeSelection(
  filterStatus: string,
  filterDocs: DocsFilter,
  quickMode: ShippingQuickMode
): ShippingQuickSelection {
  if (quickMode === "overdue" || quickMode === "arrived") return quickMode;
  if (filterDocs === "missing" || filterDocs === "has") return filterDocs;
  return STATUS_CHIPS.find((status) => status === filterStatus) ?? "all";
}

export function ShippingStatusChips({
  rows,
  today,
  filterStatus,
  filterDocs,
  quickMode,
  onSelect,
}: {
  rows: DisplayRow[];
  today: string;
  filterStatus: string;
  filterDocs: DocsFilter;
  quickMode: ShippingQuickMode;
  onSelect: (selection: ShippingQuickSelection) => void;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const selected = activeSelection(filterStatus, filterDocs, quickMode);

  const items: Array<{
    id: ShippingQuickSelection;
    label: string;
    count: number;
    icon: ReactNode;
    active: string;
    idle: string;
  }> = [
    {
      id: "all",
      label: t("factory-loading.all2"),
      count: rows.length,
      icon: <Ship className="h-3.5 w-3.5" />,
      active: "border-brand bg-brand text-white",
      idle: "border-brand/30 text-brand-soft-foreground",
    },
    {
      id: "LOADING",
      label: t("factory-loading.loading2"),
      count: rows.filter((r) => r.status === "LOADING").length,
      icon: <Truck className="h-3.5 w-3.5" />,
      active: "border-brand bg-brand text-white",
      idle: "border-brand/30 text-brand-soft-foreground",
    },
    {
      id: "VERIFIED",
      label: t("factory-loading.verified"),
      count: rows.filter((r) => r.status === "VERIFIED" || r.status === "PENDING_VERIFICATION").length,
      icon: <ClipboardCheck className="h-3.5 w-3.5" />,
      active: "border-brand bg-brand text-white",
      idle: "border-brand/30 text-brand-soft-foreground",
    },
    {
      id: "FINALIZED",
      label: t("factory-loading.finalized"),
      count: rows.filter((r) => r.status === "FINALIZED").length,
      icon: <PackageCheck className="h-3.5 w-3.5" />,
      active: "border-success bg-success-strong text-white",
      idle: "border-success-soft-border text-success-soft-foreground",
    },
    {
      id: "arrived",
      label: t("factory-loading.arrived"),
      count: rows.filter((r) => Boolean(r.containerArrivedDate)).length,
      icon: <CheckCircle2 className="h-3.5 w-3.5" />,
      active: "border-tone-teal bg-tone-teal text-white",
      idle: "border-tone-teal/30 text-tone-teal-ink",
    },
    {
      id: "overdue",
      label: t("factory-loading.overdue"),
      count: rows.filter((r) => isShippingEtaOverdue(r, today)).length,
      icon: <CircleAlert className="h-3.5 w-3.5" />,
      active: "border-destructive bg-destructive text-white",
      idle: "border-destructive-soft-border text-destructive-soft-foreground",
    },
    {
      id: "has",
      label: t("factory-loading.withDocs"),
      count: rows.filter((r) => r.documentCount > 0).length,
      icon: <ClipboardCheck className="h-3.5 w-3.5" />,
      active: "border-success bg-success-strong text-white",
      idle: "border-success-soft-border text-success-soft-foreground",
    },
    {
      id: "missing",
      label: t("factory-loading.noDocuments"),
      count: rows.filter((r) => r.documentCount === 0).length,
      icon: <FileX2 className="h-3.5 w-3.5" />,
      active: "border-warning bg-warning-strong text-white",
      idle: "border-warning-soft-border text-warning-soft-foreground",
    },
  ];
  return (
    <nav className="flex min-w-0 flex-wrap items-center gap-2" aria-label={t("factory-loading.shippingQuickFilters")}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onSelect(item.id)}
          aria-pressed={selected === item.id}
          data-testid={"shipping-chip-" + item.id}
          className={
            "inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-semibold transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
            (selected === item.id ? item.active : "bg-card " + item.idle)
          }
        >
          {item.icon}
          {item.label}
          <span
            className={
              selected === item.id
                ? "rounded-md bg-white/20 px-1.5 py-0.5 tabular-nums"
                : "rounded-md bg-muted px-1.5 py-0.5 text-foreground/75 tabular-nums"
            }
          >
            {item.count}
          </span>
        </button>
      ))}
    </nav>
  );
}
