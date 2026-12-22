import {
  blocked,
  companyPolicy,
  purchaseSupplier,
  purchaseConflict,
  purchaseLedger,
  purchaseMappings,
  purchaseOrdersWithCharges,
} from "./purchaseImportValidation";

import { approvedRate, valuedPurchase, nativeOrder, persistMappings, verifyNewCodes } from "./purchaseExtensions";
import { requirePresent } from "../../lib/requirePresent";
import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import ExcelJS from "exceljs";
import { and, eq, inArray, sql } from "drizzle-orm";
import { connectorTransaction } from "./connectorTransaction";
import type { PoolClient } from "pg";

import {
  companies,
  containerCharges,
  containers,
  importLogs,
  poLineItems,
  purchaseOrders,
  roleFeaturePermissions,
  stockItems,
  userCompanyRoles,
  userFeatureOverrides,
  users,
  vouchers,
} from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { applyUserFeatureOverrides, isUserOverrideEligibleRole } from "@shared/userAccessOverrides";
import type { DbTransaction } from "../../db";
import { buildPermissionMap, canAccessModule, canPerformAction } from "../../lib/permissionHelpers";
import { assertXlsxZipWithinLimits } from "../../lib/uploadedWorkbook";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { syncPurchaseOrderGitTx } from "../accounting/perpetualInventory/stockReceipts";
import { writeAuditEvent } from "../audit/auditService";
import type {
  BlockedPurchasePlan,
  PurchasePlan,
  PurchaseDocument,
  PurchaseRequest,
  PurchasingServices,
  ReadyPurchasePlan,
  WorkbookLimits,
} from "hmd-system-connector/purchasing";

type ConnectorActor = { employeeId: string };

const DISALLOWED_ROLES = new Set(["POS", "View Only", "Create Only"]);
const CHARGES = ["freight", "surcharge", "fumigation", "documentCharges", "discount", "otherCharges"] as const;

function tx(context: unknown): DbTransaction {
  if (!context || typeof (context as PoolClient).query !== "function") throw new Error("HMD transaction required");
  return connectorTransaction(context as PoolClient);
}

function stableRevision(value: unknown): string {
  const stable = (child: unknown): unknown => {
    if (Array.isArray(child)) return child.map(stable);
    if (child && typeof child === "object") {
      return Object.fromEntries(
        Object.entries(child as Record<string, unknown>)
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([key, item]) => [key, stable(item)])
      );
    }
    return child;
  };
  return `hmd-${createHash("sha256")
    .update(JSON.stringify(stable(value)))
    .digest("hex")}`;
}

async function authorizeImport(
  context: unknown,
  actor: ConnectorActor,
  companyId: number,
  request: PurchaseRequest
): Promise<boolean> {
  if (!validImporter(actor, companyId)) return false;
  const database = tx(context);
  const [membership] = await database
    .select({ active: users.active, role: userCompanyRoles.role, posViewOnly: userCompanyRoles.posViewOnly })
    .from(userCompanyRoles)
    .innerJoin(users, eq(users.id, userCompanyRoles.userId))
    .where(and(eq(userCompanyRoles.userId, actor.employeeId), eq(userCompanyRoles.companyId, companyId)))
    .for("share")
    .limit(1);
  if (!membership?.active || membership.posViewOnly || DISALLOWED_ROLES.has(membership.role)) return false;
  if ((request.newItems || request.newAliases) && !["Admin", "Developer"].includes(membership.role)) return false;
  const rows = await database
    .select({
      role: roleFeaturePermissions.role,
      featureKey: roleFeaturePermissions.featureKey,
      enabled: roleFeaturePermissions.enabled,
    })
    .from(roleFeaturePermissions)
    .where(and(eq(roleFeaturePermissions.companyId, companyId), eq(roleFeaturePermissions.role, membership.role)))
    .for("share");
  const overrides = isUserOverrideEligibleRole(membership.role)
    ? await database
        .select({ featureKey: userFeatureOverrides.featureKey, enabled: userFeatureOverrides.enabled })
        .from(userFeatureOverrides)
        .where(and(eq(userFeatureOverrides.companyId, companyId), eq(userFeatureOverrides.userId, actor.employeeId)))
        .for("share")
    : [];
  const permissions = applyUserFeatureOverrides(buildPermissionMap(rows, membership.role), membership.role, overrides);
  return (
    canAccessModule(membership.role, "mod_inventory", permissions) &&
    canPerformAction(membership.role, "act_import_data", permissions)
  );
}

