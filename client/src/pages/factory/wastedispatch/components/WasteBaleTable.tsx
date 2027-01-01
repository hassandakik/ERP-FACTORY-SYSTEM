// The waste bales by product. A product opens to show its bales, and both can be ticked for dispatch.
import { ChevronDown, ChevronRight, Loader2 } from "lucide-react";
import { formatFixed } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { baleMatchesSearch } from "../optimizedData";
import { WasteDispatchViewingAmount } from "../WasteDispatchViewingAmount";
import type { WasteBale } from "../optimizedTypes";
import type { useWasteDispatchModel } from "../useWasteDispatchModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export type WasteDispatchModel = ReturnType<typeof useWasteDispatchModel>;
type WasteGroup = WasteDispatchModel["groups"][number];

interface GroupLine {
  kind: "group";
  group: WasteGroup;
  isExpanded: boolean;
  selectedInGroup: number;
  checked: boolean | "indeterminate";
}
type Line = GroupLine | { kind: "bale"; bale: WasteBale };

const lineClass = (groupClass: string, baleClass: string) => (line: Line) =>
  cn("px-3 sm:px-3", line.kind === "group" ? `py-2 sm:py-2 ${groupClass}` : `py-1.5 sm:py-1.5 ${baleClass}`);

function groupLine(model: WasteDispatchModel, group: WasteGroup): GroupLine {
  const selectedInGroup = model.selectedBales.filter(
    (bale) => bale.productId === group.productId && baleMatchesSearch(bale, model.debouncedSearch)
  ).length;
  const allSelected = group.baleCount > 0 && selectedInGroup === group.baleCount;
  return {
    kind: "group",
    group,
    isExpanded: model.expandedGroups.has(group.productId),
    selectedInGroup,
    checked: allSelected ? true : selectedInGroup > 0 ? "indeterminate" : false,
  };
}

function wasteLines(model: WasteDispatchModel): Line[] {
  return model.groups.flatMap((group): Line[] => {
    const line = groupLine(model, group);
    const detail = model.groupQueryById.get(group.productId);
    const bales = line.isExpanded && !detail?.isLoading ? ((detail?.data as WasteBale[] | undefined) ?? []) : [];
    return [line, ...bales.map((bale): Line => ({ kind: "bale", bale }))];
  });
}

export function WasteBaleTable({ model }: { model: WasteDispatchModel }) {
  const { selected, toggleExpandGroup, toggleBale, groupQueryById } = model;
  const rowClass = (line: Line) => {
    if (line.kind === "bale") {
      return `cursor-pointer text-xs ${selected.has(line.bale.id) ? "bg-primary/10" : "bg-muted/80 hover:bg-primary/10"}`;
    }
    if (line.checked === true) return "cursor-pointer bg-primary/10";
    return line.checked ? "cursor-pointer bg-primary/5" : "cursor-pointer hover:bg-primary/5";
  };
  return (
    <DataTable
      columns={useWasteBaleColumns(model)}
      rows={wasteLines(model)}
      rowKey={(line) => (line.kind === "group" ? `product-${line.group.productId}` : line.bale.id)}
      rowProps={(line) =>
        line.kind === "group"
          ? { className: rowClass(line), onClick: () => toggleExpandGroup(line.group.productId) }
          : {
              className: rowClass(line),
              onClick: () => toggleBale(line.bale),
              "data-testid": `row-bale-${line.bale.id}`,
            }
      }
      renderRowDetail={(line) =>
        line.kind === "group" && line.isExpanded ? groupBalesStatus(groupQueryById.get(line.group.productId)) : null
      }
      virtualize={false}
      wrapperClassName="rounded-xl"
      className="text-foreground"
    />
  );
}

const FOOTER_CLASS = "px-3 py-2 text-xs";

function useWasteBaleColumns(model: WasteDispatchModel): DataTableColumn<Line>[] {
  const { t, tNode } = useModuleTranslation(factoryRawCatalog);
  const { selected, toggleGroupSelection, toggleBale, summaryPagination } = model;
  const totalProducts = summaryPagination.total;
  return [
    {
      id: "select",
      header: "",
      label: t("factory-raw.select"),
      phone: "actions",
      headerClassName: "w-8 px-3 py-2",
      className: lineClass("", "ps-5 sm:ps-5"),
      cellProps: () => ({ onClick: (event) => event.stopPropagation() }),
      cell: (line) =>
        line.kind === "group" ? (
          <Checkbox
            checked={line.checked}
            onCheckedChange={() => void toggleGroupSelection(line.group)}
            aria-label={t("factory-raw.select6", { productName: String(line.group.productName) })}
            data-testid={`checkbox-group-${line.group.productId}`}
          />
        ) : (
          <Checkbox
            checked={selected.has(line.bale.id)}
            onCheckedChange={() => toggleBale(line.bale)}
            aria-label={t("factory-raw.select5", { referenceNumber: String(line.bale.referenceNumber) })}
          />
        ),
    },
    {
      id: "product",
      header: t("factory-raw.product"),
      phone: "title",
      headerClassName: "px-3 py-2 text-xs",
      className: lineClass("", "ps-8 sm:ps-8"),
      cell: (line) => (line.kind === "group" ? <GroupName line={line} /> : <BaleName bale={line.bale} />),
      footer: tNode("factory-raw.totalProducts", { count: Number(totalProducts), totalProducts }),
      footerClassName: FOOTER_CLASS,
    },
    {
      id: "category",
      header: t("factory-raw.category"),
      headerClassName: "px-3 py-2 text-xs",
      className: lineClass("", ""),
      cell: (line) => (line.kind === "group" ? <GroupCategory group={line.group} /> : ""),
    },
    ...useWasteAmountColumns(model.summaryTotals),
  ];
}

