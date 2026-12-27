/**
 * supplierBrokerRoutes: SupplierBrokerVisualStatement endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../../lib/httpHandlers";
import { logger } from "../../../../lib/logger";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { resolveStoredFxRate } from "../../../../services/factory/currencyConversion";
import { voucherEntries, vouchers } from "@shared/schema";
import { eq, and, sql, inArray, isNull } from "drizzle-orm";
import { MoneyDecimal, toMoney } from "../../../../lib/money";
import {
  emptyFactorySupplierLedgerView,
  FACTORY_SUPPLIER_OPERATIONAL_MEMO_LABEL,
  loadFactorySupplierLedgerViews,
} from "../../../../services/factory/suppliers/balance/factorySupplierLedger";
import type Decimal from "decimal.js";
import {
  entryNativeAmounts,
  entryStoredUsdAmounts,
  voucherEntryCurrencyColumns,
  type VoucherEntryCurrencyRow,
} from "../../../../services/factory/voucherEntryCurrency";
import { loadBrokerVisualStatement } from "./loadBrokerVisualStatement";

export function registerSupplierBrokerVisualStatementRoutes(app: Express) {
  // ── Broker Visual Statement (container-centric view for the new dedicated page) ──
  app.get("/api/factory/suppliers/:id/broker-visual-statement", requireAuth, async (req: Request, res: Response) => {
    try {
      const brokerVisualStatement = await loadBrokerVisualStatement(req, res);
      if (brokerVisualStatement.done) return brokerVisualStatement.value;
      const {
        companyId,
        brokerId,
        from,
        to,
        broker,
        linked,
        allSupplierIds,
        nameMap,
        containerRows,
        payments,
        fxTransfers,
      } = brokerVisualStatement;

      // Voucher payments (non-optional only)
      let vpayRows: VoucherPaymentRow[] = [];
      if (allSupplierIds.length > 0) {
        vpayRows = await db
          .select({
            id: voucherEntries.id,
            ...voucherEntryCurrencyColumns,
            supplierId: voucherEntries.factorySupplierId,
            voucherDate: vouchers.voucherDate,
            description: vouchers.description,
            voucherNumber: vouchers.voucherNumber,
            optional: vouchers.optional,
          })
          .from(voucherEntries)
          .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
          .where(
            and(
              inArray(voucherEntries.factorySupplierId, allSupplierIds),
              sql`${voucherEntries.debitAmount}::numeric > 0`,
              sql`${vouchers.voucherNumber} NOT LIKE 'FACTORY-PAY-%'`,
              // Financial supplier FX journals are already represented by the source
              // FX-transfer rows. Counting their supplier debit as a second payment
              // subtracts the same transfer twice from operational balances.
              sql`${vouchers.voucherNumber} NOT LIKE 'FACTORY-SFX-%'`,
              // Ledger-only compensating journals are not supplier payments.
              sql`${vouchers.voucherNumber} NOT LIKE 'FACTORY-PAYABLE-RECLASS-%'`,
              // Posted freight/FX repair journals are non-payment ledger corrections.
              sql`${vouchers.voucherNumber} NOT LIKE 'FACTORY-CORRECTION-%'`,
              eq(vouchers.companyId, companyId),
              eq(vouchers.optional, false),
              isNull(vouchers.deletedAt),
              from ? sql`COALESCE(${vouchers.effectiveDate}, ${vouchers.voucherDate}) >= ${from}` : undefined,
              to ? sql`COALESCE(${vouchers.effectiveDate}, ${vouchers.voucherDate}) <= ${to}` : undefined
            )
          )
          .orderBy(vouchers.voucherDate);
      }

      // Build payment rows (unified format)

      const paymentRows: PayRow[] = [];
      const updatePaymentRows = () => {
        for (const p of payments) {
          const amt = toMoney(p.amount).toNumber();
          const cc = p.currencyCode || "USD";
          // factory_supplier_payments has no fxRateConfirmed column yet — legacy heuristic stopgap.
          // usdAmount always uses the actually-persisted amountUsd (never recomputed here); this
          // rate is purely a display hint, and is shown as null (not a guessed 1) when unresolved.
          const { fxRate: rate, looksSet } = resolveStoredFxRate(cc, p.fxRateToUsd);
          const usd = p.amountUsd ? toMoney(p.amountUsd).toNumber() : amt;
          paymentRows.push({
            id: `pay-${p.id}`,
            date: p.date ? String(p.date) : null,
            type: "payment",
            fromCurrency: cc,
            fromAmount: amt,
            fxRate: cc === "USD" || !looksSet ? null : rate,
            usdAmount: usd,
            notes: p.notes || null,
            supplierName: nameMap[p.supplierId],
          });
        }
      };
      updatePaymentRows();

      const seenFx = indexExchangePayments(vpayRows, paymentRows, nameMap);
      for (const t of fxTransfers) {
        if (seenFx.has(t.id)) continue;
        seenFx.add(t.id);
        const appendTransferPayment = () => {
          const fromCc = t.fromCurrencyCode || "USD";
          const fromAmount = toMoney(t.fromAmount);
          const fromAmt = fromAmount.toNumber();
          const toUsd = toMoney(t.toAmountUsd).toNumber();
          const rate = fromAmount.gt(0) ? toMoney(t.toAmountUsd).div(fromAmount) : new MoneyDecimal(1);
          const dateVal = t.date ? String(t.date) : null;

          if (t.toSupplierId === brokerId) {
            // FX In to broker
            paymentRows.push({
              id: `fx-in-${t.id}`,
              date: dateVal,
              type: "fx_in",
              fromCurrency: fromCc,
              fromAmount: fromAmt,
              fxRate: fromCc !== "USD" ? rate.toDecimalPlaces(6).toNumber() : null,
              usdAmount: toUsd,
              notes: t.notes || null,
              supplierName: nameMap[t.fromSupplierId],
            });
          }

          if (t.fromSupplierId === brokerId && fromCc === "USD") {
            // FX Out from broker (USD redistribution)
            paymentRows.push({
              id: `fx-out-${t.id}`,
              date: dateVal,
              type: "fx_out",
              fromCurrency: "USD",
              fromAmount: -fromAmt,
              fxRate: null,
              usdAmount: -fromAmt,
              notes: t.notes || null,
              supplierName: nameMap[t.toSupplierId],
            });
          }
        };
        appendTransferPayment();
      }

      // Sort payment rows by date
      const summarizeStatement = () => {
        paymentRows.sort((a, b) => {
          if (!a.date && !b.date) return 0;
          if (!a.date) return -1;
          if (!b.date) return 1;
          return a.date.localeCompare(b.date);
        });

        // Summary: credit (containers owed) and paid, per currency
        // Summed exactly per currency, reported as numbers.
        const exactTotals = (totals: Record<string, Decimal>) =>
          Object.fromEntries(Object.entries(totals).map(([cc, total]) => [cc, total.toNumber()]));
        const credits: Record<string, Decimal> = {};
        const addCredit = (cc: string, amt: number) => {
          credits[cc] = (credits[cc] ?? new MoneyDecimal(0)).plus(amt);
        };
        for (const c of containerRows) {
          if (c.goodsAmount > 0) addCredit(c.goodsCurrency, c.goodsAmount);
          if (c.freightAmount > 0) addCredit(c.freightCurrency, c.freightAmount);
          if (c.commissionAmount > 0) addCredit(c.commissionCurrency, c.commissionAmount);
        }
        const paid: Record<string, Decimal> = {};
        const addPaid = (cc: string, amt: number) => {
          paid[cc] = (paid[cc] ?? new MoneyDecimal(0)).plus(amt);
        };
        for (const p of paymentRows) {
          addPaid(p.fromCurrency, p.fromAmount);
        }
        return { exactTotals, credits, paid };
      };
      const { exactTotals, credits, paid } = summarizeStatement();

      // Ledger balances (wave 13, owner decision 3) as of `to`; the container
      // and payment figures above are the operational view (memo).
      const views = await loadFactorySupplierLedgerViews(db, companyId, { ids: allSupplierIds, asOf: to ?? null });
      const viewOf = (id: number) => views.get(id) ?? emptyFactorySupplierLedgerView(id);

      return res.json({
        balanceBasis: "ledger",
        ledgerView: {
          broker: viewOf(broker.id),
          linkedSuppliers: linked.map((s) => ({ name: s.name, ...viewOf(s.id) })),
        },
        operationalMemoLabel: FACTORY_SUPPLIER_OPERATIONAL_MEMO_LABEL,
        broker: { id: broker.id, name: broker.name },
        linkedSuppliers: linked.map((s) => ({ id: s.id, name: s.name })),
        containers: containerRows,
        payments: paymentRows,
        creditByCurrency: exactTotals(credits),
        paidByCurrency: exactTotals(paid),
      });
    } catch (err: unknown) {
      logger.error("Broker visual statement error:", { error: err });
      return sendHttpError(res, err);
    }
  });
}

function indexExchangePayments(vpayRows: VoucherPaymentRow[], paymentRows: PayRow[], nameMap: Record<number, string>) {
  for (const v of vpayRows) {
    // Native amount in its own currency; the USD figure is the stored base
    // of a normalized entry, and the raw amount (as before) of a legacy one.
    const native = entryNativeAmounts(v);
    const amt = native.debit.toNumber();
    const stored = entryStoredUsdAmounts(v);
    paymentRows.push({
      id: `vpay-${v.id}`,
      date: v.voucherDate ? String(v.voucherDate) : null,
      type: "voucher",
      fromCurrency: native.currency,
      fromAmount: amt,
      fxRate: null,
      usdAmount: stored ? stored.debit.toNumber() : toMoney(v.debitAmount).toNumber(),
      notes: v.voucherNumber || v.description || null,
      supplierName: v.supplierId === null ? undefined : nameMap[v.supplierId],
    });
  }

  const seenFx = new Set<number>();
  return seenFx;
}

type VoucherPaymentRow = VoucherEntryCurrencyRow & {
  id: number;
  supplierId: number | null;
  voucherDate: string;
  description: string | null;
  voucherNumber: string;
  optional: boolean;
};

type PayRow = {
  id: string;
  date: string | null;
  type: "payment" | "fx_in" | "fx_out" | "voucher";
  fromCurrency: string;
  fromAmount: number;
  fxRate: number | null;
  usdAmount: number;
  notes: string | null;
  supplierName?: string;
};
