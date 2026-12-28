import { TableBody, TableCell, TableFooter, TableRow } from "@/components/ui/table";
import { formatNumber, formatCount } from "@/lib/format/numbers";
import type { OrderLine } from "../factoryinvoicedetail/types";
import type { FactoryInvoiceDetailPageModel, FactoryInvoiceView } from "./FactoryInvoiceDetailPageModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";
import { sumRows } from "@/lib/sumRows";

const number = (value: number, digits = 2) =>
  formatNumber(value, { minimumFractionDigits: 0, maximumFractionDigits: digits });

function invoiceLineRate(line: OrderLine): number {
  if (line.pricingMode !== "per_kg") return Number(line.pricePerBale || 0);
  const price = Number(line.totalPrice);
  const weight = Number(line.totalWeight);
  return price > 0 && weight > 0 ? price / weight : Number(line.pricePerKg || 0);
}

type InvoiceRows = { rows: readonly OrderLine[] };

export function InvoiceTotals({ rows, showPrices }: InvoiceRows & { showPrices: boolean }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <TableFooter className="sticky bottom-0 z-20 bg-muted print:!hidden" data-testid="invoice-line-totals">
      <TableRow className="font-semibold">
        <TableCell colSpan={3}>{t("factory-sales.total")}</TableCell>
        <TableCell className="text-end font-mono">{formatCount(sumRows(rows, (line) => line.qty))}</TableCell>
        <TableCell />
        <TableCell className="text-end font-mono">{number(sumRows(rows, (line) => line.totalWeight))}</TableCell>
        {showPrices && (
          <>
            <TableCell />
            <TableCell className="text-end font-mono">{number(sumRows(rows, (line) => line.totalPrice))}</TableCell>
          </>
        )}
      </TableRow>
    </TableFooter>
  );
}

export function FilteredInvoiceLines({
  m,
  v,
  rows,
}: InvoiceRows & { m: FactoryInvoiceDetailPageModel; v: FactoryInvoiceView }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const positions = new Map(v.sortedLines.map((line, index) => [line, index + 1]));
  return (
    <TableBody className="print:!hidden" data-testid="invoice-filtered-lines">
      {rows.length === 0 && (
        <TableRow>
          <TableCell colSpan={m.isAdmin ? 8 : 6} className="text-center py-6">
            {t("factory-sales.noInvoiceLinesMatch")}
          </TableCell>
        </TableRow>
      )}
      {rows.map((line, index) => (
        <TableRow key={positions.get(line)} data-testid={`row-filtered-invoice-line-${index}`}>
          <TableCell>{positions.get(line)}</TableCell>
          <TableCell className="font-mono">{line.articleCode}</TableCell>
          <TableCell>
            <button
              type="button"
              className="text-start hover:underline font-medium"
              onClick={() => m.setBaleRefArticle({ code: line.articleCode, name: line.baleName })}
            >
              {line.baleName}
            </button>
          </TableCell>
          <TableCell className="text-end font-mono">{line.qty}</TableCell>
          <TableCell className="text-end font-mono">{number(Number(line.weightPerBale || 0))}</TableCell>
          <TableCell className="text-end font-mono">{number(Number(line.totalWeight || 0))}</TableCell>
          {m.isAdmin && (
            <>
              <TableCell className="text-end font-mono">{number(invoiceLineRate(line), 4)}</TableCell>
              <TableCell className="text-end font-mono font-semibold">{number(Number(line.totalPrice || 0))}</TableCell>
            </>
          )}
        </TableRow>
      ))}
    </TableBody>
  );
}