function assertZipLimits(buffer: Buffer, limits: WorkbookLimits): void {
  assertXlsxZipWithinLimits(buffer);
  const searchFrom = Math.max(0, buffer.length - 22 - 0xffff);
  let end = -1;
  for (let offset = buffer.length - 22; offset >= searchFrom; offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) {
      end = offset;
      break;
    }
  }
  if (end < 0) throw new Error("Invalid XLSX central directory");
  const entries = buffer.readUInt16LE(end + 10);
  if (entries > limits.maxZipEntries) throw new Error("XLSX has too many parts");
  let offset = buffer.readUInt32LE(end + 16);
  let expanded = 0;
  for (let index = 0; index < entries; index += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error("Invalid XLSX part");
    expanded += buffer.readUInt32LE(offset + 24);
    if (expanded > limits.maxExpandedBytes) throw new Error("XLSX expands beyond the import limit");
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const name = buffer
      .subarray(offset + 46, offset + 46 + nameLength)
      .toString("utf8")
      .toLowerCase();
    if (/vba|activex|external\s*links?|embeddings?|oleobject|customui/.test(name)) {
      throw new Error("Active or externally linked XLSX content is not supported");
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
}

async function decodeXlsx(_context: unknown, bytes: Uint8Array, limits: WorkbookLimits): Promise<readonly string[][]> {
  const buffer = Buffer.from(bytes);
  if (buffer.length > limits.maxFileBytes) throw new Error("XLSX is too large");
  assertZipLimits(buffer, limits);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(new Uint8Array(buffer).buffer, {
    ignoreNodes: ["dataValidations", "conditionalFormatting", "extLst"],
    maxRows: limits.maxRows,
    maxCols: limits.maxColumns,
  } as Partial<ExcelJS.XlsxReadOptions>);
  const visible = workbook.worksheets.filter((sheet) => sheet.state === "visible");
  if (visible.length !== 1 || workbook.worksheets.length !== 1)
    throw new Error("Exactly one visible worksheet is required");
  const sheet = visible[0];
  if (sheet.rowCount > limits.maxRows || sheet.columnCount > limits.maxColumns)
    throw new Error("Worksheet exceeds import limits");
  const rows: string[][] = [];
  sheet.eachRow({ includeEmpty: true }, (source, rowNumber) => {
    const row: string[] = [];
    source.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
      row[columnNumber - 1] = workbookCellText(cell.value);
      if ((row[columnNumber - 1] ?? "").length > limits.maxCellChars) throw new Error("XLSX cell is too long");
    });
    rows[rowNumber - 1] = row;
  });
  return rows;
}

async function planPurchase(
  ...args: Parameters<PurchasingServices<unknown>["planPurchase"]>
): Promise<ReadyPurchasePlan | BlockedPurchasePlan> {
  const [context, actor, companyId, request, document, fileSha256] = args;
  if (!(await authorizeImport(context, actor, companyId, request))) return blocked(0, "supplier_not_allowed");
  const database = tx(context);
  const policy = await companyPolicy(database, companyId);
  if (policy) return policy;
  const source = await purchaseSupplier(database, companyId, request, document);
  if (source.status === "blocked") return source;
  const { orderNumbers, supplier } = source;
  const conflict = await purchaseConflict(database, companyId, fileSha256, request, orderNumbers);
  if (conflict) return conflict;
  const ledger = await purchaseLedger(database, companyId, request);
  if (ledger.status === "blocked") return ledger;
  const { accounts } = ledger;
  if (!(await approvedRate(database, companyId, request.importDate, request.currency, request.exchangeRate)))
    return blocked(0, "invalid_amount");
  const aliasTargets = await verifyNewCodes(database, companyId, request, document);
  if (!aliasTargets) return blocked(0, "ambiguous_alias");
  const mapped = await purchaseMappings(database, companyId, document, request);
  if (mapped.status === "blocked") return mapped;
  const { mappings } = mapped;
  const valued = valuedPurchase(request, document);
  const allocation = purchaseOrdersWithCharges(valued.document, orderNumbers);
  if (allocation.status === "blocked") return allocation;
  const { orders } = allocation;
  const journal = orders.flatMap((order) => {
    const voucherKey = stableRevision({ fileSha256, poNumber: order.poNumber });
    return [
      { voucherKey, accountId: accounts[0].id, side: "debit" as const, amount: order.grandTotal },
      { voucherKey, accountId: supplier.id, side: "credit" as const, amount: order.grandTotal },
    ];
  });
  const revisionBasis = {
    aliasTargets,
    companyId,
    supplierId: supplier.id,
    request,
    fileSha256,
    mappings,
    orders,
    journal,
    purchasesAccountId: accounts[0].id,
  };
  return {
    status: "ready",
    supplierCode: supplier.code,
    mappings,
    orders,
    journal,
    effectRevision: stableRevision(revisionBasis),
  };
}

