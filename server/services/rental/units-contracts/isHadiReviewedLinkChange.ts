import { companyHasRule } from "../../company-rules/companyRuleRegistry";
import { COMPANY } from "@shared/knownCompanies";
import { HADI_UNLINK_CONTRACT_IDS } from "../hadiRentalUnlinkPolicy";
import { type RentalModule } from "../../../routes/rental/shared";
import { db } from "../../../db";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { companies, insertPropertyContractSchema } from "@shared/schema";

/**
 * The rental terms a new contract keeps for its whole life: the form's choice,
 * else the company's billing default, else anniversary billing.
 */
export async function stableContractTerms(
  companyId: number,
  data: Pick<z.infer<typeof insertPropertyContractSchema>, "billingPolicy" | "openingProration" | "openingAmount">
) {
  const [company] = await db
    .select({ rentalBillingDefault: companies.rentalBillingDefault })
    .from(companies)
    .where(eq(companies.id, companyId));
  return {
    billingPolicy: data.billingPolicy ?? company?.rentalBillingDefault ?? "ANNIVERSARY",
    openingProration: data.openingProration ?? "ACTUAL_DAYS",
    openingAmount: data.openingAmount ?? null,
  } as const;
}

export const HADI_UNLINK_KEEP_HISTORY_MESSAGE =
  "Use Unlink & Keep History from HADI L'SHI Rentals to preserve the independent statements.";

/**
 * A reviewed HADI L'SHI Properties contract may not be linked to or unlinked
 * from company 1 by editing the link: Unlink & Keep History preserves the
 * independent statements.
 */
export function isHadiReviewedLinkChange(
  companyId: number,
  module: RentalModule,
  id: number,
  linkedCompanyId: number | null | undefined,
  currentLinkedCompanyId: number | null
): boolean {
  return (
    companyHasRule(companyId, "properties_rent_history") &&
    module === "PROPERTIES" &&
    HADI_UNLINK_CONTRACT_IDS.some((reviewed) => reviewed === id) &&
    linkedCompanyId !== undefined &&
    linkedCompanyId !== currentLinkedCompanyId &&
    (linkedCompanyId === COMPANY.HADI || currentLinkedCompanyId === COMPANY.HADI)
  );
}
