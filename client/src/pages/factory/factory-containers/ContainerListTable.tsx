// Extracted from ./ContainerListView.tsx
import { Building2, ChevronDown, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { formatNumber } from "@/lib/format";
import { ContainerStatusBadge } from "./ContainerBadges";
import { containerTotalValue, type ContainerListViewProps } from "./ContainerListViewHelpers";
import { useContainerListViewState } from "./useContainerListViewState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog, factoryContainersText } from "@/i18n/catalog/factory-containers";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { sumRows } from "@/lib/sumRows";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { ContainerActions } from "./ContainerListActions";

/** A row checkbox is named after its container. */
const rowCheckbox = (c: { id: number; containerNumber: string }) => ({
  "aria-label": c.containerNumber,
  "data-testid": `checkbox-container-${c.id}`,
});

type Group = ReturnType<typeof useContainerListViewState>["groups"][number];
export type Container = Group["containers"][number];
/** A supplier's heading row, or one container of an opened supplier. */
type ListRow = { kind: "supplier"; group: Group } | { kind: "container"; container: Container };

export type ContainerTableProps = Pick<
  ContainerListViewProps,
  | "expandedSuppliers"
  | "onDelete"
  | "onEdit"
  | "onPostOffload"
  | "onReverseOffload"
  | "onView"
  | "selectedIds"
  | "setSelectedIds"
> &
  Pick<
    ReturnType<typeof useContainerListViewState>,
    "groups" | "recordChangeReason" | "recordChanges" | "toggleSupplier"
  > & { filteredContainers: NonNullable<ContainerListViewProps["filteredContainers"]> };

const none = <span className="text-muted-foreground">—</span>;
const isSupplier = (row: ListRow) => row.kind === "supplier";
const weightOf = (c: Container) => parseFloat(c.totalKg || "0");

export function ContainerListTable(props: ContainerTableProps) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  const { expandedSuppliers, groups, selectedIds, toggleSupplier } = props;
  const rows = groups.flatMap((group): ListRow[] => [
    { kind: "supplier", group },
    ...(expandedSuppliers.has(group.supplierKey)
      ? group.containers.map((container): ListRow => ({ kind: "container", container }))
      : []),
  ]);
  return (
    <DataTable
      columns={[selectColumn(props, t), ...containerColumns(props, t), actionsColumn(props)]}
      rows={rows}
      rowKey={(row) => (row.kind === "supplier" ? `supplier-${row.group.supplierKey}` : row.container.id)}
      rowProps={(row) =>
        row.kind === "supplier"
          ? {
              className: "cursor-pointer border-b border-border/60 bg-muted/30 transition-colors hover:bg-brand/10",
              onClick: () => toggleSupplier(row.group.supplierKey),
              "data-testid": `row-supplier-group-${row.group.supplierKey}`,
            }
          : {
              className: selectedIds.has(row.container.id)
                ? "border-border/40 bg-brand/10"
                : "border-border/40 transition-colors hover:bg-brand/5",
              "data-testid": `row-factory-container-${row.container.id}`,
            }
      }
      wrapperClassName="rounded-none border-0"
    />
  );
}

function selectColumn(
  { expandedSuppliers, filteredContainers, selectedIds, setSelectedIds }: ContainerTableProps,
  t: typeof factoryContainersText
): DataTableColumn<ListRow> {
  return {
    id: "select",
    header: (
      <Checkbox
        checked={filteredContainers.length > 0 && filteredContainers.every((c) => selectedIds.has(c.id))}
        onCheckedChange={(checked) => {
          if (checked) setSelectedIds(() => new Set(filteredContainers.map((c) => c.id)));
          else setSelectedIds(() => new Set());
        }}
        aria-label={t("factory-containers.selectAll")}
        data-testid="checkbox-select-all"
      />
    ),
    phone: "actions",
    width: "2.5rem",
    className: (row) => (isSupplier(row) ? "py-3.5" : "ps-6"),
    cell: (row) =>
      row.kind === "supplier" ? (
        expandedSuppliers.has(row.group.supplierKey) ? (
          <ChevronDown className="h-4 w-4 text-brand-soft-foreground" />
        ) : (
          <ChevronRight className="h-4 w-4 text-muted-foreground rtl:-scale-x-100" />
        )
      ) : (
        <Checkbox
          checked={selectedIds.has(row.container.id)}
          onCheckedChange={(checked) => {
            setSelectedIds((prev) => {
              const next = new Set(prev);
              if (checked) next.add(row.container.id);
              else next.delete(row.container.id);
              return next;
            });
          }}
          {...rowCheckbox(row.container)}
        />
      ),
  };
}

