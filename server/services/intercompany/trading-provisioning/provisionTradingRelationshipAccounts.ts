// Extracted from ./tradingAccountProvisioning.ts
import { and, eq, inArray, sql } from "drizzle-orm";
import { companies, intercompanyRelationshipPolicies, intercompanyTrades, ledgerAccounts } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { classifyAccountType } from "../../accounting/account/accountClassification";
import { TradingImportError } from "../container-trading-workbook/containerTradingWorkbook";
import {
  matchesTradingSupplierIdentity,
  normalizedTradingName,
  tradingAccountSpecs,
  type TradingAccountKey,
  type TradingAccountSpec,
} from "./tradingProvisioningPlan";
import type { DbTransaction } from "../../../db";
import { defined } from "@shared/defined";

type AccountRow = typeof ledgerAccounts.$inferSelect;

export type SupplierRow = typeof companyScopedSuppliers.$inferSelect;

type Policy = typeof intercompanyRelationshipPolicies.$inferSelect;

type Mapping = Record<TradingAccountKey, number>;

const PROVISIONING_LOCK = 741235; // Same source-level transaction lock as manual setup and import.

export const invalid = (message: string) => new TradingImportError(409, message, "INTERCOMPANY_SETUP_CONFLICT");

function usableAccount(account: AccountRow | undefined, spec: TradingAccountSpec): account is AccountRow {
  return Boolean(
    account &&
    account.companyId === spec.companyId &&
    account.deletedAt === null &&
    account.active &&
    classifyAccountType(account.accountType, account.subType) === spec.accountType.toLowerCase()
  );
}

function validatedMappedAccount(accounts: AccountRow[], spec: TradingAccountSpec, id: number): AccountRow {
  const account = accounts.find((entry) => entry.id === id);
  if (!usableAccount(account, spec)) {
    throw invalid(`Mapped ${spec.field} account is inactive, misclassified, or belongs to another company`);
  }
  return account;
}

export function supplierForPolicy(suppliers: SupplierRow[], policy: Policy, sourceName: string): SupplierRow {
  const supplier = suppliers.find((entry) => entry.id === policy.destinationSupplierId);
  if (
    !supplier ||
    !supplier.active ||
    supplier.deletedAt ||
    !matchesTradingSupplierIdentity(supplier, sourceName, policy)
  ) {
    throw invalid("Existing destination Properties supplier is missing, inactive, or has a different name");
  }
  return supplier;
}

type Company = typeof companies.$inferSelect;

function verifiedTradingCompanies(source: Company | undefined, destination: Company | undefined) {
  if (
    !source?.active ||
    source.companyType !== "properties" ||
    !destination?.active ||
    destination.companyType !== "erp"
  ) {
    throw invalid("Trading requires an active Properties company and an active ERP destination");
  }
  if (
    (source.baseCurrency || "USD").toUpperCase() !== "USD" ||
    (destination.baseCurrency || "USD").toUpperCase() !== "USD"
  ) {
    throw invalid("Intercompany container setup currently supports USD-base companies only");
  }
  if (!normalizedTradingName(source.name)) throw invalid("The Properties company must have a valid legal name");
  return { source, destination };
}

export async function provisionTradingRelationshipAccounts(
  tx: DbTransaction,
  sourceCompanyId: number,
  destinationCompanyId: number
) {
  // Serializes concurrent initial setup, manual mapping, and import for a source.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${PROVISIONING_LOCK}::integer, ${sourceCompanyId}::integer)`);

  const [sourceRow, destinationRow] = await Promise.all([
    tx.select().from(companies).where(eq(companies.id, sourceCompanyId)),
    tx.select().from(companies).where(eq(companies.id, destinationCompanyId)),
  ]).then(([sources, destinations]) => [sources[0], destinations[0]]);
  const { source, destination } = verifiedTradingCompanies(sourceRow, destinationRow);

  const [existing] = await tx
    .select()
    .from(intercompanyRelationshipPolicies)
    .where(
      and(
        eq(intercompanyRelationshipPolicies.sourceCompanyId, sourceCompanyId),
        eq(intercompanyRelationshipPolicies.destinationCompanyId, destinationCompanyId),
        eq(intercompanyRelationshipPolicies.relationshipType, "container_trade")
      )
    );

  const accounts = await tx
    .select()
    .from(ledgerAccounts)
    .where(inArray(ledgerAccounts.companyId, [sourceCompanyId, destinationCompanyId]));
  const suppliers = await tx
    .select()
    .from(companyScopedSuppliers)
    .where(eq(companyScopedSuppliers.companyId, destinationCompanyId));
  const specs = tradingAccountSpecs(source, destination);

  // Completed mappings are immutable through the auto-provisioning action.
  // A repeated click must never rewrite a historical mapping or create an audit version.
  if (
    existing?.tradeEnabled &&
    specs.every((spec) => existing[spec.field] !== null) &&
    existing.destinationSupplierId !== null
  ) {
    for (const spec of specs)
      validatedMappedAccount(accounts, spec, defined(existing[spec.field], `existing ${spec.field}`));
    const supplier = supplierForPolicy(suppliers, existing, source.name);
    return {
      done: true as const,
      value: {
        relationshipId: existing.id,
        sourceCompanyId,
        destinationCompanyId,
        tradeEnabled: true,
        status: "already_ready" as const,
        createdAccounts: 0,
        reusedAccounts: specs.length,
        createdSupplier: false,
        supplierId: supplier.id,
      },
    };
  }

  if (existing) {
    const trades = await tx
      .select({ id: intercompanyTrades.id })
      .from(intercompanyTrades)
      .where(eq(intercompanyTrades.relationshipId, existing.id))
      .limit(1);
    if (trades.length) throw invalid("Relationship has historical trades; its account mapping cannot be changed");
  }

  const resolved = {} as Mapping;
  const created: AccountRow[] = [];
  const countReusedAccounts = async () => {
    let reusedAccounts = 0;
    for (const spec of specs) {
      const mappedId = existing?.[spec.field];
      if (mappedId !== undefined && mappedId !== null) {
        resolved[spec.field] = validatedMappedAccount(accounts, spec, mappedId).id;
        reusedAccounts += 1;
        continue;
      }

      const matches = accounts.filter((entry) => entry.companyId === spec.companyId && entry.code === spec.code);
      if (matches.length > 1) throw invalid(`Duplicate ledger code ${spec.code} in company ${spec.companyId}`);
      const match = matches[0];
      if (match) {
        if (!usableAccount(match, spec)) {
          throw invalid(`Ledger code ${spec.code} already exists with the wrong type or an inactive/deleted record`);
        }
        resolved[spec.field] = match.id;
        reusedAccounts += 1;
        continue;
      }

      const [newAccount] = await tx
        .insert(ledgerAccounts)
        .values({
          companyId: spec.companyId,
          code: spec.code,
          name: spec.name,
          accountType: spec.accountType,
          active: true,
          openingBalance: "0",
        })
        .returning();
      accounts.push(newAccount);
      created.push(newAccount);
      resolved[spec.field] = newAccount.id;
    }
    return reusedAccounts;
  };
  const reusedAccounts = await countReusedAccounts();
  if (resolved.sourcePurchaseAccountId === resolved.sourceCostAccountId) {
    throw invalid("Purchases and COGS must be different accounts");
  }
  return { done: false as const, source, existing, suppliers, resolved, created, reusedAccounts };
}
