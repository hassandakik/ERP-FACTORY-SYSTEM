import { and, eq, sql } from "drizzle-orm";
import {
  containerOffloads,
  containerOffloadItems,
  containers,
  ledgerAccounts,
  voucherEntries,
  vouchers,
} from "@shared/schema";
import type { DbTransaction } from "../../db";
import { toMoney, sumMoney } from "../../lib/money";
import { isPerpetualInventoryActive } from "../accounting/perpetualInventory/cutover";
import { parseContainerChargeVoucherNumber } from "./offload-lifecycle/charge-voucher-sync";
import { sourceRefuse } from "../accounting/managementSourceRevisions";
import { dateOnly } from "../accounting/voucherCorrectionHelpers";
import { readLinkedChargeSource } from "./closedLinkedChargeSource";

/** The correction being reviewed: company, receipt, original charge and dates. */
export type OffloadCostContext = {
  companyId: number;
  offloadId: number;
  voucherId: number;
  through: string;
  date: string;
};
export type OffloadCostItem = { id?: number; stockItemId: number; quantity: string; valueMoved: string | null };
type LinkedChargeSource = Awaited<ReturnType<typeof readLinkedChargeSource>>;
export type OffloadCostSource = {
  linked: LinkedChargeSource | null;
  container: { id: number; containerNumber: string };
  totalBales: string | number | null;
  items: OffloadCostItem[];
};
type Voucher = typeof vouchers.$inferSelect;
type VoucherEntry = typeof voucherEntries.$inferSelect;
type ChargeRef = { prefix: string; containerNumber: string };

async function loadLinkedCostSourceTx(tx: DbTransaction, ctx: OffloadCostContext): Promise<OffloadCostSource> {
  const linked = await readLinkedChargeSource(tx, ctx.companyId, {
    receiptId: -ctx.offloadId,
    voucherId: ctx.voucherId,
    through: ctx.through,
    lock: true,
  });
  const items = linked.items;
  const totalBales = sumMoney(items.map((i) => i.quantity)).toFixed(3);
  if (await isPerpetualInventoryActive(tx, ctx.companyId, ctx.date))
    sourceRefuse("Receipt accounting basis changed; a reviewed perpetual correction is required.");
  return { linked, container: { id: linked.containerId, containerNumber: linked.containerNumber }, totalBales, items };
}

async function isContainerDeletedTx(tx: DbTransaction, containerId: number, companyId: number) {
  const r = await tx.execute(
    sql`SELECT deleted_at IS NOT NULL AS deleted FROM containers WHERE id=${containerId} AND company_id=${companyId}`
  );
  return r.rows[0]?.deleted === true;
}

async function loadOwnedCostSourceTx(tx: DbTransaction, ctx: OffloadCostContext): Promise<OffloadCostSource> {
  const { companyId, offloadId, through } = ctx;
  const [offload] = await tx.select().from(containerOffloads).where(eq(containerOffloads.id, offloadId)).for("update");
  if (!offload || offload.optional) sourceRefuse("An active owned offload is required.");
  const [ownedContainer] = await tx
    .select()
    .from(containers)
    .where(and(eq(containers.id, offload.containerId), eq(containers.companyId, companyId)))
    .for("update");
  const deleted = ownedContainer ? await isContainerDeletedTx(tx, ownedContainer.id, companyId) : true;
  if (
    !ownedContainer ||
    deleted ||
    ownedContainer.status !== "OFFLOADED" ||
    !ownedContainer.offloadDate ||
    ownedContainer.offloadDate > through
  )
    sourceRefuse("Choose an offload in the closed period.");
  const blocked =
    await tx.execute(sql`SELECT (SELECT count(*) FROM container_offloads WHERE container_id=${ownedContainer.id})<>1
 OR EXISTS(SELECT 1 FROM intercompany_trades WHERE physical_container_id=${ownedContainer.id} AND (source_company_id=${companyId} OR destination_company_id=${companyId})) AS blocked`);
  if (blocked.rows[0]?.blocked)
    sourceRefuse("Multiple offloads or linked-company receipts require their own reviewed cost allocation.");
  const items = await tx
    .select()
    .from(containerOffloadItems)
    .where(eq(containerOffloadItems.offloadId, offloadId))
    .orderBy(containerOffloadItems.stockItemId)
    .for("update");
  return { linked: null, container: ownedContainer, totalBales: offload.totalBales, items };
}

/** A negative offload ID denotes an immutable destination receipt, never a source PO. */
export function loadOffloadCostSourceTx(tx: DbTransaction, ctx: OffloadCostContext) {
  return ctx.offloadId < 0 ? loadLinkedCostSourceTx(tx, ctx) : loadOwnedCostSourceTx(tx, ctx);
}

function isLiveUsdCharge(original: Voucher | undefined): original is Voucher {
  return (
    !!original &&
    !original.deletedAt &&
    !original.optional &&
    original.currency === "USD" &&
    ["Payment", "Journal"].includes(original.voucherType) &&
    original.reversalOfVoucherId == null
  );
}

function isClosedChargeDate(original: Voucher, through: string) {
  const date = dateOnly(original.effectiveDate ?? original.voucherDate);
  return !!date && date <= through;
}

