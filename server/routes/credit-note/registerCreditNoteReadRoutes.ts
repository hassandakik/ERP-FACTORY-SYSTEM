// Extracted from ./creditNoteRoutes.ts to keep that module under the source-size cap.
import type { Express } from "express";
import { loadVoucherNoteItems } from "../../services/inventory/loadVoucherNoteItems";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { toInventoryDecimal } from "../../lib/inventoryMath";
import { db } from "../../db";
import { readVoucherEditVersionForClient } from "../../services/accounting/voucher/voucherEditVersion";
import { requireAuth } from "../../auth";
import {
  containerOffloadItems,
  creditNoteItems,
  inventory,
  ledgerAccounts,
  locations,
  stockItems,
  voucherEntries,
  vouchers,
} from "@shared/schema";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export function registerCreditNoteReadRoutes(app: Express) {
  app.get("/api/credit-notes/:id", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);

      const voucherId = parseInt(req.params.id);
      if (isNaN(voucherId)) return res.status(400).json({ message: "Invalid credit note ID" });

      // Read first: a write during this read makes the edit stale instead of silently lost.
      const editVersion = await readVoucherEditVersionForClient(voucherId, companyId);
      const [voucher] = await db
        .select()
        .from(vouchers)
        .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, companyId)));
      if (!voucher) return res.status(404).json({ message: "Credit note not found" });
      if (!["Credit Note", "Debit Note"].includes(voucher.voucherType || "")) {
        return res.status(400).json({ message: "Not a credit/debit note" });
      }

      if (req.query.view === "items") {
        return res.json({
          voucherId,
          voucherType: voucher.voucherType,
          items: await loadVoucherNoteItems(companyId, voucherId),
        });
      }

      const entries = await loadNoteEntries(voucherId);
      const noteItems = await loadNoteItems(voucherId);

      const entryLedgerIds = [...new Set(entries.map((entry) => entry.ledgerAccountId).filter((id) => id != null))];
      const ledgerTypes = new Map(
        entryLedgerIds.length
          ? (
              await db
                .select({ id: ledgerAccounts.id, accountType: ledgerAccounts.accountType })
                .from(ledgerAccounts)
                .where(inArray(ledgerAccounts.id, entryLedgerIds))
            ).map((ledger) => [ledger.id, ledger.accountType])
          : []
      );
      const { cashAccountId, cashAccountType } = notePaymentAccount(entries, ledgerTypes);

      const costRateFor = await loadCreditNoteItemCostRates(noteItems);
      const itemsWithCosts = noteItems.map((item) => ({
        stockItemId: item.stockItemId,
        stockItemName: item.stockItemName || "",
        stockItemCode: item.stockItemCode || "",
        locationId: item.locationId,
        locationName: item.locationName || "",
        quantity: item.quantity,
        refundRate: item.rate,
        inventoryCost: costRateFor(item),
        uom: item.stockItemUom || "",
      }));

      res.json({
        voucher: {
          id: voucher.id,
          voucherNumber: voucher.voucherNumber,
          voucherType: voucher.voucherType,
          voucherDate: voucher.voucherDate,
          description: voucher.description,
          totalAmount: voucher.totalAmount,
          currency: voucher.currency,
          exchangeRate: voucher.exchangeRate,
        },
        cashAccountId,
        cashAccountType,
        items: itemsWithCosts,
        editVersion,
      });
    } catch (error: unknown) {
      logger.error("Get credit note error:", { error });
      sendHttpError(res, error);
    }
  });
}

/** The cash or bank account the note was paid from: the first such line. */
function notePaymentAccount(
  entries: Awaited<ReturnType<typeof loadNoteEntries>>,
  ledgerTypes: ReadonlyMap<number, string | null>
) {
  for (const { bankAccountId, ledgerAccountId } of entries) {
    if (bankAccountId) return { cashAccountId: bankAccountId, cashAccountType: "bank" };
    if (ledgerAccountId && ["Cash", "Bank"].includes(ledgerTypes.get(ledgerAccountId) || "")) {
      return { cashAccountId: ledgerAccountId, cashAccountType: "ledger" };
    }
  }
  return { cashAccountId: 0, cashAccountType: "" };
}

