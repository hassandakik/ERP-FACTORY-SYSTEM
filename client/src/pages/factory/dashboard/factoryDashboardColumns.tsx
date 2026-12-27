import type { DataTableColumn } from "@/components/ui/data-table";
import { StatusBadge } from "@/components/StatusBadge";
import { FactoryProductionMessage, factoryProductionText } from "@/i18n/catalog/factory-production";
import { labelSet } from "@/i18n/labelSet";
import { formatCount, formatFixed } from "@/lib/format";
import { sumRows } from "@/lib/sumRows";
import type { Container } from "./FactoryDashboardTypes";

type DashboardRow = {
  id: number;
  baleCode: string;
  productName: string;
  category: string;
  weightKg: string;
  pressedAt: string;
  status: string;
  quantity: number;
};

const STATUS_LABEL: Record<string, string> = labelSet(
  {
    PENDING: "factory-production.pending",
    IN_TRANSIT: "factory-production.pending",
    ARRIVED: "factory-production.pending",
    OFFLOADED: "factory-production.offloaded",
    PARTIALLY_RECEIVED: "factory-production.pending",
    RECEIVED: "factory-production.pending",
  },
  factoryProductionText
);

export const FACTORY_DASHBOARD_DASHBOARD_COLUMNS: DataTableColumn<Container>[] = [
  {
    id: "container",
    header: <FactoryProductionMessage k="factory-production.container3" />,
    className: "font-mono text-sm font-medium",
    cell: (c) => c.containerNumber,
  },
  {
    id: "supplier",
    header: <FactoryProductionMessage k="factory-production.supplier" />,
    className: "text-sm",
    cell: (c) => c.supplierName || "—",
  },
  {
    id: "status",
    header: <FactoryProductionMessage k="factory-production.status" />,
    cell: (c) => <StatusBadge status={c.status.toLowerCase()} label={STATUS_LABEL[c.status] || c.status} />,
  },
  {
    id: "origin",
    header: <FactoryProductionMessage k="factory-production.origin" />,
    className: "text-sm text-muted-foreground",
    cell: (c) => c.origin || "—",
  },
  {
    id: "kg",
    header: "KG",
    numeric: true,
    className: "font-mono text-sm",
    cell: (c) => formatFixed(c.totalKg, 0),
    total: (rows) =>
      formatFixed(
        sumRows(rows, (c) => c.totalKg),
        0
      ),
  },
  {
    id: "arrival",
    header: <FactoryProductionMessage k="factory-production.arrival" />,
    className: "text-sm text-muted-foreground",
    cell: (c) => c.arrivalDate || "—",
  },
];

export const DASHBOARD_COLUMNS: DataTableColumn<DashboardRow>[] = [
  {
    id: "category",
    header: <FactoryProductionMessage k="factory-production.category" />,
    className: "text-sm text-muted-foreground",
    phone: "field",
    cell: (b) => b.category || "—",
  },
  {
    id: "product",
    header: <FactoryProductionMessage k="factory-production.product" />,
    className: "text-sm",
    phone: "title",
    cell: (b) => b.productName || "—",
  },
  {
    id: "bales",
    header: <FactoryProductionMessage k="factory-production.bales8" />,
    numeric: true,
    className: "font-mono text-sm",
    cell: (b) => b.quantity ?? 1,
    total: (rows) => formatCount(sumRows(rows, (b) => b.quantity ?? 1)),
  },
  {
    id: "kg",
    header: "KG",
    numeric: true,
    className: "font-mono text-sm",
    cell: (b) => formatFixed(b.weightKg, 2),
    total: (rows) =>
      formatFixed(
        sumRows(rows, (b) => b.weightKg),
        2
      ),
  },
];