function checkLinkedChargePayment(linked: LinkedChargeSource | null, original: Voucher) {
  if (
    linked &&
    (original.sourceModule !== "INTERCOMPANY_CONTAINER" ||
      original.voucherType !== "Payment" ||
      !toMoney(original.totalAmount).eq(linked.amount))
  )
    sourceRefuse("Mapped receipt charge payment does not match the original posted amount.");
}

/** Locks the original landing charge voucher and refuses anything but an
 * unreversed closed-period USD charge for this container. */
export async function loadOriginalChargeVoucherTx(
  tx: DbTransaction,
  ctx: OffloadCostContext,
  source: OffloadCostSource
) {
  const { companyId, voucherId } = ctx;
  const { linked } = source;
  const [original] = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, companyId)))
    .for("update");
  const parsed: ChargeRef | null = linked
    ? { prefix: linked.prefix, containerNumber: linked.containerNumber }
    : parseContainerChargeVoucherNumber(original?.voucherNumber);
  if (
    !isLiveUsdCharge(original) ||
    !parsed ||
    parsed.containerNumber !== source.container.containerNumber ||
    !isClosedChargeDate(original, ctx.through)
  )
    sourceRefuse("An exact original USD landing charge voucher is required.");
  checkLinkedChargePayment(linked, original);
  const reverse = await tx.execute(
    sql`SELECT 1 FROM vouchers WHERE company_id=${companyId} AND reversal_of_voucher_id=${voucherId} AND deleted_at IS NULL LIMIT 1`
  );
  if (reverse.rows.length) sourceRefuse("Original charge has been reversed.");
  return { original, parsed };
}

function isBrokenPairShape(entries: VoucherEntry[], debit: VoucherEntry[], credit: VoucherEntry[]) {
  return (
    entries.length !== 2 ||
    debit.length !== 1 ||
    credit.length !== 1 ||
    !debit[0].ledgerAccountId ||
    !credit[0].ledgerAccountId ||
    debit[0].ledgerAccountId === credit[0].ledgerAccountId
  );
}

function hasPartyOrForeignLine(entries: VoucherEntry[]) {
  return entries.some(
    (e) =>
      e.bankAccountId ||
      e.customerId ||
      e.supplierId ||
      e.employeeId ||
      e.factorySupplierId ||
      e.fixedAssetId ||
      (e.transactionCurrency ?? "USD") !== "USD"
  );
}

function pairMatchesTotal(debit: VoucherEntry, credit: VoucherEntry, total: string | null) {
  return (
    toMoney(debit.baseDebitAmount ?? debit.debitAmount).eq(total ?? 0) &&
    toMoney(credit.baseCreditAmount ?? credit.creditAmount).eq(total ?? 0)
  );
}

async function readExpenseFundingPairTx(tx: DbTransaction, ctx: OffloadCostContext, total: string | null) {
  const entries = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, ctx.companyId), eq(voucherEntries.voucherId, ctx.voucherId)));
  const debit = entries.filter((e) => toMoney(e.baseDebitAmount ?? e.debitAmount).gt(0)),
    credit = entries.filter((e) => toMoney(e.baseCreditAmount ?? e.creditAmount).gt(0));
  if (
    isBrokenPairShape(entries, debit, credit) ||
    hasPartyOrForeignLine(entries) ||
    !pairMatchesTotal(debit[0], credit[0], total)
  )
    sourceRefuse("The original landing charge does not have a verified single expense and funding pair.");
  const expense = debit[0].ledgerAccountId;
  const funding = credit[0].ledgerAccountId;
  if (!expense || !funding)
    sourceRefuse("The original landing charge does not have a verified single expense and funding pair.");
  return { expense, funding };
}

/** The original charge must be a single verified expense debit and funding credit. */
export async function verifyChargeAccountsTx(
  tx: DbTransaction,
  ctx: OffloadCostContext,
  original: Voucher,
  linked: LinkedChargeSource | null
) {
  const { expense, funding } = await readExpenseFundingPairTx(tx, ctx, original.totalAmount);
  const accounts = await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.companyId, ctx.companyId));
  if (
    !accounts.some(
      (a) => a.id === expense && !a.deletedAt && /expense|purchases/i.test(a.accountType + " " + a.code)
    ) ||
    !accounts.some((a) => a.id === funding && !a.deletedAt)
  )
    sourceRefuse("Original charge accounts cannot be verified.");
  if (linked && !accounts.some((a) => a.id === expense && a.code === linked.expenseCode))
    sourceRefuse("Original linked expense account does not match the mapped charge kind.");
  return { expense, funding };
}

export function assertCompleteOffloadEvidence(items: OffloadCostItem[], totalBales: string | number | null) {
  if (
    !items.length ||
    items.some((i) => !toMoney(i.quantity).gt(0) || i.valueMoved == null) ||
    new Set(items.map((i) => i.stockItemId)).size !== items.length ||
    !sumMoney(items.map((i) => i.quantity)).eq(totalBales ?? 0)
  )
    sourceRefuse("Original offload quantities and exact cost evidence are incomplete.");
}
