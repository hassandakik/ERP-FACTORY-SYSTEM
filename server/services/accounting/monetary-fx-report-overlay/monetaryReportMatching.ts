import type { MonetaryNetPositionPayload, MonetaryReportOverlayResult } from "./monetaryFxReportOverlayHelpers";
import Decimal from "decimal.js";
import { type MonetaryNetPositionAccount } from "./monetaryFxReportOverlayHelpers";

export function monetaryReportRowKey(row: MonetaryNetPositionAccount): string | null {
  if (row.partyKind === "customer" && Number.isSafeInteger(row.partyId)) return `customer:${row.partyId}`;
  if (row.partyKind === "bank" && Number.isSafeInteger(row.partyId)) return `bank:${row.partyId}`;
  if (row.bankAccountId != null && Number.isSafeInteger(row.bankAccountId)) return `bank:${row.bankAccountId}`;
  // A linked customer may also carry an id, but that ledger belongs to the
  // customer. Never match customer/employee/supplier parties to a ledger id.
  if (row.partyKind) return null;
  if (row.id != null && Number.isSafeInteger(row.id)) return `ledger:${row.id}`;
  return null;
}

export function fxLabel(kind: string, category: unknown) {
  if (kind === "customer") return "Customer";
  return category === "loan" ? "Loan" : "Account";
}

export function matchesPostedCents(translatedCents: Decimal, postedCents: Decimal, signedOld: Decimal) {
  return (
    translatedCents.eq(postedCents) &&
    !signedOld.eq(postedCents) &&
    postedCents.abs().gt(0) &&
    postedCents.isPositive() === signedOld.isPositive()
  );
}

export function emptyOverlay(payload: MonetaryNetPositionPayload): MonetaryReportOverlayResult {
  return {
    payload,
    appliedKeys: [],
    skipped: [],
    currentMonetaryTranslationDifferenceUsd: "0.000000",
    ledgerForUsDelta: 0,
    ledgerOnUsDelta: 0,
  };
}
