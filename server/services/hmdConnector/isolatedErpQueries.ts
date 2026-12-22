import { requirePresent } from "../../lib/requirePresent";
import { inArray, and, eq, isNull, or, sql, type Column } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  customers,
  suppliers,
  ledgerAccounts as ledger,
  bankAccounts as banks,
  exchangeRates as rates,
  stockItems as items,
  stockItemCodeAliases as aliases,
  inventory,
  locations,
  containers,
  vouchers,
  voucherEntries as entries,
  supplierProformas as forms,
  purchaseOrders as orders,
  poLineItems as lines,
  stockTransferItems,
  stockAdjustmentItems,
  salesItems,
  stockTransferVouchers as transfers,
  stockAdjustmentVouchers as adjustments,
} from "@shared/schema";
import type { DbTransaction } from "../../db";
import { isSystemOnlyLedgerAccount } from "../../lib/systemOnlyLedgerAccounts";

export type QueryInput = {
  limit: number;
  offset: number;
  filters: {
    id?: number;
    search?: string;
    locationId?: number;
    transferId?: number;
    adjustmentId?: number;
    stockItemId?: number;
    poId?: number;
    supplierId?: number;
    ledgerAccountId?: number;
    voucherId?: number;
    containerId?: number;
    date?: string;
  };
};

const dest = alias(locations, "destination");
const source = alias(locations, "source");

// All joins are scoped on both sides. Restrict visibility before limit/offset,
// including infrastructure ledgers that predate the subType marker.
function visibleLedger() {
  return and(
    eq(ledger.isHidden, false),
    sql`lower(trim(coalesce(${ledger.subType},''))) not in ('account_migration_clearing','gc_owner_withdrawal_clearing')`,
    sql`upper(trim(${ledger.code})) !~ '^(AM-TO-|AM-FROM-|GC-OWCLR$)'`,
    sql`lower(trim(${ledger.name})) !~ '^(account migration clearing($| (from |to )?- )|gc owner withdrawal clearing$)'`
  );
}

