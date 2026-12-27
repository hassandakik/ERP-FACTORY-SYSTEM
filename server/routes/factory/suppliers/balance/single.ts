/**
 * supplierBalanceRoutes: SupplierBalanceSingle endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../../lib/httpHandlers";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { resolveStoredFxRate } from "../../../../services/factory/currencyConversion";
import { toMoney, sumMoney, MoneyDecimal } from "../../../../lib/money";
import type Decimal from "decimal.js";
import { isSupplierPaidFreight } from "./_helpers";
import {
  emptyFactorySupplierLedgerView,
  FACTORY_SUPPLIER_OPERATIONAL_MEMO_LABEL,
  loadFactorySupplierLedgerViews,
} from "../../../../services/factory/suppliers/balance/factorySupplierLedger";
import { loadFxAgentEurSupplierPayable } from "../../../../services/factory/fxAgentEurSupplierPayable";
import { loadSupplierBalanceInputs } from "./loadSupplierBalanceInputs";

export function registerSupplierBalanceSingleRoutes(app: Express) {
  app.get("/api/factory/suppliers/:id/balance", requireAuth, async (req: Request, res: Response) => {
    res.set("Cache-Control", "no-store");
    try {
      const supplierBalanceInputs = await loadSupplierBalanceInputs(req, res);
      if (supplierBalanceInputs.done) return supplierBalanceInputs.value;
      const {
        companyId,
        supplierId,
        supplier,
        allContainers,
        allPayments,
        voucherPaidBySupplier,
        balanceFxUnresolved,
        allFxTransfers,
        offloadAdditionalChargesForSupplier,
      } = supplierBalanceInputs;

      // computeBalance: TRUE BROKER BALANCE MODEL.
      // Commission from a supplier's own containers is included in the supplier's balance.
      // For brokers, their balance = only direct entries + FX-in (no child rollup).
      const computeBalance = (sid: number, openingBal: Decimal): Decimal => {
        const zero = new MoneyDecimal(0);
        const supplierContainers = allContainers.filter((c) => c.supplierId === sid);
        const containerValue = supplierContainers.reduce((sum, c) => {
          // Use totalKg (declared/agreed weight) not actualReceivedKg — weight differences
          // at offload affect inventory only, not what is owed to the supplier.
          const kg = toMoney(c.totalKg);
          const rate = toMoney(c.ratePerKg);
          const freight = isSupplierPaidFreight(c) ? toMoney(c.freight) : zero;
          const containerCc = c.currencyCode || "USD";
          const { fxRate: fx, looksSet: fxLooksSet } = resolveStoredFxRate(
            containerCc,
            c.fxRateToUsd,
            c.fxRateConfirmed
          );
          if (!fxLooksSet) balanceFxUnresolved.add(sid);
          const freightCc = c.freightCurrencyCode || containerCc;
          // Freight in the same currency as the container → multiply by fx; USD freight
          // as is; freight in a third currency at its own confirmed freight rate. Before
          // wave 13 third-currency freight was silently dropped; with no confirmed
          // freight rate it is now flagged unresolved instead.
          const freightInContainerCurr = freightCc === containerCc ? freight : zero;
          let freightDirectUsd = freightCc === "USD" && freightCc !== containerCc ? freight : zero;
          if (freightCc !== containerCc && freightCc !== "USD" && freight.gt(0)) {
            const own = resolveStoredFxRate(freightCc, c.freightFxRateToUsd, c.freightFxRateConfirmed);
            if (own.looksSet) freightDirectUsd = freight.times(own.fxRate);
            else balanceFxUnresolved.add(sid);
          }
          if (!fxLooksSet) return sum.plus(freightDirectUsd); // skip the unresolved-rate portion, don't guess
          return sum.plus(kg.times(rate).plus(freightInContainerCurr).times(fx)).plus(freightDirectUsd);
        }, zero);
        // Commission from supplier's OWN containers (not broker-earned from other suppliers' containers)
        const ownCommission = supplierContainers.reduce((sum, c) => {
          const commAmt = toMoney(c.commissionAmount);
          if (commAmt.lte(0)) return sum;
          const commCurr = (c.commissionCurrencyCode || c.currencyCode || "USD").toUpperCase();
          const containerCcy = (c.currencyCode || "USD").toUpperCase();
          if (commCurr === "USD") return sum.plus(commAmt);
          // Commission in same currency as container: use the container's confirmed FX.
          // In a different non-USD currency it must use the commission-specific FX
          // (not the container's material FX — those are different currencies).
          const { fxRate: commFx, looksSet: commFxLooksSet } =
            commCurr === containerCcy
              ? resolveStoredFxRate(commCurr, c.fxRateToUsd, c.fxRateConfirmed)
              : resolveStoredFxRate(commCurr, c.commissionFxRateToUsd, c.commissionFxRateConfirmed);
          if (!commFxLooksSet) {
            balanceFxUnresolved.add(sid);
            return sum;
          }
          return sum.plus(commAmt.times(commFx));
        }, zero);
        // Other charges from other suppliers' containers where this supplier is the charge recipient
        const otherChargesValue = allContainers.reduce((sum, c) => {
          if (c.otherChargesSupplierId !== sid) return sum;
          const oc = toMoney(c.otherCharges);
          if (oc.lte(0)) return sum;
          const ocCcy = c.otherChargesCurrencyCode || "USD";
          if (ocCcy === "USD") return sum.plus(oc);
          // The container's rate converts only the container's own currency; other
          // charges in another currency have no stored rate and are flagged unresolved
          // (before wave 13 they were converted at the container's rate).
          if (ocCcy !== (c.currencyCode || "USD")) {
            balanceFxUnresolved.add(sid);
            return sum;
          }
          const { fxRate: fx, looksSet } = resolveStoredFxRate(ocCcy, c.fxRateToUsd, c.fxRateConfirmed);
          if (!looksSet) {
            balanceFxUnresolved.add(sid);
            return sum;
          }
          return sum.plus(oc.times(fx));
        }, zero);
        // Post-offload additional charges explicitly assigned to this supplier (or children)
        const offloadChargesValue = offloadAdditionalChargesForSupplier.reduce((sum, oc) => {
          if (oc.supplierId !== sid) return sum;
          const amt = toMoney(oc.amount);
          if (amt.lte(0)) return sum;
          const cc = oc.currencyCode || "USD";
          if (cc === "USD") return sum.plus(amt);
          const { fxRate: fx, looksSet } = resolveStoredFxRate(cc, oc.fxRateToUsd, oc.fxRateConfirmed);
          if (!looksSet) {
            balanceFxUnresolved.add(sid);
            return sum;
          }
          return sum.plus(amt.times(fx));
        }, zero);
        // FX net: FX-in transfers received minus FX-out transfers sent (in USD)
        // Use toAmountUsd for both directions — it's the actual USD value settled.
        let fxNetUsd = zero;
        for (const t of allFxTransfers) {
          if (t.toSupplierId === sid) fxNetUsd = fxNetUsd.plus(toMoney(t.toAmountUsd));
          if (t.fromSupplierId === sid) fxNetUsd = fxNetUsd.minus(toMoney(t.toAmountUsd));
        }
        const totalPaid = sumMoney(allPayments.filter((p) => p.supplierId === sid).map((p) => p.amountUsd));
        const voucherPaid = voucherPaidBySupplier[sid] ?? zero;
        return openingBal
          .plus(containerValue)
          .plus(ownCommission)
          .plus(otherChargesValue)
          .plus(offloadChargesValue)
          .plus(fxNetUsd)
          .minus(totalPaid)
          .minus(voucherPaid);
      };

      // Operational container formula (true broker model: the broker's own
      // figure, children not aggregated in) — kept only as a labelled memo.
      const operationalUsd = computeBalance(supplierId, toMoney(supplier.openingBalance));

      // Primary balance (wave 13, owner decision 3): the ledger, from the balance
      // engine, in USD base; the native balance per currency of the same lines;
      // and the container amounts with no journal as "not yet in the ledger".
      const asOfRaw = req.query?.asOf;
      const asOf = typeof asOfRaw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(asOfRaw) ? asOfRaw : null;
      const view =
        (await loadFactorySupplierLedgerViews(db, companyId, { ids: [supplierId], asOf })).get(supplierId) ??
        emptyFactorySupplierLedgerView(supplierId);
      const ledgerBalance = toMoney(view.ledgerBalanceUsd).toNumber();
      // Broker EUR payment eligibility uses the same native settlement pool
      // as Parties, rather than the separate posted USD accounting ledger.
      const fxEurPayable =
        req.query.fxEurPayout === "true"
          ? await loadFxAgentEurSupplierPayable(db, companyId, { id: supplier.id, isBroker: supplier.isBroker }, true)
          : undefined;

      res.json({
        balance: ledgerBalance,
        outstandingUsd: ledgerBalance,
        balanceBasis: view.balanceBasis,
        ledgerBalance,
        ledgerBalanceSide: view.ledgerBalanceSide,
        nativeBalances: view.nativeBalances,
        ...(fxEurPayable ? { fxEurPayable } : {}),
        // The ledger's USD figure is unresolved only where a legacy line holds a native amount.
        fxUnresolved: view.ledgerFxUnresolved,
        notInLedger: view.notInLedger,
        notInLedgerTotal: view.notInLedger.total,
        operationalMemo: {
          label: FACTORY_SUPPLIER_OPERATIONAL_MEMO_LABEL,
          outstandingUsd: operationalUsd.toFixed(2),
          fxUnresolved: balanceFxUnresolved.has(supplierId),
        },
      });
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });
}
