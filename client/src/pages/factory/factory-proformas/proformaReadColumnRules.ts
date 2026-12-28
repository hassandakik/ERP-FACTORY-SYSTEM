import { labelSet } from "@/i18n/labelSet";
import { useCompany } from "@/contexts/CompanyContext";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import type { Proforma, ProformaLine } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";

const num = (value: number | string | null | undefined) =>
  value == null || value === "" || !Number.isFinite(Number(value)) ? null : String(Number(value));
const date = (value: string | null | undefined) => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

const proformaColumns = defineLoadedTableColumns(
  ["name", "destination", "status", "date", "lines", "quantity", "weight"] as const,
  labelSet(
    {
      name: "factory-sales.proforma",
      destination: "factory-sales.destination2",
      status: "factory-sales.status",
      date: "factory-sales.createdDate",
      lines: "factory-sales.items",
      quantity: "factory-sales.bales2",
      weight: "factory-sales.weightKg",
    },
    factorySalesText
  ),
  {
    name: "text",
    destination: "text",
    status: "text",
    date: "date",
    lines: "number",
    quantity: "number",
    weight: "number",
  },
  {
    name: (p: Proforma) => p.name || null,
    destination: (p: Proforma) => p.destination || null,
    status: (p: Proforma) =>
      p.isActive ? factorySalesText("factory-sales.active") : factorySalesText("factory-sales.inactive"),
    date: (p: Proforma) => date(p.createdAt),
    lines: (p: Proforma) => num(p.lineCount ?? p.lines.length),
    quantity: (p: Proforma) => num(p.totalQty ?? p.lines.reduce((sum, line) => sum + line.quantity, 0)),
    weight: (p: Proforma) =>
      num(p.totalWeightKg ?? p.lines.reduce((sum, line) => sum + line.quantity * Number(line.weightPerBaleKg || 0), 0)),
  }
);

const lineColumns = defineLoadedTableColumns(
  ["article", "product", "quantity", "weight", "totalWeight"] as const,
  labelSet(
    {
      article: "factory-sales.articleCode",
      product: "factory-sales.productName",
      quantity: "factory-sales.qty",
      weight: "factory-sales.kgBale",
      totalWeight: "factory-sales.totalKg",
    },
    factorySalesText
  ),
  { article: "text", product: "text", quantity: "number", weight: "number", totalWeight: "number" },
  {
    article: (l: ProformaLine) => l.articleCode || null,
    product: (l: ProformaLine) => l.productName || null,
    quantity: (l: ProformaLine) => num(l.quantity),
    weight: (l: ProformaLine) => num(Number(l.weightPerBaleKg || 0)),
    totalWeight: (l: ProformaLine) =>
      Number(l.weightPerBaleKg || 0) * l.quantity > 0 ? num(Number(l.weightPerBaleKg) * l.quantity) : null,
  }
);

export function useProformaDirectoryColumnRules(rows: readonly Proforma[], scope: string, ready: boolean) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { selectedCompany } = useCompany();
  return useToolbarColumnRules(
    ready ? rows : [],
    proformaColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, scope, ready]),
    "factory-proforma-directory",
    t("factory-sales.proformaColumnFilters")
  );
}

export function useReadOnlyProformaLineColumnRules(rows: readonly ProformaLine[], proformaId: number, ready: boolean) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const { selectedCompany } = useCompany();
  return useToolbarColumnRules(
    ready ? rows : [],
    lineColumns,
    JSON.stringify([selectedCompany?.id, selectedCompany?.role, proformaId, ready]),
    "factory-proforma-lines-" + proformaId,
    t("factory-sales.proformaLineColumnFilters")
  );
}
