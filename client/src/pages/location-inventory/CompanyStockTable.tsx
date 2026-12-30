import { Fragment } from "react";
import Decimal from "decimal.js";
import { PaginationBar } from "@/components/PaginationBar";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useClientTablePagination } from "@/hooks/use-client-table-pagination";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { useFormatters } from "@/lib/format";
import {
  companyStockAverageCost,
  companyStockValue,
  sumCompanyStockValues,
  type companyStockRows,
} from "./companyStockRows";
import {
  StockGroupHeading,
  stockFooterClass,
  stockHeaderClass,
  stockHeaderRowClass,
  stockNameCellClass,
  stockNameHeaderClass,
  stockNumberHeaderClass,
  stockQuantityCellClass,
  stockTableClass,
} from "./stockViewPresentation";

type StockRow = ReturnType<typeof companyStockRows>[number];
type StockColumn = { key: string; company?: string; name: string };
type StockSection = { label: string; rows: StockRow[] };
/** Which columns the table shows; `complete` is false while a company could not be loaded. */
type TableColumns = { visible: StockColumn[]; complete: boolean; canViewCosts: boolean };
type StockFormat = ReturnType<typeof useStockFormat>;

const rowTotal = (row: StockRow, visible: StockColumn[]) =>
  visible.reduce((sum, c) => sum + (row.quantities.get(c.key) ?? 0), 0);

function useStockFormat(currency: string) {
  const { formatNumber, formatMoney } = useFormatters();
  return {
    quantity: (value: number | undefined) => formatNumber(value, { maximumFractionDigits: 3, placeholder: "—" }),
    money: (value: Decimal | undefined) =>
      value === undefined
        ? "—"
        : formatMoney(value.toFixed(2, Decimal.ROUND_HALF_UP), {
            currency,
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }),
  };
}

function QuantityHeader({ visible, complete, canViewCosts }: TableColumns) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <thead className={stockHeaderClass}>
      <tr className={stockHeaderRowClass}>
        <th scope="col" className={stockNameHeaderClass + " w-[clamp(15rem,30vw,27rem)]"}>
          {t("location-inventory.itemName")}
        </th>
        {visible.map((c) => (
          <th scope="col" key={c.key} className={stockNumberHeaderClass}>
            <span className="block text-xs">{c.company}</span>
            {c.name}
          </th>
        ))}
        {complete && (
          <th scope="col" className={stockNumberHeaderClass + " border-s"}>
            {t("location-inventory.totalQuantity")}
          </th>
        )}
        {canViewCosts && (
          <>
            <th scope="col" className={stockNumberHeaderClass}>
              {t("location-inventory.avgCost")}
            </th>
            <th scope="col" className={stockNumberHeaderClass}>
              {t("location-inventory.totalValue2")}
            </th>
          </>
        )}
      </tr>
    </thead>
  );
}

function QuantityRow({
  row,
  visible,
  complete,
  canViewCosts,
  format,
}: TableColumns & { row: StockRow; format: StockFormat }) {
  const locationKeys = visible.map((column) => column.key);
  const avgCost = canViewCosts ? companyStockAverageCost(row, locationKeys) : undefined;
  const value = canViewCosts ? companyStockValue(row, locationKeys) : undefined;
  return (
    <tr className="transition-colors hover-elevate" data-testid="company-stock-item-row">
      <th scope="row" className={stockNameCellClass + " text-start"}>
        <div className="w-[clamp(15rem,30vw,27rem)] whitespace-normal break-words">{[...row.names].join(" / ")}</div>
      </th>
      {visible.map((c) => {
        const qty = row.quantities.get(c.key);
        return (
          <td key={c.key} className={stockQuantityCellClass}>
            <span
              className={qty === undefined ? "opacity-30" : qty < 0 ? "text-destructive-soft-foreground" : undefined}
            >
              {format.quantity(qty)}
            </span>
          </td>
        );
      })}
      {complete && (
        <td className="px-4 py-2 text-end font-mono font-semibold whitespace-nowrap border-s">
          {format.quantity(rowTotal(row, visible))}
        </td>
      )}
      {canViewCosts && (
        <>
          <td className="px-4 py-2 text-end font-mono text-muted-foreground whitespace-nowrap">
            {format.money(avgCost)}
          </td>
          <td className="px-4 py-2 text-end font-mono font-medium whitespace-nowrap">
            <span className={value?.lt(0) ? "text-destructive-soft-foreground" : undefined}>{format.money(value)}</span>
          </td>
        </>
      )}
    </tr>
  );
}