const isPositiveRate = (rate: string | null | undefined): rate is string =>
  !!rate && toInventoryDecimal(rate).isPositive();

/**
 * Each returned item's inventory cost: the average rate at its own location,
 * else at the location holding the most of it, else the rate of its latest
 * container offload, else "0". Reads all items' stock rows and offload rates
 * in two queries instead of up to three per item.
 */
async function loadCreditNoteItemCostRates(items: Array<{ stockItemId: number; locationId: number }>) {
  const stockItemIds = [...new Set(items.map((item) => item.stockItemId))];
  const rows = stockItemIds.length
    ? await db
        .select({
          stockItemId: inventory.stockItemId,
          locationId: inventory.locationId,
          quantity: inventory.quantity,
          averageRate: inventory.averageRate,
        })
        .from(inventory)
        .where(inArray(inventory.stockItemId, stockItemIds))
        .orderBy(asc(inventory.stockItemId), desc(inventory.quantity), asc(inventory.id))
    : [];
  const atLocation = new Map(rows.map((row) => [`${row.stockItemId}:${row.locationId}`, row.averageRate]));
  const largestHolding = new Map<number, string>();
  for (const row of rows)
    if (!largestHolding.has(row.stockItemId)) largestHolding.set(row.stockItemId, row.averageRate);

  const needOffloadRate = stockItemIds.filter((id) => !isPositiveRate(largestHolding.get(id)));
  const offloadRates = new Map<number, string>();
  if (needOffloadRate.length) {
    const latest = await db
      .selectDistinctOn([containerOffloadItems.stockItemId], {
        stockItemId: containerOffloadItems.stockItemId,
        rate: containerOffloadItems.rate,
      })
      .from(containerOffloadItems)
      .where(inArray(containerOffloadItems.stockItemId, needOffloadRate))
      .orderBy(asc(containerOffloadItems.stockItemId), desc(containerOffloadItems.id));
    for (const row of latest) if (row.rate != null) offloadRates.set(row.stockItemId, row.rate);
  }

  return (item: { stockItemId: number; locationId: number }): string => {
    const own = atLocation.get(`${item.stockItemId}:${item.locationId}`);
    if (isPositiveRate(own)) return own;
    const largest = largestHolding.get(item.stockItemId);
    if (isPositiveRate(largest)) return largest;
    const offload = offloadRates.get(item.stockItemId);
    return isPositiveRate(offload) ? offload : "0";
  };
}

/** The note's ledger lines in the order they were posted; the first cash or bank line is the refund account. */
function loadNoteEntries(voucherId: number) {
  return db
    .select()
    .from(voucherEntries)
    .where(eq(voucherEntries.voucherId, voucherId))
    .orderBy(asc(voucherEntries.id));
}

/** The note's stock lines in the order they were entered. */
function loadNoteItems(voucherId: number) {
  return db
    .select({
      id: creditNoteItems.id,
      stockItemId: creditNoteItems.stockItemId,
      locationId: creditNoteItems.locationId,
      quantity: creditNoteItems.quantity,
      rate: creditNoteItems.rate,
      totalValue: creditNoteItems.totalValue,
      stockItemName: stockItems.name,
      stockItemCode: stockItems.code,
      stockItemUom: stockItems.uom,
      locationName: locations.name,
    })
    .from(creditNoteItems)
    .leftJoin(stockItems, eq(creditNoteItems.stockItemId, stockItems.id))
    .leftJoin(locations, eq(creditNoteItems.locationId, locations.id))
    .where(eq(creditNoteItems.voucherId, voucherId))
    .orderBy(asc(creditNoteItems.id));
}