async function postAtomically(
  context: unknown,
  actor: Parameters<PurchasingServices<unknown>["postAtomically"]>[1],
  companyId: number,
  plan: PurchasePlan,
  idempotencyKey: string
): Promise<{ receiptId: string }> {
  if (!(await authorizeImport(context, actor, companyId, plan.request))) throw new Error("HMD import access revoked");
  const database = tx(context);
  await database.execute(sql`SELECT pg_advisory_xact_lock(hashtext('hmd-purchase-import'), ${companyId})`);
  const fresh = await planPurchase(context, actor, companyId, plan.request, plan.document, plan.fileSha256);
  if (fresh.status !== "ready" || fresh.effectRevision !== plan.canonicalPlan.effectRevision)
    throw new Error("HMD purchase plan changed");
  const resolved = await persistMappings(database, companyId, actor.employeeId, {
    r: plan.request,
    doc: plan.document,
    fresh,
  });
  const supplier = await lockPurchase(database, companyId, plan, resolved);
  const purchasesAccountId = requirePresent(fresh.journal.find((line) => line.side === "debit")).accountId;
  const { container, log } = await recordPurchase(
    database,
    companyId,
    { ...plan, document: valuedPurchase(plan.request, plan.document).document },
    supplier
  );
  const ids: number[] = [];
  const ctx = {
    database,
    companyId,
    actor,
    plan,
    fresh: resolved,
    supplier,
    container,
    log,
    idempotencyKey,
    purchasesAccountId,
  };
  for (const order of fresh.orders) {
    const purchaseOrder = await createOrder(ctx, order);
    ids.push(purchaseOrder.id);
  }
  return { receiptId: ids.length === 1 ? `purchase-${ids[0]}` : `purchase-container-${container.id}` };
}

export function createHmdPurchaseImportServices(input: { erpCommit: string }): PurchasingServices<unknown> {
  if (!/^[a-f0-9]{40}$/.test(input.erpCommit)) throw new Error("Invalid HMD ERP revision");
  return Object.freeze({ decodeXlsx, authorizeImport, planPurchase, postAtomically });
}

function workbookCellText(value: ExcelJS.CellValue) {
  if (value === null || value === undefined) return "";
  if (typeof value !== "object") return String(value);
  if (value instanceof Date || "formula" in value || "sharedFormula" in value || "hyperlink" in value)
    throw new Error("Dates, formulas and hyperlinks are not supported in purchase workbooks");
  if ("richText" in value) return value.richText.map((run) => run.text).join("");
  throw new Error("Unsupported XLSX cell type");
}

async function lockPurchase(database: DbTransaction, companyId: number, plan: PurchasePlan, fresh: ReadyPurchasePlan) {
  const [company] = await database.select().from(companies).where(eq(companies.id, companyId)).for("update").limit(1);
  const [supplier] = await database
    .select()
    .from(companyScopedSuppliers)
    .where(and(eq(companyScopedSuppliers.id, plan.request.supplierId), eq(companyScopedSuppliers.companyId, companyId)))
    .for("update")
    .limit(1);
  if (!company?.active || !supplier?.active || supplier.deletedAt) throw new Error("HMD purchase scope changed");
  const mappedIds = [...new Set(fresh.mappings.map((mapping) => mapping.stockItemId))];
  const lockedStock = await database
    .select({ id: stockItems.id })
    .from(stockItems)
    .where(and(eq(stockItems.companyId, companyId), inArray(stockItems.id, mappedIds)))
    .orderBy(stockItems.id)
    .for("share");
  if (lockedStock.length !== mappedIds.length) throw new Error("HMD purchase stock mapping changed");

  return supplier;
}

async function recordPurchase(
  database: DbTransaction,
  companyId: number,
  plan: PurchasePlan,
  supplier: { id: number }
) {
  const [container] = await database
    .insert(containers)
    .values({
      companyId,
      containerNumber: plan.request.containerNumber,
      supplierId: supplier.id,
      status: "OTW",
      importDate: plan.request.importDate,
      itemsTotal: plan.document.itemsTotal,
      chargesTotal: plan.document.chargesTotal,
      grandTotal: plan.document.grandTotal,
    })
    .returning();
  const chargeRows = CHARGES.filter((key) => new Decimal(plan.document.charges[key]).gt(0)).map((key) => ({
    containerId: container.id,
    chargeType: key,
    amount: plan.document.charges[key],
  }));
  if (chargeRows.length) await database.insert(containerCharges).values(chargeRows);
  const [log] = await database
    .insert(importLogs)
    .values({
      fileName: `hmd-${plan.request.fileId}.xlsx`,
      fileHash: plan.fileSha256,
      rowCount: plan.document.items.length,
      containerId: container.id,
      status: "Success",
    })
    .returning();
  return { container, log };
}