function QuantityFooter({
  rows,
  visible,
  complete,
  canViewCosts,
  format,
}: TableColumns & { rows: StockRow[]; format: StockFormat }) {
  const { tNode } = useModuleTranslation(locationInventoryCatalog);
  const columnTotals = new Map(
    visible.map((c) => [c.key, rows.reduce((sum, row) => sum + (row.quantities.get(c.key) ?? 0), 0)])
  );
  const grandTotal = [...columnTotals.values()].reduce((sum, value) => sum + value, 0);
  const grandValue = canViewCosts
    ? sumCompanyStockValues(
        rows,
        visible.map((column) => column.key)
      )
    : undefined;
  return (
    <tfoot>
      <tr className={stockFooterClass}>
        <td className="px-4 py-2.5 whitespace-nowrap sticky start-0 bg-muted z-10">
          {tNode("location-inventory.totalItems", { count: rows.length })}
        </td>
        {visible.map((c) => (
          <td key={c.key} className="px-4 py-2.5 text-end font-mono whitespace-nowrap text-muted-foreground">
            {format.quantity(columnTotals.get(c.key))}
          </td>
        ))}
        {complete && (
          <td className="px-4 py-2.5 text-end font-mono whitespace-nowrap border-s">{format.quantity(grandTotal)}</td>
        )}
        {canViewCosts && (
          <>
            <td className="px-4 py-2.5 text-end font-mono whitespace-nowrap text-muted-foreground">—</td>
            <td className="px-4 py-2.5 text-end font-mono whitespace-nowrap">{format.money(grandValue)}</td>
          </>
        )}
      </tr>
    </tfoot>
  );
}

function QuantitySection({
  section,
  visible,
  complete,
  canViewCosts,
  format,
}: TableColumns & { section: StockSection; format: StockFormat }) {
  const quantity = section.rows.reduce((sum, row) => sum + rowTotal(row, visible), 0);
  const value = canViewCosts
    ? sumCompanyStockValues(
        section.rows,
        visible.map((column) => column.key)
      )
    : undefined;
  return (
    <StockGroupHeading
      groupName={section.label}
      stickyLabels
      count={section.rows.length}
      colSpan={visible.length + 1 + Number(complete) + (canViewCosts ? 2 : 0)}
      quantity={complete ? format.quantity(quantity) : undefined}
    >
      {canViewCosts && <span className="ms-3">{format.money(value)}</span>}
    </StockGroupHeading>
  );
}

/** Quantities of the selected companies side by side, with costs when the user may see them. */
export function QuantityTable({
  ordered,
  sections,
  visible,
  complete,
  canViewCosts,
  currency,
  resetKey,
}: TableColumns & {
  ordered: { row: StockRow; key: string }[];
  sections: Map<string, StockSection>;
  currency: string;
  resetKey: string;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const paging = useClientTablePagination(ordered.length, 50, resetKey);
  const shown = paging.paginate(ordered);
  const format = useStockFormat(currency);
  const allRows = ordered.map(({ row }) => row);
  return (
    <>
      <div className="w-full max-w-full overflow-x-auto md:px-5">
        <MobileCardsTable mobileLayout="scroll" className={stockTableClass}>
          <QuantityHeader visible={visible} complete={complete} canViewCosts={canViewCosts} />
          <tbody className="divide-y divide-border">
            {shown.map(({ row, key }, index) => {
              const section = sections.get(key);
              return (
                <Fragment key={row.key}>
                  {section && (index === 0 || shown[index - 1].key !== key) && (
                    <QuantitySection
                      section={section}
                      visible={visible}
                      complete={complete}
                      canViewCosts={canViewCosts}
                      format={format}
                    />
                  )}
                  <QuantityRow
                    row={row}
                    visible={visible}
                    complete={complete}
                    canViewCosts={canViewCosts}
                    format={format}
                  />
                </Fragment>
              );
            })}
          </tbody>
          <QuantityFooter
            rows={allRows}
            visible={visible}
            complete={complete}
            canViewCosts={canViewCosts}
            format={format}
          />
        </MobileCardsTable>
      </div>
      <PaginationBar
        page={paging.page}
        pageSize={paging.pageSize}
        totalPages={paging.totalPages}
        total={ordered.length}
        onPageChange={paging.setPage}
        noun={t("location-inventory.items")}
      />
    </>
  );
}