type PageRows = Promise<Array<{ id: number; [field: string]: string | number | boolean | null }>>;
function pageScope(tx: DbTransaction, key: string, c: number, { limit, offset, filters: f }: QueryInput) {
  const active = (table: { companyId: Column; active: Column; deletedAt: Column }) =>
    and(eq(table.companyId, c), eq(table.active, true), isNull(table.deletedAt));
  const filter = (id: Column, ...columns: Column[]) =>
    and(
      f.id === undefined ? undefined : eq(id, f.id),
      f.search
        ? or(...columns.map((column) => sql`position(lower(${f.search}) in lower(${column}::text)) > 0`))
        : undefined
    );
  const posted = and(
    eq(vouchers.companyId, c),
    eq(vouchers.sourceModule, "ERP"),
    isNull(vouchers.deletedAt),
    eq(vouchers.optional, false)
  );
  const orderScope = and(eq(orders.companyId, c), eq(containers.companyId, c), active(suppliers));
  return { tx, key, c, limit, offset, f, active, filter, posted, orderScope };
}
type PageScope = ReturnType<typeof pageScope>;
async function loadCustomersPage({ tx, limit, offset, active, filter }: PageScope): PageRows {
  return tx
    .select({ id: customers.id, code: customers.code, name: customers.legalName })
    .from(customers)
    .where(and(active(customers), filter(customers.id, customers.code, customers.legalName)))
    .orderBy(customers.id)
    .limit(limit + 1)
    .offset(offset);
}
async function loadSuppliersPage({ tx, limit, offset, active, filter }: PageScope): PageRows {
  return tx
    .select({ id: suppliers.id, code: suppliers.code, name: suppliers.legalName })
    .from(suppliers)
    .where(and(active(suppliers), filter(suppliers.id, suppliers.code, suppliers.legalName)))
    .orderBy(suppliers.id)
    .limit(limit + 1)
    .offset(offset);
}
async function loadProformasPage({ tx, c, limit, offset, f, active, filter }: PageScope): PageRows {
  return tx
    .select({ id: forms.id, supplierId: forms.supplierId, reference: forms.reference })
    .from(forms)
    .innerJoin(suppliers, eq(forms.supplierId, suppliers.id))
    .where(
      and(
        eq(forms.companyId, c),
        active(suppliers),
        eq(forms.supplierId, requirePresent(f.supplierId)),
        filter(forms.id, forms.reference)
      )
    )
    .orderBy(forms.id)
    .limit(limit + 1)
    .offset(offset);
}
async function loadAccountsPage({ tx, limit, offset, active, filter }: PageScope): PageRows {
  const rows = await tx
    .select({
      id: ledger.id,
      code: ledger.code,
      name: ledger.name,
      accountType: ledger.accountType,
      subType: ledger.subType,
    })
    .from(ledger)
    .where(and(active(ledger), visibleLedger(), filter(ledger.id, ledger.code, ledger.name)))
    .orderBy(ledger.id)
    .limit(limit + 1)
    .offset(offset);
  if (rows.some(isSystemOnlyLedgerAccount)) throw Error("Restricted ledger");
  return rows.map(({ id, code, name, accountType }) => ({ id, code, name, accountType }));
}
async function loadBanksPage({ tx, limit, offset, active, filter }: PageScope): PageRows {
  return tx
    .select({ id: banks.id, code: banks.code, name: banks.name })
    .from(banks)
    .where(and(active(banks), filter(banks.id, banks.name, banks.code)))
    .orderBy(banks.id)
    .limit(limit + 1)
    .offset(offset);
}
async function loadRatesPage({ tx, c, limit, offset, filter }: PageScope): PageRows {
  return tx
    .select({
      id: rates.id,
      fromCurrency: rates.fromCurrency,
      toCurrency: rates.toCurrency,
      rate: rates.rate,
      effectiveDate: rates.effectiveDate,
    })
    .from(rates)
    .where(and(eq(rates.companyId, c), filter(rates.id, rates.fromCurrency, rates.toCurrency, rates.effectiveDate)))
    .orderBy(rates.id)
    .limit(limit + 1)
    .offset(offset);
}
async function loadLedgerPage({ tx, key, c, limit, offset, f, active, filter, posted }: PageScope): PageRows {
  const scoped =
    key === "ledger"
      ? and(
          eq(entries.ledgerAccountId, requirePresent(f.ledgerAccountId)),
          inArray(
            entries.ledgerAccountId,
            tx
              .select({ id: ledger.id })
              .from(ledger)
              .where(and(active(ledger), visibleLedger()))
          )
        )
      : eq(entries.voucherId, requirePresent(f.voucherId));
  return tx
    .select({
      id: entries.id,
      voucherId: vouchers.id,
      number: vouchers.voucherNumber,
      date: vouchers.voucherDate,
      currency: entries.transactionCurrency,
      transactionDebit: entries.transactionDebitAmount,
      transactionCredit: entries.transactionCreditAmount,
      baseDebit: entries.baseDebitAmount,
      baseCredit: entries.baseCreditAmount,
      rate: entries.historicalExchangeRate,
      convention: entries.rateConvention,
    })
    .from(entries)
    .innerJoin(vouchers, eq(vouchers.id, entries.voucherId))
    .where(
      and(posted, eq(entries.companyId, c), scoped, filter(entries.id, vouchers.voucherNumber, vouchers.voucherDate))
    )
    .orderBy(entries.id)
    .limit(limit + 1)
    .offset(offset);
}
async function loadSalesPage({ tx, key, c, limit, offset, f, filter }: PageScope): PageRows {
  return tx
    .select({
      id: vouchers.id,
      number: vouchers.voucherNumber,
      type: vouchers.voucherType,
      date: vouchers.voucherDate,
      currency: vouchers.currency,
      total: vouchers.totalAmount,
    })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, c),
        eq(vouchers.sourceModule, "ERP"),
        isNull(vouchers.deletedAt),
        eq(vouchers.optional, key === "optional"),
        key === "daybook" ? eq(vouchers.voucherDate, requirePresent(f.date)) : undefined,
        key === "sales" ? eq(vouchers.voucherType, "Sales") : undefined,
        filter(vouchers.id, vouchers.voucherNumber, vouchers.voucherType, vouchers.voucherDate)
      )
    )
    .orderBy(vouchers.id)
    .limit(limit + 1)
    .offset(offset);
}
async function loadStockPage({ tx, limit, offset, active, filter }: PageScope): PageRows {
  return tx
    .select({ id: items.id, code: items.code, name: items.name, uom: items.uom })
    .from(items)
    .where(and(active(items), filter(items.id, items.code, items.name)))
    .orderBy(items.id)
    .limit(limit + 1)
    .offset(offset);
}
async function loadAliasesPage({ tx, c, limit, offset, active, filter }: PageScope): PageRows {
  return tx
    .select({ id: aliases.id, stockItemId: items.id, code: items.code, alias: aliases.aliasCode })
    .from(aliases)
    .innerJoin(items, eq(items.id, aliases.stockItemId))
    .where(and(eq(aliases.companyId, c), active(items), filter(aliases.id, aliases.aliasCode, items.code)))
    .orderBy(aliases.id)
    .limit(limit + 1)
    .offset(offset);
}
async function loadLocationsPage({ tx, limit, offset, active, filter }: PageScope): PageRows {
  return tx
    .select({ id: locations.id, code: locations.code, name: locations.name })
    .from(locations)
    .where(and(active(locations), filter(locations.id, locations.code, locations.name)))
    .orderBy(locations.id)
    .limit(limit + 1)
    .offset(offset);
}
async function loadInventoryPage({ tx, key, c, limit, offset, f, active, filter }: PageScope): PageRows {
  return tx
    .select({
      id: inventory.id,
      locationId: locations.id,
      stockItemId: items.id,
      code: items.code,
      quantity: inventory.quantity,
    })
    .from(inventory)
    .innerJoin(locations, eq(locations.id, inventory.locationId))
    .innerJoin(items, eq(items.id, inventory.stockItemId))
    .where(
      and(
        eq(inventory.companyId, c),
        active(items),
        active(locations),
        key === "item_inventory"
          ? eq(items.id, requirePresent(f.stockItemId))
          : eq(locations.id, requirePresent(f.locationId)),
        filter(inventory.id, items.code)
      )
    )
    .orderBy(inventory.id)
    .limit(limit + 1)
    .offset(offset);
}
async function loadContainersPage({ tx, c, limit, offset, filter }: PageScope): PageRows {
  return tx
    .select({
      id: containers.id,
      number: containers.containerNumber,
      status: containers.status,
      importDate: containers.importDate,
    })
    .from(containers)
    .where(and(eq(containers.companyId, c), filter(containers.id, containers.containerNumber, containers.status)))
    .orderBy(containers.id)
    .limit(limit + 1)
    .offset(offset);
}
async function loadPurchasesPage({ tx, key, limit, offset, f, filter, orderScope }: PageScope): PageRows {
  return tx
    .select({
      id: orders.id,
      number: orders.poNumber,
      supplierId: suppliers.id,
      containerId: containers.id,
      currency: orders.currency,
      status: orders.status,
    })
    .from(orders)
    .innerJoin(containers, eq(containers.id, orders.containerId))
    .innerJoin(suppliers, eq(suppliers.id, orders.supplierId))
    .where(
      and(
        orderScope,
        key === "supplier_orders" ? eq(suppliers.id, requirePresent(f.supplierId)) : undefined,
        key === "container_orders" ? eq(orders.containerId, requirePresent(f.containerId)) : undefined,
        filter(orders.id, orders.poNumber, orders.status)
      )
    )
    .orderBy(orders.id)
    .limit(limit + 1)
    .offset(offset);
}
async function loadPurchaseLinesPage({ tx, key, limit, offset, f, active, filter, orderScope }: PageScope): PageRows {
  return tx
    .select({ id: lines.id, poId: orders.id, stockItemId: items.id, quantity: lines.quantity, code: items.code })
    .from(lines)
    .innerJoin(orders, eq(orders.id, lines.poId))
    .innerJoin(containers, eq(containers.id, orders.containerId))
    .innerJoin(suppliers, eq(suppliers.id, orders.supplierId))
    .innerJoin(items, eq(items.id, lines.stockItemId))
    .where(
      and(
        orderScope,
        active(items),
        key === "container_lines"
          ? eq(containers.id, requirePresent(f.containerId))
          : key === "item_purchases"
            ? eq(items.id, requirePresent(f.stockItemId))
            : eq(orders.id, requirePresent(f.poId)),
        filter(lines.id, items.code)
      )
    )
    .orderBy(lines.id)
    .limit(limit + 1)
    .offset(offset);
}
async function loadTransfersPage({ tx, limit, offset, active, filter, posted }: PageScope): PageRows {
  return tx
    .select({
      id: transfers.id,
      number: vouchers.voucherNumber,
      date: vouchers.voucherDate,
      sourceLocationId: source.id,
      destinationLocationId: dest.id,
      applied: transfers.inventoryApplied,
    })
    .from(transfers)
    .innerJoin(vouchers, eq(vouchers.id, transfers.voucherId))
    .innerJoin(source, eq(source.id, transfers.sourceLocationId))
    .innerJoin(dest, eq(dest.id, transfers.destinationLocationId))
    .where(and(posted, active(source), active(dest), filter(transfers.id, vouchers.voucherNumber)))
    .orderBy(transfers.id)
    .limit(limit + 1)
    .offset(offset);
}
async function loadAdjustmentsPage({ tx, limit, offset, active, filter, posted }: PageScope): PageRows {
  return tx
    .select({
      id: adjustments.id,
      number: vouchers.voucherNumber,
      date: vouchers.voucherDate,
      locationId: locations.id,
      type: adjustments.adjustmentType,
    })
    .from(adjustments)
    .innerJoin(vouchers, eq(vouchers.id, adjustments.voucherId))
    .innerJoin(locations, eq(locations.id, adjustments.locationId))
    .where(and(posted, active(locations), filter(adjustments.id, vouchers.voucherNumber, adjustments.adjustmentType)))
    .orderBy(adjustments.id)
    .limit(limit + 1)
    .offset(offset);
}
async function loadSaleLinesPage({ tx, key, limit, offset, f, active, filter, posted }: PageScope): PageRows {
  return tx
    .select({
      id: salesItems.id,
      voucherId: salesItems.voucherId,
      stockItemId: salesItems.stockItemId,
      code: items.code,
      quantity: salesItems.quantity,
    })
    .from(salesItems)
    .innerJoin(vouchers, eq(vouchers.id, salesItems.voucherId))
    .innerJoin(items, eq(items.id, salesItems.stockItemId))
    .where(
      and(
        posted,
        eq(vouchers.voucherType, "Sales"),
        active(items),
        key === "item_sales"
          ? eq(items.id, requirePresent(f.stockItemId))
          : eq(salesItems.voucherId, requirePresent(f.voucherId)),
        filter(salesItems.id, items.code, items.name)
      )
    )
    .orderBy(salesItems.id)
    .limit(limit + 1)
    .offset(offset);
}
async function loadTransferLinesPage({ tx, key, limit, offset, f, active, filter, posted }: PageScope): PageRows {
  return tx
    .select({
      id: stockTransferItems.id,
      transferId: stockTransferItems.transferId,
      stockItemId: stockTransferItems.stockItemId,
      code: items.code,
      quantity: stockTransferItems.quantity,
      sourceLocationId: source.id,
      destinationLocationId: dest.id,
    })
    .from(stockTransferItems)
    .innerJoin(transfers, eq(transfers.id, stockTransferItems.transferId))
    .innerJoin(vouchers, eq(vouchers.id, transfers.voucherId))
    .innerJoin(
      source,
      eq(source.id, sql`coalesce(${stockTransferItems.sourceLocationId},${transfers.sourceLocationId})`)
    )
    .innerJoin(dest, eq(dest.id, transfers.destinationLocationId))
    .innerJoin(items, eq(items.id, stockTransferItems.stockItemId))
    .where(
      and(
        posted,
        active(source),
        active(dest),
        active(items),
        key === "item_transfers"
          ? eq(items.id, requirePresent(f.stockItemId))
          : eq(stockTransferItems.transferId, requirePresent(f.transferId)),
        filter(stockTransferItems.id, items.code, items.name)
      )
    )
    .orderBy(stockTransferItems.id)
    .limit(limit + 1)
    .offset(offset);
}
async function loadAdjustmentLinesPage({ tx, key, limit, offset, f, active, filter, posted }: PageScope): PageRows {
  return tx
    .select({
      id: stockAdjustmentItems.id,
      adjustmentId: stockAdjustmentItems.adjustmentId,
      stockItemId: stockAdjustmentItems.stockItemId,
      code: items.code,
      quantity: stockAdjustmentItems.quantity,
      locationId: locations.id,
      type: adjustments.adjustmentType,
    })
    .from(stockAdjustmentItems)
    .innerJoin(adjustments, eq(adjustments.id, stockAdjustmentItems.adjustmentId))
    .innerJoin(vouchers, eq(vouchers.id, adjustments.voucherId))
    .innerJoin(locations, eq(locations.id, adjustments.locationId))
    .innerJoin(items, eq(items.id, stockAdjustmentItems.stockItemId))
    .where(
      and(
        posted,
        active(locations),
        active(items),
        key === "item_adjustments"
          ? eq(items.id, requirePresent(f.stockItemId))
          : eq(stockAdjustmentItems.adjustmentId, requirePresent(f.adjustmentId)),
        filter(stockAdjustmentItems.id, items.code, items.name)
      )
    )
    .orderBy(stockAdjustmentItems.id)
    .limit(limit + 1)
    .offset(offset);
}
const pages = new Map<string, (scope: PageScope) => PageRows>([
  ["item_inventory", loadInventoryPage],
  ["sale_lines", loadSaleLinesPage],
  ["transfer_lines", loadTransferLinesPage],
  ["adjustment_lines", loadAdjustmentLinesPage],
  ["supplier_orders", loadPurchasesPage],
  ["container_lines", loadPurchaseLinesPage],
  ["item_purchases", loadPurchaseLinesPage],
  ["item_sales", loadSaleLinesPage],
  ["item_transfers", loadTransferLinesPage],
  ["item_adjustments", loadAdjustmentLinesPage],
  ["customers", loadCustomersPage],
  ["suppliers", loadSuppliersPage],
  ["proformas", loadProformasPage],
  ["accounts", loadAccountsPage],
  ["banks", loadBanksPage],
  ["rates", loadRatesPage],
  ["journal", loadLedgerPage],
  ["ledger", loadLedgerPage],
  ["daybook", loadSalesPage],
  ["vouchers", loadSalesPage],
  ["optional", loadSalesPage],
  ["sales", loadSalesPage],
  ["stock", loadStockPage],
  ["aliases", loadAliasesPage],
  ["locations", loadLocationsPage],
  ["inventory", loadInventoryPage],
  ["containers", loadContainersPage],
  ["container_orders", loadPurchasesPage],
  ["purchases", loadPurchasesPage],
  ["purchase_lines", loadPurchaseLinesPage],
  ["transfers", loadTransfersPage],
  ["adjustments", loadAdjustmentsPage],
]);
export async function erpRows(tx: DbTransaction, key: string, c: number, input: QueryInput): PageRows {
  const read = pages.get(key);
  if (!read) throw Error("Unbound ERP query");
  return read(pageScope(tx, key, c, input));
}