async function verifyPurchaseVoucher(
  database: DbTransaction,
  companyId: number,
  voucherId: number,
  grandTotal: string
) {
  const [voucher] = await database
    .select({
      id: vouchers.id,
      total: vouchers.totalAmount,
      currency: vouchers.currency,
      optional: vouchers.optional,
      deletedAt: vouchers.deletedAt,
    })
    .from(vouchers)
    .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, companyId)))
    .limit(1);
  if (
    !voucher ||
    voucher.deletedAt ||
    voucher.optional ||
    voucher.currency !== "USD" ||
    !new Decimal(voucher.total).eq(grandTotal)
  )
    throw new Error("HMD purchase accounting readback failed");
}

async function postVoucher(ctx: PurchaseContext, order: ReadyPurchasePlan["orders"][number]) {
  const { database, companyId, plan, fresh, supplier, actor, idempotencyKey, purchasesAccountId } = ctx;
  const description = `HMD purchase ${order.poNumber} - Container ${plan.request.containerNumber}`;
  const posted = await postErpVoucherTx(database, {
    companyId,
    voucherType: "Purchase",
    voucherDate: plan.request.importDate,
    description,
    source: {
      type: "hmd-purchase-import",
      id: fresh.orders.length === 1 ? plan.fileSha256 : stableRevision({ file: plan.fileSha256, po: order.poNumber }),
    },
    actor: {
      userId: actor.employeeId,
      username: actor.employeeId,
      reason: `Approved HMD purchase import ${idempotencyKey}`,
    },
    lines: [
      { ledgerAccountId: purchasesAccountId, debit: order.grandTotal, narration: description },
      { supplierId: supplier.id, credit: order.grandTotal, narration: description },
    ],
  });
  if (posted.replayed) throw new Error("HMD purchase import already posted");
  return posted;
}

type PurchaseContext = {
  database: DbTransaction;
  companyId: number;
  actor: ConnectorActor;
  plan: PurchasePlan;
  fresh: ReadyPurchasePlan;
  supplier: { id: number };
  container: { id: number };
  log: { id: number };
  idempotencyKey: string;
  purchasesAccountId: number;
};

async function createOrder(ctx: PurchaseContext, order: ReadyPurchasePlan["orders"][number]) {
  const { database, companyId, plan, fresh, supplier, actor, container, log } = ctx;
  const posted = await postVoucher(ctx, order);
  const [purchaseOrder] = await database
    .insert(purchaseOrders)
    .values({
      companyId,
      poNumber: order.poNumber,
      containerId: container.id,
      supplierId: supplier.id,
      voucherId: posted.voucher.id,
      currency: plan.request.currency,
      ...nativeOrder(plan.request, plan.document, order.poNumber),
      status: "Open",
      itemsTotal: order.itemsTotal,
      ...order.charges,
      chargesEdited: CHARGES.some((key) => new Decimal(order.charges[key]).gt(0)),
      freightPaidBy: "supplier",
    })
    .returning();
  const byRow = new Map(fresh.mappings.map((mapping) => [mapping.row, mapping.stockItemId]));
  await database.insert(poLineItems).values(
    valuedPurchase(plan.request, plan.document)
      .document.items.filter((line) => line.poNumber === order.poNumber)
      .map((line) => ({
        poId: purchaseOrder.id,
        stockItemId: requirePresent(byRow.get(line.row)),
        itemName: line.itemName || line.barcode,
        quantity: line.quantity,
        rate: new Decimal(line.rate).toFixed(2),
        lineTotal: line.lineTotal,
        ...(plan.request.currency === "ZMW" ? nativeLine(plan.document, line.row) : {}),
      }))
  );
  await syncPurchaseOrderGitTx(database, companyId, purchaseOrder.id);
  await writeAuditEvent(
    {
      userId: actor.employeeId,
      username: actor.employeeId,
      companyId,
      action: "import",
      tableName: "purchase_orders",
      recordId: purchaseOrder.id,
      recordIdentifier: order.poNumber,
      reason: "Approved HMD purchase import",
      metadata: {
        containerId: container.id,
        voucherId: posted.voucher.id,
        importLogId: log.id,
        effectRevision: fresh.effectRevision,
      },
    },
    database
  );
  await verifyPurchaseVoucher(database, companyId, posted.voucher.id, order.grandTotal);
  return purchaseOrder;
}

function nativeLine(document: PurchaseDocument, row: number) {
  const item = requirePresent(document.items.find((x) => x.row === row));
  return { nativeRate: item.rate, nativeLineTotal: item.lineTotal };
}
function validImporter(actor: ConnectorActor, companyId: number) {
  return Boolean(actor?.employeeId) && Number.isSafeInteger(companyId) && companyId > 0;
}
