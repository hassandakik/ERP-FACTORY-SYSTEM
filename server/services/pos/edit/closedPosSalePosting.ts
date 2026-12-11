import { and, eq, isNull, sql } from "drizzle-orm";
import { bankAccounts, customers, ledgerAccounts, salesItems } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { toMoney } from "../../../lib/money";
import { inventoryUnitCost } from "../../../lib/inventoryMath";
import { postErpVoucherTx } from "../../accounting/erp-voucher-posting/erpVoucherPosting";
import { postSaleCogsTx } from "../../accounting/perpetualInventory/saleCogs";
import { posSaleLines, type PosLineTarget } from "../saleAccountingLines";
import {
  CLOSED_POS_PRICE_MODULE,
  CLOSED_POS_PRICE_SOURCE,
  ClosedPosPriceError,
} from "@shared/closedPosPriceCorrection";
import type { ClosedSaleLine } from "@shared/closedPosSaleCorrection";
import type { ValuedClosedLine } from "./closedPosSaleStock";
import type { VoucherRow } from "./posEditSaleTypes";

const keys = ["ledgerAccountId", "bankAccountId", "customerId"] as const;
export function samePayment(a: PosLineTarget, b: PosLineTarget) {
  return keys.every((k) => (a[k] ?? null) === (b[k] ?? null));
}
export async function resolveClosedSalePayment(
  tx: DbTransaction,
  companyId: number,
  old: PosLineTarget,
  oldCredit: boolean,
  body: { paymentAccountType: unknown; paymentAccountId: unknown; isCreditSale: unknown }
) {
  if (body.paymentAccountId == null && body.paymentAccountType == null) {
    if (body.isCreditSale != null && Boolean(body.isCreditSale) !== oldCredit)
      throw new ClosedPosPriceError("Select the new payment or customer account");
    return { payment: old, isCreditSale: oldCredit };
  }
  const id = Number(body.paymentAccountId),
    kind = String(body.paymentAccountType ?? "");
  if (!Number.isSafeInteger(id) || id <= 0 || !["cash", "bank", "credit", "ledger"].includes(kind))
    throw new ClosedPosPriceError("Invalid payment account");
  const isCreditSale = kind === "credit" || (kind === "ledger" && Boolean(body.isCreditSale));
  if (body.isCreditSale != null && Boolean(body.isCreditSale) !== isCreditSale)
    throw new ClosedPosPriceError("Credit sale and payment account disagree");
  if (kind === "bank") {
    if (id === old.bankAccountId && !oldCredit) return { payment: old, isCreditSale: false };
    const [bank] = await tx
      .select({ id: bankAccounts.id, currency: sql<string | null>`${bankAccounts}.currency` })
      .from(bankAccounts)
      .where(
        and(
          eq(bankAccounts.id, id),
          eq(bankAccounts.companyId, companyId),
          eq(bankAccounts.active, true),
          isNull(bankAccounts.deletedAt)
        )
      )
      .limit(1);
    if (!bank || (bank.currency ?? "USD") !== "USD") throw new ClosedPosPriceError("Select an active USD bank account");
    return { payment: { bankAccountId: id }, isCreditSale: false };
  }
  if (id === old.ledgerAccountId && isCreditSale === oldCredit) return { payment: old, isCreditSale };
  const [ledger] = await tx
    .select()
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.id, id),
        eq(ledgerAccounts.companyId, companyId),
        eq(ledgerAccounts.active, true),
        isNull(ledgerAccounts.deletedAt)
      )
    )
    .limit(1);
  if (!ledger) throw new ClosedPosPriceError("Payment account not found");
  if (isCreditSale) {
    const [customer] = await tx
      .select()
      .from(customers)
      .where(
        and(
          eq(customers.ledgerAccountId, id),
          eq(customers.companyId, companyId),
          eq(customers.active, true),
          isNull(customers.deletedAt)
        )
      )
      .limit(1);
    if (!customer) throw new ClosedPosPriceError("Select a linked customer receivable account");
    return { payment: { ledgerAccountId: id, customerId: customer.id }, isCreditSale: true };
  }
  if (String(ledger.accountType).trim().toLowerCase() !== "cash")
    throw new ClosedPosPriceError("Select a cash account");
  return { payment: { ledgerAccountId: id }, isCreditSale: false };
}
type PostingLine = Pick<
  ClosedSaleLine,
  "stockItemId" | "quantity" | "sellingPrice" | "totalSales" | "totalCost" | "valueMoved"
