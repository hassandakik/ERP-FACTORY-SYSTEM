import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import {
  StockReportColumnControls,
  useStockReportColumnMenus,
  type StockReportColumn,
} from "../stock-ledger/stockReportColumnMenus";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { ViewUsd, ViewUsdText } from "@/components/ViewUsd";
// Extracted from ./BaleLedgerSectionTable.tsx
import { useQuery } from "@tanstack/react-query";
import { TableCell, TableRow } from "@/components/ui/table";
import { formatUsd } from "@/lib/moneyDisplay";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { formatNumber } from "@/lib/format/numbers";

interface BaleDetail {
  id?: number;
  ref: string;
  weightKg: number;
  totalCost: number;
}

export interface BucketRow {
  productId: number | null;
  productName: string;
  articleCode: string;
  categoryName: string;
  baleCount: number;
  totalWeightKg: number;
  totalCost: number;
}

export interface SectionTotal {
  baleCount: number;
  totalWeightKg: number;
  totalCost: number;
}

export function fmtMoney(n: number): string {
  if (n === 0) return "$0";
  const rounded = Math.round(n * 100) / 100;
  if (rounded % 1 === 0) {
    return formatUsd(rounded, 0);
  }
  return formatUsd(rounded, 2);
}

export function fmtKg(n: number) {
  return formatNumber(n, { minimumFractionDigits: 0, maximumFractionDigits: 1 });
}

export type SectionKey = "currentStock" | "wasteStock" | "sold" | "wasteDispatched" | "pendingLoading";

export interface SectionProps {
  section: SectionKey;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  badgeColor: string;
  rows: BucketRow[];
  total: SectionTotal;
  defaultOpen?: boolean;
  showSoldPrice?: boolean;
}

const BALE_COLUMNS: StockReportColumn<BaleDetail>[] = [
  { id: "ref", label: "Ref #", kind: "text", value: (row) => row.ref || null },
  { id: "weight", label: "Weight (kg)", kind: "number", value: (row) => row.weightKg },
  { id: "quantity", label: "Qty", kind: "number", value: () => 1 },
  { id: "average", label: "Avg Sell/Bale", kind: "number", value: (row) => (row.totalCost > 0 ? row.totalCost : null) },
  {
    id: "value",
    label: "Total Sell Value",
    kind: "number",
    value: (row) => (row.totalCost > 0 ? row.totalCost : null),
  },
];

export function BaleDetailRows({
  section,
  productId,
  rowAvgRate,
  totalWeightKg,
  totalCost,
  baleCount,
  colSpan,
}: {
  section: SectionKey;
  productId: number | null;
  rowAvgRate: number;
  totalWeightKg: number;
  totalCost: number;
  baleCount: number;
  colSpan: number;
}) {
  const company = useOptionalCompany()?.selectedCompany;
  const { data, isLoading } = useQuery<{ baleDetails: BaleDetail[] }>({
    queryKey: ["/api/factory/bale-ledger/details", section, productId ?? "null", company?.id, company?.role],
    queryFn: async () => {
      const res = await fetch(`/api/factory/bale-ledger/details?section=${section}&productId=${productId ?? "null"}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to fetch bale details");
      return res.json();
    },
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });

  const menus = useStockReportColumnMenus(
    data?.baleDetails ?? [],
    BALE_COLUMNS,
    JSON.stringify([section, productId]),
    "bale-ledger-details"
  );

  if (isLoading) {
    return (
      <TableRow className="bg-muted/20">
        <TableCell colSpan={colSpan} className="py-2 px-5 text-xs text-muted-foreground italic">
          Loading bale details…
        </TableCell>
      </TableRow>
    );
  }

  const baleDetails = data?.baleDetails || [];
  const hasBaleDetails = baleDetails.some((d) => d.ref || d.totalCost > 0);

  if (!hasBaleDetails) {
    return (
      <TableRow className="bg-muted/20">
        <TableCell colSpan={colSpan} className="py-2 px-5 text-xs text-muted-foreground italic">
          No individual bale records found.
        </TableCell>
      </TableRow>
    );
  }

  return (
    <TableRow className="bg-muted/20">
      <TableCell colSpan={colSpan} className="py-0 px-0">
        <div className="ps-8 pe-3 py-2">
          <StockReportColumnControls
            menus={menus}
            allSurfaces
            note="Product totals retain the original ledger scope."
          />
          {!menus.filteredRows.length && <p className="py-2 text-xs text-muted-foreground">No matching bales.</p>}
          <MobileCardsTable className="w-full text-xs">
            <thead className="sticky top-0 z-30 bg-muted">
              <tr className="border-b border-border/50">
                <th className="text-start py-1 pe-4 font-medium text-muted-foreground">Ref #</th>
                <th className="text-end py-1 pe-4 font-medium text-muted-foreground">{uiLabel("weightKg")}</th>
                <th className="text-end py-1 pe-4 font-medium text-muted-foreground">{uiLabel("qty")}</th>
                <th className="text-end py-1 pe-4 font-medium text-muted-foreground">Avg Sell/Bale</th>
                <th className="text-end py-1 font-medium text-muted-foreground">Total Sell Value</th>
              </tr>
            </thead>
            <tbody>
              {menus.filteredRows.map((d, di) => (
                <BaleDetailTableRow key={d.id ?? di} detail={d} />
              ))}
              {baleDetails.length > 1 && (
                <BaleDetailsTotalRow {...{ totalWeightKg, baleCount, rowAvgRate, totalCost }} />
              )}
            </tbody>
          </MobileCardsTable>
        </div>
      </TableCell>
    </TableRow>
  );
}

function BaleDetailsTotalRow({
  totalWeightKg,
  baleCount,
  rowAvgRate,
  totalCost,
}: {
  totalWeightKg: number;
  baleCount: number;
  rowAvgRate: number;
  totalCost: number;
}) {
  return (
    <tr className="font-semibold border-t border-border/50">
      <td className="py-1 pe-4 text-muted-foreground">{uiLabel("total")}</td>
      <td className="py-1 pe-4 text-end">{fmtKg(totalWeightKg)}</td>
      <td className="py-1 pe-4 text-end">{baleCount}</td>
      <td className="py-1 pe-4 text-end">{rowAvgRate > 0 ? <ViewUsd value={rowAvgRate} /> : "—"}</td>
      <td className="py-1 text-end">{totalCost > 0 ? <ViewUsd value={totalCost} /> : "—"}</td>
    </tr>
  );
}

function BaleDetailTableRow({ detail: d }: { detail: BaleDetail }) {
  return (
    <tr className="border-b border-border/20 last:border-0">
      <td className="py-1 pe-4 font-mono">{d.ref || "—"}</td>
      <td className="py-1 pe-4 text-end text-muted-foreground">{fmtKg(d.weightKg)}</td>
      <td className="py-1 pe-4 text-end text-muted-foreground">1</td>
      <td className="py-1 pe-4 text-end text-muted-foreground">
        {d.totalCost > 0 ? <ViewUsd value={d.totalCost} /> : "—"}
      </td>
      <ViewUsdText as="td" className="py-1 text-end font-medium" value={d.totalCost} positiveOnly />
    </tr>
  );
}
