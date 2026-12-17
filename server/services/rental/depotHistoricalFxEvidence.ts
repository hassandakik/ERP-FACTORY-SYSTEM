import { and, eq } from "drizzle-orm";
import Decimal from "decimal.js";
import { exchangeRates } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { refuseHistoricalRentConversion as refuse } from "./historicalRentAllocation";

export type DepotFxEvidenceType = "VOUCHER_NARRATION_AND_SAME_DAY_ERP_RATE" | "OWNER_ATTESTATION";

type FxInput = {
  companyId: number;
  voucherDate: string;
  voucherNumber: string;
  entryNarration: string | null;
  voucherDescription: string | null;
  settlementCfa: string;
  historicalCfaPerUsd: string;
  ownerAttestation?: {
    attestingOwnerId: string;
    sourceVoucherId: number;
    sourceVoucherEntryId: number;
    statement: string;
    reason: string;
  };
};

async function readRate(tx: DbTransaction, companyId: number, effectiveDate: string) {
  const [quote] = await tx
    .select()
    .from(exchangeRates)
    .where(
      and(
        eq(exchangeRates.companyId, companyId),
        eq(exchangeRates.effectiveDate, effectiveDate),
        eq(exchangeRates.fromCurrency, "USD"),
        eq(exchangeRates.toCurrency, "CFA")
      )
    )
    .for("share");
  return quote ? { rateId: quote.id, recordedRate: quote.rate, effectiveDate: quote.effectiveDate } : null;
}

async function verifyJanuaryOwnerAttestation(tx: DbTransaction, input: FxInput) {
  const { companyId, voucherDate, voucherNumber, ownerAttestation } = input;
  if (
    !ownerAttestation ||
    companyId !== 9 ||
    voucherDate !== "2026-01-28" ||
    voucherNumber !== "PAYMENT-1769767729303" ||
    !new Decimal(input.settlementCfa).eq(2250000) ||
    !new Decimal(input.historicalCfaPerUsd).eq(570) ||
    ownerAttestation.statement.trim().length < 10
  ) {
    return refuse("MALI_DEPOT_OWNER_ATTESTATION_OUT_OF_SCOPE");
  }
  const sameDay = await readRate(tx, companyId, voucherDate);
  if (sameDay && !new Decimal(sameDay.recordedRate).eq(input.historicalCfaPerUsd)) {
    return refuse("MALI_DEPOT_OWNER_ATTESTATION_CONFLICTS_WITH_SAME_DAY_ERP_RATE");
  }
  const later = await readRate(tx, companyId, "2026-01-30");
  return {
    type: "OWNER_ATTESTATION" as const,
    ...ownerAttestation,
    effectiveDate: voucherDate,
    settlementCfa: input.settlementCfa,
    attestedRate: input.historicalCfaPerUsd,
    corroboration: later && new Decimal(later.recordedRate).eq(input.historicalCfaPerUsd) ? later : null,
  };
}

/** Ordinary payments still require the original rent narration and a same-day ERP rate. */
export async function verifyDepotHistoricalFx(tx: DbTransaction, input: FxInput) {
  if (input.ownerAttestation) return verifyJanuaryOwnerAttestation(tx, input);
  const { companyId, voucherDate, voucherNumber } = input;
  const evidence = [input.entryNarration, input.voucherDescription]
    .filter((text): text is string => !!text)
    .flatMap((text) =>
      Array.from(text.matchAll(/\bloyer\s+depot[^\r\n]*?([\d, .]+)\s+CFA\b/gi), (m) => ({
        text: m[0],
        amount: m[1].trim().replace(/[, .]/g, ""),
      }))
    );
  if (!evidence.length || evidence.some((hit) => !new Decimal(hit.amount).eq(input.settlementCfa))) {
    return refuse(`HISTORICAL_CFA_NARRATION_UNVERIFIED: ${voucherNumber} (${voucherDate})`);
  }
  const quote = await readRate(tx, companyId, voucherDate);
  if (!quote || !new Decimal(quote.recordedRate).eq(input.historicalCfaPerUsd)) {
    return refuse(`HISTORICAL_CFA_SAME_DAY_RATE_UNVERIFIED: ${voucherNumber} (${voucherDate})`);
  }
  return { type: "VOUCHER_NARRATION_AND_SAME_DAY_ERP_RATE" as const, narration: evidence[0].text, ...quote };
}
