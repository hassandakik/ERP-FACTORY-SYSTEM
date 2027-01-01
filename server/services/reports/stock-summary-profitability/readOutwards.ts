import { db, type DbTransaction } from "../../../db";
import { readInwardsTx, type InwardsScope } from "./readInwards";
import { summarizeOutwards } from "./outwardsMath";

/** Reuse the same bounded, tenant-scoped signed movement set as inwards.
 * Later combined reports can summarize the raw movements once for both sides. */
export async function readOutwardsTx(tx: DbTransaction, input: InwardsScope) {
  const period = await readInwardsTx(tx, input);
  if (period.status === "unsupported") return period;
  const outwards = summarizeOutwards(period.rawMovements);
  return {
    status: period.status,
    companyId: period.companyId,
    currency: period.currency,
    companyType: period.companyType,
    commercialBasis:
      period.companyType === "supplier_partner" ? "supplier-partner-stock-lines" : "stock-linked-documents-only",
    startDate: period.startDate,
    endDate: period.endDate,
    locationIds: period.locationIds,
    ...outwards,
    rawMovements: period.rawMovements,
    exclusions: period.exclusions,
    evidenceWarnings: [
      ...new Set([
        ...period.evidenceWarnings,
        ...outwards.evidenceWarnings,
        "COMMERCIAL_DOCUMENTS_NOT_LEDGER_REVENUE",
        ...(period.companyType === "supplier_partner" ? ["SUPPLIER_PARTNER_PAYABLE_NOT_REVENUE"] : []),
        ...(period.companyType !== "erp" && period.companyType !== "supplier_partner"
          ? ["NON_ERP_COMMERCIAL_SOURCE_REQUIRED"]
          : []),
      ]),
    ],
  };
}

export function readOutwards(input: InwardsScope) {
  return db.transaction((tx) => readOutwardsTx(tx, input), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}
