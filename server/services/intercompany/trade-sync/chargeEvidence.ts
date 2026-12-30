import type Decimal from "decimal.js";
import { rejectEdit } from "../tradeSyncLoadTradeTx";
function validEvidence(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed && trimmed.length >= 3 ? trimmed : null;
}

export function buildChargeEvidence(
  chargesDelta: Decimal,
  data: { imported: { chargeEvidenceReference: string | null } },
  input: { chargeEvidenceReference?: string | null }
) {
  const chargeEvidence = chargesDelta.isZero()
    ? null
    : (validEvidence(data.imported.chargeEvidenceReference) ?? validEvidence(input.chargeEvidenceReference));
  if (!chargesDelta.isZero() && !chargeEvidence) {
    rejectEdit("Confirmed charges need an invoice evidence reference", "IC_CHARGE_EVIDENCE_REQUIRED", 422);
  }
  return chargeEvidence;
}