>;
export function correctionDeltaRows(lines: readonly ValuedClosedLine[]): PostingLine[] {
  return lines
    .filter(
      (l) =>
        !toMoney(l.quantityDelta).isZero() ||
        !toMoney(l.revenueDelta).isZero() ||
        !toMoney(l.costDelta).isZero() ||
        !toMoney(l.reliefDelta).isZero()
    )
    .map((l) => ({
      stockItemId: l.stockItemId,
      quantity: l.quantityDelta,
      sellingPrice: l.sellingPrice,
      totalSales: l.revenueDelta,
      totalCost: l.costDelta,
      valueMoved: l.reliefDelta,
    }));
}
function fullRows(lines: readonly ClosedSaleLine[], sign: 1 | -1): PostingLine[] {
  return lines.map((l) => {
    if (l.valueMoved === null) throw new ClosedPosPriceError("Full rebooking requires exact historical cost evidence");
    return {
      ...l,
      quantity: toMoney(l.quantity).times(sign).toFixed(3),
      totalSales: toMoney(l.totalSales).times(sign).toFixed(2),
      totalCost: toMoney(l.totalCost).times(sign).toFixed(2),
      valueMoved: toMoney(l.valueMoved).times(sign).toFixed(2),
    };
  });
}
/** All real sale/payment legs remain balanced. A zero-net stock substitution
 * or account transfer uses an explicit reversal/replacement pair; no dummy
 * balancing journal is posted. The signed item rows net to the actual delta. */
export async function postClosedSaleLegs(
  tx: DbTransaction,
  p: {
    original: VoucherRow;
    date: string;
    revision: number;
    oldLines: ClosedSaleLine[];
    newLines: ValuedClosedLine[];
    oldPayment: PosLineTarget;
    newPayment: PosLineTarget;
    oldCredit: boolean;
    newCredit: boolean;
    revenueAccountId: number;
    actor: { userId: string; username: string };
    delta: string;
  }
) {
  const { original, date, revision } = p;
  const post = async (
    rows: PostingLine[],
    payment: PosLineTarget,
    isCreditSale: boolean,
    suffix: string,
    label: string
  ) => {
    const total = rows.reduce((s, l) => s.plus(l.totalSales), toMoney(0));
    if (total.isZero()) throw new ClosedPosPriceError("Empty correction financial leg");
    const narration = label + " of " + original.voucherNumber;
    const posted = await postErpVoucherTx(tx, {
      companyId: original.companyId,
      voucherType: "Sales",
      voucherDate: date,
      effectiveDate: date,
      description: narration,
      locationId: original.locationId,
      currency: "USD",
      sourceModule: CLOSED_POS_PRICE_MODULE,
      lines: posSaleLines({
        grandTotal: total,
        payment,
        paymentNarration: narration,
        revenue: { target: { ledgerAccountId: p.revenueAccountId }, narration },
        currency: "USD",
      }),
      source: { type: CLOSED_POS_PRICE_SOURCE, id: String(original.id) + ":" + revision + suffix },
      actor: { ...p.actor, reason: narration },
      metadata: { isCreditSale },
    });
    if (posted.replayed) throw new ClosedPosPriceError("Correction was already posted; reload the original sale");
    await tx.insert(salesItems).values(
      rows.map((l) => ({
        voucherId: posted.voucher.id,
        stockItemId: l.stockItemId,
        quantity: l.quantity,
        sellingPrice: l.sellingPrice,
        costPrice: toMoney(l.quantity).isZero()
          ? "0.000000"
          : inventoryUnitCost(toMoney(l.totalCost).dividedBy(l.quantity).abs()),
        totalSales: l.totalSales,
        totalCost: l.totalCost,
        profit: toMoney(l.totalSales).minus(l.totalCost).toFixed(2),
        valueMoved: l.valueMoved,
      }))
    );
    const relieved = rows.reduce((s, l) => s.plus(l.valueMoved ?? 0), toMoney(0));
    await postSaleCogsTx(tx, {
      companyId: original.companyId,
      saleVoucherId: posted.voucher.id,
      saleVoucherNumber: posted.voucher.voucherNumber,
      voucherDate: date,
      locationId: original.locationId,
      relieved,
    });
    return posted.voucher;
  };
  if (samePayment(p.oldPayment, p.newPayment) && p.oldCredit === p.newCredit && !toMoney(p.delta).isZero()) {
    return [await post(correctionDeltaRows(p.newLines), p.oldPayment, p.oldCredit, "", "Closed-period POS difference")];
  }
  const next = p.newLines.flatMap((l) => (l.next ? [l.next] : []));
  if (!next.length) throw new ClosedPosPriceError("Cannot repost an empty sale");
  const reverse = await post(
    fullRows(p.oldLines, -1),
    p.oldPayment,
    p.oldCredit,
    ":reverse",
    "Closed-period POS reversal"
  );
  const replacement = await post(
    fullRows(next, 1),
    p.newPayment,
    p.newCredit,
    ":replace",
    "Closed-period POS replacement"
  );
  return [reverse, replacement];
}
