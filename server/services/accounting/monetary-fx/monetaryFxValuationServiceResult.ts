// Extracted from ./monetaryFxValuationService.ts
import Decimal from "decimal.js";
import { openingSideOf } from "../balances/openingSide";
import {
  canonicalMonetaryCurrency,
  monetaryFxEligibility,
  translateMonetaryFxBalance,
  type MonetaryFxEligibilityOptions,
  type MonetaryFxRateMap,
} from "./monetaryFxValuationCore";
import type {
  MonetaryFxValuationResult,
  MonetaryFxValuationRow,
  MonetaryMasterRow,
  NativeMovementRow,
} from "./monetaryFxValuationServiceTypes";

function decimal(input: string | number | null | undefined): Decimal {
  return new Decimal(input ?? "0");
}

/** Values every master from its movements and the resolved rates (the read model's result). */
export function buildMonetaryFxValuationResult({
  companyId,
  policy,
  businessDate,
  baseCurrency,
  masters,
  movements,
  rateResolution,
}: ValuationInput): MonetaryFxValuationResult {
  const rates = rateResolution.rates;
  const movementsByKey = groupMovements(movements);

  let excludedMasters = 0;
  const customerLinkedLedgerMasters = masters.filter((m) => m.kind === "customer" && m.linked_ledger_id != null).length;
  const accounts: MonetaryFxValuationRow[] = [];
  for (const master of masters) {
    // prettier-ignore
    const eligibility = buildEligibility(master, policy);
    if (eligibility === "excluded") {
      excludedMasters++;
      continue;
    }
    const accountKey = `${master.kind}:${master.id}`;
    const native = new Map<string, Decimal>();
    let historical = new Decimal(0);
    // The engine's book closing: signed master opening + every posted line's
    // debit_amount - credit_amount, unresolved currency evidence included.
    let bookClosing = new Decimal(0);
    let unresolvedOpening = false;
    let openingBookMismatch = false;
    let unresolvedEntryCount = 0;
    for (const movement of movementsByKey.get(accountKey) ?? []) {
      bookClosing = bookClosing.plus(decimal(movement.posted_net));
      if (movement.entry_currency === "__UNRESOLVED__") {
        unresolvedEntryCount += Number(movement.unresolved_count) || 0;
        continue;
      }
      const currency = canonicalMonetaryCurrency(movement.entry_currency);
      if (!currency) {
        unresolvedEntryCount++;
        continue;
      }
      native.set(currency, (native.get(currency) ?? new Decimal(0)).plus(decimal(movement.native_net)));
      historical = historical.plus(decimal(movement.historical_base_net));
    }
    const opening = decimal(master.opening_balance);
    const resolveOpeningSign = () => openingSideOf(master.kind, master.account_type, master.opening_balance_side).side === "Cr" ? -1 : 1;
    const openingSign =
      resolveOpeningSign();
    bookClosing = bookClosing.plus(opening.mul(openingSign));
    // A zero historical opening cannot quietly carry a nonzero *native*
    // opening. Such a discrepancy needs review, not a newly invented USD
    // balance after a rate change.
    const applyZeroOpeningOpeningMaster = () => {
      if (isZeroOpening(opening, master)) {
        unresolvedOpening = true;
        openingBookMismatch = true;
      }
    };
    applyZeroOpeningOpeningMaster();
    const updateNative = () => {
      if (!opening.isZero()) {
        const currency = canonicalMonetaryCurrency(master.opening_balance_currency);
        if (!currency || master.opening_balance_native_amount === null || master.opening_balance_base_amount === null) {
          unresolvedOpening = true;
        } else {
          const sign = openingSign;
          const nativeOpening = decimal(master.opening_balance_native_amount);
          const baseOpening = decimal(master.opening_balance_base_amount);
          // The balance engine's immutable/book opening is opening_balance.
          // If the supplemental currency metadata disagrees with the actual
          // book, we cannot safely translate the account. Preserve book USD.
          if (!nativeOpening.isFinite() || !baseOpening.isFinite() || baseOpening.minus(opening.abs()).abs().gt("0.03")) {
            openingBookMismatch = true;
            unresolvedOpening = true;
          } else {
            native.set(currency, (native.get(currency) ?? new Decimal(0)).plus(nativeOpening.mul(sign)));
            historical = historical.plus(baseOpening.mul(sign));
          }
        }
      }
    };
    updateNative();
    // No source current USD can be trusted if original currency is unresolved,
    // or if an unverified non-USD company base is mistaken for USD.
    const recordUnresolvedBalance = () => {
      const unresolved = buildUnresolved(unresolvedOpening, unresolvedEntryCount, baseCurrency);
      const calculation = translateMonetaryFxBalance(native, unresolved ? null : historical, rates, unresolved);
      accounts.push({
        accountKey,
        accountKind: master.kind,
        id: Number(master.id),
        linkedLedgerId: master.linked_ledger_id === null ? null : Number(master.linked_ledger_id),
        code: master.code ?? "",
        name: master.name,
        category: eligibility,
        eligibility,
        deleted: Boolean(master.deleted),
        nativeBalancesByCurrency: calculation.nativeBalancesByCurrency,
        historicalBaseUsd: calculation.historicalBaseUsd,
        bookClosingUsd: bookClosing.toDecimalPlaces(6).toFixed(6),
        ...((movementsByKey.get(accountKey) ?? []).some((movement) => movement.manual_fx_book_override === true)
          ? { manualFxBookOverride: true }
          : {}),
        // Unapproved generic assets must never receive an automatic valuation.
        currentTranslatedUsd: eligibility === "needs_review" ? null : calculation.currentTranslatedUsd,
        translationDifferenceUsd: eligibility === "needs_review" ? null : calculation.translationDifferenceUsd,
        unresolvedCurrencies: calculation.unresolvedCurrencies,
        unresolvedEntryCount,
        unresolvedOpening,
        openingBookMismatch,
        provisional: eligibility === "needs_review" || calculation.provisional,
      });
    };
    recordUnresolvedBalance();
  }
  accounts.sort((a, b) => a.accountKey.localeCompare(b.accountKey));
  // prettier-ignore
  return {
    companyId, businessDate, valuationMode: "CURRENT", baseCurrency,
    bookBalancesModified: false, fxVouchersPosted: false,
    accounts,
    rates: [...rates.values()].sort((a,b)=>a.currency.localeCompare(b.currency)),
    rateErrorsByCurrency: rateResolution.errors,
    eligibleAccountCount: accounts.filter(a=>a.eligibility!=="needs_review").length,
    unresolvedAccountCount: accounts.filter(a=>a.provisional && a.eligibility!=="needs_review").length,
    needsReviewCount: accounts.filter(a=>a.eligibility==="needs_review").length,
    excludedLedgerAndPartyCounts: { excludedMasters, customerLinkedLedgerMasters },
  };
}