function useWasteAmountColumns(summaryTotals: WasteDispatchModel["summaryTotals"]): DataTableColumn<Line>[] {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return [
    {
      id: "bales",
      header: t("factory-raw.bales"),
      align: "end",
      headerClassName: "px-3 py-2 text-xs",
      className: lineClass("text-sm", ""),
      cell: (line) => (line.kind === "group" ? line.group.baleCount : 1),
      footer: summaryTotals.bales,
      footerClassName: FOOTER_CLASS,
    },
    {
      id: "weight",
      header: t("factory-raw.weightKg"),
      align: "end",
      headerClassName: "px-3 py-2 text-xs",
      className: lineClass("text-sm", ""),
      cell: (line) => formatFixed(line.kind === "group" ? line.group.totalWeight : line.bale.weightKg, 1),
      footer: formatFixed(summaryTotals.weight, 1),
      footerClassName: FOOTER_CLASS,
    },
    {
      id: "avgRate",
      header: t("factory-raw.avgRate"),
      align: "end",
      headerClassName: "px-3 py-2 text-xs",
      className: lineClass("text-xs text-muted-foreground", "text-muted-foreground"),
      cell: (line) => (
        <WasteDispatchViewingAmount
          value={line.kind === "group" ? line.group.avgRate : line.bale.totalCost}
          positiveOnly
        />
      ),
      footer:
        summaryTotals.bales > 0 ? (
          <WasteDispatchViewingAmount value={summaryTotals.cost / summaryTotals.bales} positiveOnly />
        ) : (
          "—"
        ),
      footerClassName: `${FOOTER_CLASS} text-muted-foreground`,
    },
    {
      id: "totalCost",
      header: t("factory-raw.totalCost"),
      align: "end",
      headerClassName: "px-3 py-2 text-xs",
      className: lineClass("text-sm font-medium", ""),
      cell: (line) => (
        <WasteDispatchViewingAmount
          value={line.kind === "group" ? line.group.totalCost : line.bale.totalCost}
          positiveOnly
        />
      ),
      footer: <WasteDispatchViewingAmount value={summaryTotals.cost} positiveOnly />,
      footerClassName: FOOTER_CLASS,
    },
  ];
}

/** Why an open product shows no bales yet: they are loading, or could not be loaded. */
function groupBalesStatus(query: { isLoading: boolean; isError: boolean } | undefined) {
  if (query?.isLoading) return <Loader2 className="mx-auto my-3 h-4 w-4 animate-spin" />;
  return query?.isError ? <BalesFailed /> : null;
}

function BalesFailed() {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return <p className="py-2 text-center text-xs text-destructive">{t("factory-raw.couldNotLoadBale")}</p>;
}

function GroupName({ line }: { line: GroupLine }) {
  const { tNode } = useModuleTranslation(factoryRawCatalog);
  return (
    <div className="flex items-center gap-2">
      {line.isExpanded ? (
        <ChevronDown className="h-3.5 w-3.5" />
      ) : (
        <ChevronRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
      )}
      <span className="text-sm font-semibold tracking-tight">{line.group.productName}</span>
      {line.selectedInGroup > 0 && (
        <Badge variant="outline" className="text-xs">
          {tNode("factory-raw.selected2", { selectedInGroup: line.selectedInGroup })}
        </Badge>
      )}
    </div>
  );
}

function BaleName({ bale }: { bale: WasteBale }) {
  return (
    <div className="flex items-center gap-2">
      <span className="font-mono font-semibold text-primary">{bale.referenceNumber}</span>
      <span className="text-muted-foreground">{bale.locationName}</span>
    </div>
  );
}

function GroupCategory({ group }: { group: WasteGroup }) {
  return (
    <Badge
      variant="outline"
      className={
        group.categoryName.toUpperCase().includes("GARBAGE")
          ? "rounded-md border-warning-soft-border bg-warning-soft px-2 py-0.5 text-[11px] font-semibold uppercase text-warning-soft-foreground"
          : "border-transparent bg-info-soft text-info-soft-foreground rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase"
      }
    >
      {group.categoryName}
    </Badge>
  );
}
