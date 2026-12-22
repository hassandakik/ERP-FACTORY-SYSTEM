import { allocatePoCharges } from "../../lib/poChargeAllocation";
import Decimal from "decimal.js";
import { and, eq, inArray, sql } from "drizzle-orm";

import {
  companies,
  containers,
  importLogs,
  ledgerAccounts,
  purchaseOrders,
  stockItemCodeAliases,
  stockItems,
} from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import type { DbTransaction } from "../../db";
import { isSupplierPartnerCompany } from "../accounting/perpetualInventory/linkedJournal";
import { assertPostingLedgerLeavesTx } from "../accounting/postableLedgerAccountPolicy";
import type {
  BlockedPurchasePlan,
  PurchaseDocument,
  PurchaseRequest,
  ReadyPurchasePlan,
} from "hmd-system-connector/purchasing";

type IssueCode = BlockedPurchasePlan["issues"][number]["code"];
export function blocked(row: number, code: IssueCode): BlockedPurchasePlan {
  return { status: "blocked", issues: [{ row, code }] };
}
export async function companyPolicy(database: DbTransaction, companyId: number) {
  const [company] = await database.select().from(companies).where(eq(companies.id, companyId)).for("share").limit(1);
  if (
    !company?.active ||
    company.companyType !== "erp" ||
    company.baseCurrency !== "USD" ||
    (await isSupplierPartnerCompany(database, companyId))
  ) {
    return blocked(0, "unsupported_company_policy");
  }
  return null;
}
export async function purchaseSupplier(
  database: DbTransaction,
  companyId: number,
  request: PurchaseRequest,
  document: PurchaseDocument
) {
  if (document.items.some((line) => new Decimal(line.rate).decimalPlaces() > 2)) return blocked(0, "invalid_amount");
  const orderNumbers = [...new Set(document.items.map((line) => line.poNumber))];
  if (!orderNumbers.length) return blocked(0, "unsupported_workflow");
  const [supplier] = await database
    .select()
    .from(companyScopedSuppliers)
    .where(and(eq(companyScopedSuppliers.id, request.supplierId), eq(companyScopedSuppliers.companyId, companyId)))
    .for("share")
    .limit(1);
  if (!supplier?.active || supplier.deletedAt || supplier.code !== document.supplierCode)
    return blocked(0, "supplier_mismatch");
  return { status: "ready" as const, orderNumbers, supplier };
}
export async function purchaseConflict(
  database: DbTransaction,
  companyId: number,
  fileSha256: string,
  request: PurchaseRequest,
  orderNumbers: string[]
) {
  const [duplicateLog] = await database
    .select({ id: importLogs.id })
    .from(importLogs)
    .where(eq(importLogs.fileHash, fileSha256))
    .limit(1);
  if (duplicateLog) return blocked(0, "duplicate_import");
  const [duplicateContainer] = await database
    .select({ id: containers.id })
    .from(containers)
    .where(eq(containers.containerNumber, request.containerNumber))
    .limit(1);
  if (duplicateContainer) return blocked(0, "container_conflict");
  const [duplicateOrder] = await database
    .select({ id: purchaseOrders.id })
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.companyId, companyId), inArray(purchaseOrders.poNumber, orderNumbers)))
    .limit(1);
  if (duplicateOrder) return blocked(0, "duplicate_import");
  return null;
}
export async function purchaseLedger(database: DbTransaction, companyId: number, request: PurchaseRequest) {
  const period = await database.execute<{ closed: boolean }>(sql`
    SELECT COALESCE(MAX(period_end_date) >= ${request.importDate}::date, false) AS closed
      FROM fiscal_period_closures WHERE company_id=${companyId} AND status='CLOSED'
  `);
  if (period.rows[0]?.closed) return blocked(0, "invalid_period");
  const accounts = await database
    .select()
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.code, "PURCHASES")))
    .for("share");
  if (accounts.length !== 1 || !accounts[0].active || accounts[0].deletedAt || accounts[0].accountType !== "Expense") {
    return blocked(0, "invalid_account");
  }
  await assertPostingLedgerLeavesTx(database, companyId, [accounts[0].id]);
  return { status: "ready" as const, accounts };
}
export async function purchaseMappings(
  database: DbTransaction,
  companyId: number,
  document: PurchaseDocument,
  request?: PurchaseRequest
) {
  const codes = document.items.map((line) => line.barcode);
  const direct = await database
    .select({ id: stockItems.id, code: stockItems.code, active: stockItems.active, deletedAt: stockItems.deletedAt })
    .from(stockItems)
    .where(and(eq(stockItems.companyId, companyId), inArray(stockItems.code, codes)))
    .for("share");
  const aliases = await database
    .select({
      alias: stockItemCodeAliases.aliasCode,
      stockItemId: stockItemCodeAliases.stockItemId,
      active: stockItems.active,
      deletedAt: stockItems.deletedAt,
    })
    .from(stockItemCodeAliases)
    .innerJoin(
      stockItems,
      and(eq(stockItems.id, stockItemCodeAliases.stockItemId), eq(stockItems.companyId, companyId))
    )
    .where(and(eq(stockItemCodeAliases.companyId, companyId), inArray(stockItemCodeAliases.aliasCode, codes)))
    .for("share");
  const mappings: ReadyPurchasePlan["mappings"][number][] = [];
  for (const line of document.items) {
    const exact = direct.filter((item) => item.code === line.barcode && item.active && !item.deletedAt);
    const alias = aliases.filter((item) => item.alias === line.barcode && item.active && !item.deletedAt);
    if (exact.length + alias.length === 0) {
      const mapping = proposedMapping(request, line.row);
      if (!mapping) return blocked(line.row, "unmapped");
      mappings.push(mapping);
      continue;
    }
    if (exact.length + alias.length > 1) return blocked(line.row, "ambiguous_alias");
    mappings.push({
      row: line.row,
      stockItemId: exact[0]?.id ?? alias[0].stockItemId,
      match: exact.length ? "code" : "alias",
    });
  }
  return { status: "ready" as const, mappings };
}
export function purchaseOrdersWithCharges(document: PurchaseDocument, orderNumbers: string[]) {
  // Preserve first appearance order, including the ERP allocator's residual cents.
  const splits = allocatePoCharges(
    orderNumbers.map((number) =>
      document.items.filter((line) => line.poNumber === number).map((line) => line.lineTotal)
    ),
    document.charges,
    false
  );
  const orders = orderNumbers.map((poNumber, index) => {
    const split = splits[index];
    return {
      poNumber,
      itemsTotal: split.itemsTotal.toFixed(2),
      grandTotal: split.grandTotal.toFixed(2),
      charges: {
        freight: split.freight.toFixed(2),
        surcharge: split.surcharge.toFixed(2),
        fumigation: split.fumigation.toFixed(2),
        documentCharges: split.documentCharges.toFixed(2),
        discount: split.discount.toFixed(2),
        otherCharges: split.otherCharges.toFixed(2),
      },
    };
  });
  if (
    splits.some((split) => !split.itemsTotal.gt(0) || !split.grandTotal.gt(0)) ||
    !splits.reduce((total, part) => total.plus(part.grandTotal), new Decimal(0)).eq(document.grandTotal)
  )
    return blocked(0, "invalid_amount");
  return { status: "ready" as const, orders };
}
function proposedMapping(request: PurchaseRequest | undefined, row: number) {
  const create = request?.newItems?.find((x) => x.row === row);
  const add = request?.newAliases?.find((x) => x.row === row);
  if (!create && !add) return null;
  return { row, stockItemId: add?.stockItemId ?? 0, match: add ? ("add_alias" as const) : ("create" as const) };
}