function buildEligibility(master: MonetaryMasterRow, policy: MonetaryFxEligibilityOptions) {
  return monetaryFxEligibility(
    {
      kind: master.kind,
      id: Number(master.id),
      code: master.code,
      name: master.name,
      accountType: master.account_type,
      subType: master.sub_type,
    },
    policy
  );
}

function buildUnresolved(unresolvedOpening: boolean, unresolvedEntryCount: number, baseCurrency: string) {
  return unresolvedOpening || unresolvedEntryCount > 0 || baseCurrency !== "USD";
}

function isZeroOpening(opening: Decimal, master: MonetaryMasterRow) {
  return (
    opening.isZero() &&
    ((master.opening_balance_base_amount != null && decimal(master.opening_balance_base_amount).abs().gt("0.03")) ||
      (master.opening_balance_native_amount != null && !decimal(master.opening_balance_native_amount).isZero()))
  );
}

function groupMovements(movements: NativeMovementRow[]) {
  const movementsByKey = new Map<string, NativeMovementRow[]>();
  for (const movement of movements) {
    const key = `${movement.kind}:${movement.target_id}`;
    const list = movementsByKey.get(key) ?? [];
    list.push(movement);
    movementsByKey.set(key, list);
  }
  return movementsByKey;
}

type ValuationInput = {
  companyId: number;
  policy: MonetaryFxEligibilityOptions;
  businessDate: string;
  baseCurrency: string;
  masters: MonetaryMasterRow[];
  movements: NativeMovementRow[];
  rateResolution: { rates: MonetaryFxRateMap; errors: Record<string, string> };
};
