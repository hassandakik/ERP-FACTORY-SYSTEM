// Extracted from ./registerPosSaleCreateRoute.ts
import type { Request } from "express";
import { and, eq, inArray } from "drizzle-orm";
import { factoryBales, factoryPosSaleItems } from "@shared/schema";
import type { DbTransaction } from "../../../../db";
import { postFactoryPosCogsTx } from "../../../../services/accounting/perpetualInventory/factoryPosCogs";
import { posSaleBalesCostTx, recordPosSaleBalesTx } from "../../../../services/factory/factoryPosSaleBales";
import { postFactoryPosReceiptTx } from "../../../../services/accounting/factoryPosReceipt";
import { writeAuditEvent } from "../../../../services/audit/auditService";
import { claimRefSacForSaleTx, lockRefSacsForSaleTx } from "../../../../services/factory/refSacPos";
import { postingInput } from "./sale-write-amounts";
import {
  insertSaleDaybookTx,
  insertSaleRecordTx,
  recordCreditBalanceTx,
  type SaleWriteContext,
} from "./posSaleCreateRecords";
import type { PreparedPosSale } from "./posSaleCreatePrepare";

type RefSacRow = Parameters<typeof claimRefSacForSaleTx>[3];
type RefSacs = Map<string, RefSacRow>;
type PosSaleItem = PreparedPosSale["items"][number];

function saleItemProduct(item: PosSaleItem, sack: RefSacRow | undefined) {
  if (!sack) {
    return { productId: item.productId || null, productName: item.productName, articleCode: item.articleCode || null };
  }
  return {
    productId: sack.productId,
    productName: sack.productName,
    articleCode: sack.articleCode || sack.productCode,
    refSacReference: sack.referenceNumber,
    refSacWeightKg: sack.weightKg,
  };
}

// 3. Mark N bales as SOLD (pick oldest available by id).
// FOR UPDATE serializes concurrent POS sales: a second sale that
// tries to grab the same rows will block on the locked rows, then
// re-evaluate the WHERE after the first transaction commits and
// correctly skip the now-SOLD rows. If we cannot find as many
// physical bales as the line item claims, abort the entire sale
// so the customer is never billed for inventory that doesn't exist.
async function sellOldestBalesTx(ctx: SaleWriteContext, item: PosSaleItem, qty: number) {
  const { tx, sale } = ctx;
  const availableBales = await tx
    .select({ id: factoryBales.id })
    .from(factoryBales)
    .where(
      and(
        eq(factoryBales.companyId, sale.companyId),
        eq(factoryBales.productId, item.productId),
        eq(factoryBales.erpLocationId, sale.locationId),
        eq(factoryBales.status, "IN_STOCK")
      )
    )
    .orderBy(factoryBales.id)
    .limit(qty)
    .for("update");
  if (availableBales.length < qty) {
    throw new Error(
      `INSUFFICIENT_BALE_STOCK: requested ${qty} bale(s) of "${item.productName || item.articleCode || item.productId}" at this location, only ${availableBales.length} available`
    );
  }
  const baleIds = availableBales.map((b) => b.id);
  await tx
    .update(factoryBales)
    .set({ status: "SOLD", updatedAt: new Date() })
    .where(and(eq(factoryBales.companyId, sale.companyId), inArray(factoryBales.id, baleIds)));
  return baleIds;
}

/** 2. Create sale items; returns the bales the sale took. */
async function insertSaleItemsTx(ctx: SaleWriteContext, refSacs: RefSacs | null) {
  const { tx, sale } = ctx;
  const soldBaleIds: number[] = [];
  for (const [index, item] of sale.items.entries()) {
    const { qty, price } = sale.lines[index];
    const sack = item.refSacReference ? refSacs?.get(item.refSacReference) : undefined;
    if (item.refSacReference && !sack) throw new Error("REF SAC stock link missing.");
    await tx.insert(factoryPosSaleItems).values({
      saleId: ctx.saleId,
      companyId: sale.companyId,
      ...saleItemProduct(item, sack),
      quantity: qty,
      unitPrice: price.toFixed(2),
      totalAmount: price.times(qty).toFixed(2),
      currencyCode: sale.currencyCode || "USD",
    });

    if (sack) {
      await claimRefSacForSaleTx(tx, sale.companyId, ctx.saleId, sack);
      continue;
    }
    if (item.productId && sale.locationId) soldBaleIds.push(...(await sellOldestBalesTx(ctx, item, qty)));
  }
  return soldBaleIds;
}

async function auditRefSacSaleTx(ctx: SaleWriteContext, req: Request, refSacs: RefSacs) {
  const refContext = ctx.sale.refContext;
  if (!refContext) return;
  await writeAuditEvent(
    {
      action: "create",
      userId: refContext.userId,
      username: req.session.username || refContext.userId,
      companyId: ctx.sale.companyId,
      tableName: "factory_pos_sales",
      recordId: ctx.saleId,
      recordIdentifier: ctx.saleNumber,
      changes: {
        hasRefSacs: { new: true },
        items: {
          new: [...refSacs.values()].map((sack) => ({
            reference: sack.referenceNumber,
            weightKg: sack.weightKg,
            sellingPrice: sack.sellingPrice,
            productId: sack.productId,
          })),
        },
      },
    },
    ctx.tx
  );
}

/** Every write of one POS sale, inside the durable financial operation's transaction. */
export async function createFactoryPosSaleTx(
  tx: DbTransaction,
  req: Request,
  sale: PreparedPosSale,
  saleNumber: string
) {
  const { companyId, refContext, refLocation } = sale;
  const refSacs =
    refContext && refLocation ? await lockRefSacsForSaleTx(tx, refContext, refLocation, sale.refs, sale.items) : null;
  // 1. Create sale record
  const row = await insertSaleRecordTx(tx, sale, saleNumber);
  const ctx: SaleWriteContext = { tx, sale, saleId: row.id, saleNumber };
  const soldBaleIds = await insertSaleItemsTx(ctx, refSacs);
  await insertSaleDaybookTx(ctx);
  await recordCreditBalanceTx(ctx);

  // 5b. The sale's ledger voucher FPOS-RCPT-{sale} (wave 8.4 continuation):
  // Cr sales income for the full sale; Dr cash for what was received less
  // the deductions, Dr each deduction, Dr the customer's ledger for the
  // unpaid part of a credit sale; normalized at the sale-date rate.
  await postFactoryPosReceiptTx(
    tx,
    postingInput(
      companyId,
      row,
      { customerName: sale.customerName, currencyCode: sale.currencyCode, cashAccountId: sale.cashAccountId },
      sale.parsedCustomerId,
      sale.rate,
      sale.posting
    )
  );

  // Wave 11: the sale records the bales it took, so a void or an edit puts
  // back exactly those; its cost of sales is their cost (wave 8.4 journal).
  await recordPosSaleBalesTx(tx, companyId, row.id, soldBaleIds);
  await postFactoryPosCogsTx(tx, {
    companyId,
    saleId: row.id,
    voucherDate: String(row.txDate),
    cost: await posSaleBalesCostTx(tx, companyId, row.id),
  });

  if (refContext && refSacs) await auditRefSacSaleTx(ctx, req, refSacs);
  return { value: row, resultReference: row.id };
}
