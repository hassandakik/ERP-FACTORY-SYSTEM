import type { z } from "zod";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { spContainerLines, spContainers, stockItems, voucherEntries, vouchers } from "@shared/schema";
import { poSnapshot, poTotals, type PoRow } from "@shared/freshStartPo";
import { db, type DbTransaction } from "../../db";
import { editPostedFactoryVoucherTx, type FactoryVoucherEditActor } from "../factory/factoryVoucherCorrection";
import { usdLineAmounts } from "../factory/factory-voucher-posting/factoryVoucherPosting";
import { restateVoucherEntryAmountsTx } from "../accounting/replaceVoucherEntriesTx";
import { loadFundedContainer } from "../../routes/sp/loadFundedContainer";
import { GoldenCoastPhase8RouteError } from "../../routes/sp/spGoldenCoastRouteSupport";
import {
  assertPhase8Ready,
  resolveRoleAccounts,
} from "../../routes/sp/spGoldenCoastContainerOffloadRoutesValidateFundingAccount";
import type { freshStartRevision } from "../../routes/sp/golden-coast-container-offload/spGoldenCoastContainerOffloadRequestSchemas";

type Revision = z.infer<typeof freshStartRevision>;

function conflict(message: string): never {
  throw new GoldenCoastPhase8RouteError(message, "GC_PO_CONFLICT", 409);
}

async function writeRows(tx: DbTransaction, companyId: number, input: Revision, original: PoRow[]) {
  const { containerId, lines } = input;
  const scope = and(eq(spContainerLines.companyId, companyId), eq(spContainerLines.containerId, containerId));
  const remaining = new Map(original.map((row) => [row.id, row]));
  const products = await tx
    .select({ id: stockItems.id, name: stockItems.name, code: stockItems.code })
    .from(stockItems)
    .where(
      and(
        eq(stockItems.companyId, companyId),
        eq(stockItems.active, true),
        isNull(stockItems.deletedAt),
        inArray(
          stockItems.id,
          lines.map((row) => row.stockItemId)
        )
      )
    )
    .for("share");
  for (const { id, stockItemId, qty, unitRateUsd } of lines) {
    const product = products.find((item) => item.id === stockItemId);
    if (!product) conflict("Choose active products from this company.");
    const old = remaining.get(id);
    if (id !== null && !old) conflict("Unknown or repeated PO line. Refresh the order.");
    remaining.delete(id);
    const values = { stockItemId, qty, unitRateUsd };
    const labels = { articleCode: product.code, description: product.name };
    if (id === null) {
      await tx.insert(spContainerLines).values({ companyId, containerId, ...values, ...labels });
    } else {
      // Retain the original invoice wording and lot identity on quantity/price edits.
      await tx
        .update(spContainerLines)
        .set(old?.stockItemId === stockItemId ? values : { ...values, ...labels })
        .where(and(scope, eq(spContainerLines.id, id)));
    }
  }
  const removed = [...remaining.keys()].filter((id): id is number => id !== null);
  if (removed.length) await tx.delete(spContainerLines).where(and(scope, inArray(spContainerLines.id, removed)));
}

type FundingJournal = { companyId: number; voucherId: number; debitId: number; creditId: number };

async function updateFunding(
  tx: DbTransaction,
  { companyId, voucherId, debitId, creditId }: FundingJournal,
  total: string
) {
  const entries = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, voucherId)).for("update");
  const debit = entries.find((entry) => entry.ledgerAccountId === debitId);
  const credit = entries.find((entry) => entry.ledgerAccountId === creditId);
  if (entries.length !== 2 || !debit || !credit || debitId === creditId) conflict("Unexpected funding accounts.");
  await tx
    .update(vouchers)
    .set({ totalAmount: total })
    .where(and(eq(vouchers.companyId, companyId), eq(vouchers.id, voucherId)));
  for (const [entryId, amounts] of [
    [debit.id, usdLineAmounts(total, 0)],
    [credit.id, usdLineAmounts(0, total)],
  ] as const) {
    if (!(await restateVoucherEntryAmountsTx(tx, { voucherId, entryId, amounts })))
      conflict("Unexpected funding accounts.");
  }
}

export async function reviseFreshStartPo(actor: FactoryVoucherEditActor, companyId: number, input: Revision) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`golden-coast-phase8:${companyId}`}))`);
    await assertPhase8Ready(tx, companyId);
    const accounts = await resolveRoleAccounts(tx, companyId);
    const funded = await loadFundedContainer(tx, companyId, input.containerId, accounts);
    if (funded.origin !== "fresh_start_excel") conflict("Only Fresh Start Excel orders can be revised.");
    const scope = and(eq(spContainers.companyId, companyId), eq(spContainers.id, input.containerId));
    const [invoice] = await tx.select().from(spContainers).where(scope);
    if (invoice.status !== "open") conflict("Only open orders can be edited.");
    const original = funded.lines.map((line) => ({ ...line, id: line.containerLineId ?? null }));
    if (poSnapshot(invoice, original) !== input.expected) conflict("PO changed. Refresh before editing again.");
    const totals = poTotals(invoice, input.lines);
    if (!totals) throw new GoldenCoastPhase8RouteError("Check product quantities, rates and invoice total.");
    const voucherId = funded.fundingVoucherId;
    await editPostedFactoryVoucherTx(
      tx,
      {
        companyId,
        voucherIds: [voucherId],
        reason: "gc-fresh-start-po-edit",
        actor,
      },
      async () => {
        await writeRows(tx, companyId, input, original);
        await tx.update(spContainers).set({ invoiceTotalUsd: totals.total }).where(scope);
        const funding = {
          companyId,
          voucherId,
          debitId: accounts.stockOtwAccountId,
          creditId: funded.fundingAccount.id,
        };
        await updateFunding(tx, funding, totals.total);
        // Recheck the saved invoice against the same invariants used by offload.
        await loadFundedContainer(tx, companyId, input.containerId, accounts);
      }
    );
    return { containerId: invoice.id, invoiceTotalUsd: totals.total };
  });
}