/** Value of a supplier's containers, one line per currency. */
function GroupValue({ containers }: { containers: Container[] }) {
  const totals = new Map<string, number>();
  for (const c of containers) {
    const currency = c.currencyCode || "USD";
    totals.set(currency, (totals.get(currency) || 0) + containerTotalValue(c));
  }
  return Array.from(totals.entries()).map(([currency, amount]) => (
    <div key={currency}>
      {currency} {formatNumber(amount)}
    </div>
  ));
}

function commissionText(c: Container) {
  const amount = parseFloat(c.commissionAmount || "0");
  return amount > 0 ? `${c.commissionCurrencyCode || "USD"} ${formatNumber(amount)}` : none;
}

function valueText(c: Container) {
  const value = containerTotalValue(c);
  return value > 0 ? `${c.currencyCode || "USD"} ${formatNumber(value)}` : none;
}

function containerColumns(
  { onView }: Pick<ContainerTableProps, "onView">,
  t: typeof factoryContainersText
): DataTableColumn<ListRow>[] {
  return [
    {
      id: "container",
      header: t("factory-containers.container"),
      phone: "title",
      colSpan: (row) => (isSupplier(row) ? 2 : 1),
      className: (row) => (isSupplier(row) ? "py-3.5" : "font-mono font-semibold tabular-nums"),
      cell: (row) =>
        row.kind === "supplier" ? (
          <ContainersSection supplierName={row.group.supplierName} count={row.group.containers.length} />
        ) : (
          <button
            className="cursor-pointer text-start text-brand-soft-foreground hover:text-brand-soft-foreground hover:underline"
            onClick={() => onView(row.container)}
            data-testid={`button-view-container-${row.container.id}`}
          >
            {row.container.containerNumber}
          </button>
        ),
    },
    {
      id: "commission",
      header: uiLabel("commission"),
      className: "font-mono",
      colSpan: (row) => (isSupplier(row) ? 0 : 1),
      cell: (row) => row.kind === "container" && commissionText(row.container),
    },
    {
      id: "weight",
      header: uiLabel("weightKg"),
      numeric: true,
      className: (row) => (isSupplier(row) ? "py-3.5 font-mono text-sm font-semibold" : "font-mono"),
      cellProps: (row) => (row.kind === "container" ? { "data-testid": `text-weight-${row.container.id}` } : {}),
      cell: (row) => {
        const kg = row.kind === "supplier" ? sumRows(row.group.containers, weightOf) : weightOf(row.container);
        return kg > 0 ? formatNumber(kg) : none;
      },
    },
    {
      id: "value",
      header: uiLabel("totalValue"),
      className: (row) => `font-mono font-semibold tabular-nums ${isSupplier(row) ? "py-3.5 text-sm" : ""}`,
      cell: (row) =>
        row.kind === "supplier" ? <GroupValue containers={row.group.containers} /> : valueText(row.container),
    },
    {
      id: "status",
      header: uiLabel("status"),
      colSpan: (row) => (isSupplier(row) ? 2 : 1),
      cell: (row) => row.kind === "container" && <ContainerStatusBadge status={row.container.status} />,
    },
  ];
}

function actionsColumn(props: ContainerTableProps): DataTableColumn<ListRow> {
  return {
    id: "actions",
    header: uiLabel("actions"),
    width: "6rem",
    phone: "actions",
    colSpan: (row) => (isSupplier(row) ? 0 : 1),
    cell: (row) => row.kind === "container" && <ContainerActions c={row.container} {...props} />,
  };
}

function ContainersSection({ supplierName, count }: { supplierName: string; count: number }) {
  const { tNode } = useModuleTranslation(factoryContainersCatalog);
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-brand-soft-foreground">
        <Building2 className="h-4 w-4" />
      </span>
      <span className="text-sm font-semibold tracking-tight">{supplierName}</span>
      <Badge variant="secondary" className="rounded-full border border-border/60 px-2.5 py-0.5 text-xs">
        {tNode("factory-containers.containers2", { count: Number(count), count2: count })}
      </Badge>
    </div>
  );
}
