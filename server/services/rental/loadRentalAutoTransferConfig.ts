import { db } from "../../db";
import { rentalAutoTransferConfigs, companies, ledgerAccounts } from "@shared/schema";
import { and, eq, inArray } from "drizzle-orm";
import type { RentalModule } from "./shared/rentalLedgerAccounts";

interface LoadRentalAutoTransferConfigInput {
  companyId: number;
  module: RentalModule;
}

export async function loadRentalAutoTransferConfig({ companyId, module }: LoadRentalAutoTransferConfigInput) {
  const allCfgs = await db
    .select()
    .from(rentalAutoTransferConfigs)
    .where(and(eq(rentalAutoTransferConfigs.companyId, companyId), eq(rentalAutoTransferConfigs.module, module)));

  const enriched = await Promise.all(
    allCfgs.map(async (cfg) => {
      const [destCompany] = await db
        .select({ name: companies.name })
        .from(companies)
        .where(eq(companies.id, cfg.destCompanyId));
      const [destAccount] = await db
        .select({ name: ledgerAccounts.name })
        .from(ledgerAccounts)
        .where(eq(ledgerAccounts.id, cfg.destLedgerAccountId));
      const sourceIds = (cfg.sourceCashAccountIds ?? []) as number[];
      let sourceAccountNames: { id: number; name: string }[] = [];
      if (sourceIds.length > 0) {
        sourceAccountNames = await db
          .select({ id: ledgerAccounts.id, name: ledgerAccounts.name })
          .from(ledgerAccounts)
          .where(inArray(ledgerAccounts.id, sourceIds));
      }
      return {
        ...cfg,
        destCompanyName: destCompany?.name ?? null,
        destAccountName: destAccount?.name ?? null,
        sourceAccountNames,
      };
    })
  );
  return enriched;
}
