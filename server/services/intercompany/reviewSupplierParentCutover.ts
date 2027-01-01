import { businessToday } from "../../lib/dateUtils";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { and, eq, inArray } from "drizzle-orm";
import { companies } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { db } from "../../db";
import { storage } from "../../storage";
import { loadCompanyIntercompanyAccounts } from "../../helpers/groupIntercompany";
import { getPartyBalances } from "../accounting/balances/ledgerBalanceEngine";
import { TradingImportError } from "./container-trading-workbook/containerTradingWorkbook";
import { eligibleDestinations, withinTrustedPair } from "./getTradingSetup";
import { defined } from "@shared/defined";

const normalized = (value: string | null) => (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");

type ScopedSupplier = {
  id: number;
  companyId: number;
  code: string;
  name: string;
  taxId: string | null;
  active: boolean;
  deletedAt: Date | null;
};
type SupplierBalance = Awaited<ReturnType<typeof getPartyBalances>>["parties"][number];
type SupplierLookup = {
  sourceBalances: ReadonlyMap<number | null, SupplierBalance>;
  targetBalances: ReadonlyMap<number | null, SupplierBalance>;
  targets: ScopedSupplier[];
};

function supplierCutoverRow(supplier: ScopedSupplier, lookup: SupplierLookup) {
  const { sourceBalances, targetBalances, targets } = lookup;
  const source = sourceBalances.get(supplier.id);
  const shared = targetBalances.get(supplier.id);
  const name = normalized(supplier.name);
  const tax = normalized(supplier.taxId);
  const matches = targets
    .filter((target) => (name && name === normalized(target.name)) || (tax && tax === normalized(target.taxId)))
    .map((target) => ({
      id: target.id,
      code: target.code,
      name: target.name,
      existingBalance: targetBalances.get(target.id)?.historicalBaseClosing ?? null,
      reason: tax && tax === normalized(target.taxId) ? "tax-id-candidate" : "name-candidate",
    }));
  return {
    id: supplier.id,
    code: supplier.code,
    name: supplier.name,
    active: supplier.active,
    deleted: Boolean(supplier.deletedAt),
    opening: source?.masterOpening ?? null,
    debit: source?.periodDebit ?? null,
    credit: source?.periodCredit ?? null,
    balance: source?.historicalBaseClosing ?? null,
    sharedSupplierBalanceInProperties: shared?.historicalBaseClosing ?? null,
    matches,
  };
}

type SupplierParentCutoverReviewInput = {
  propertiesCompanyId: number;
  erpCompanyId: number;
  userId: string;
  role: string;
};

/** Read-only pair snapshot, not a certified group-wide migration baseline. */
export async function reviewSupplierParentCutover(input: SupplierParentCutoverReviewInput) {
  const { propertiesCompanyId, erpCompanyId, userId, role } = input;
  const destinations = await eligibleDestinations(propertiesCompanyId, userId, role);
  if (!destinations.some((company) => company.id === erpCompanyId)) {
    throw new TradingImportError(403, "ERP company is not authorized for Properties trading");
  }
  const asOf = businessToday();
  return withinTrustedPair(propertiesCompanyId, [erpCompanyId], async () => {
    const [properties] = await db
      .select({ id: companies.id, name: companies.name, parentCompanyId: companies.parentCompanyId })
      .from(companies)
      .where(and(eq(companies.id, propertiesCompanyId), eq(companies.companyType, "properties")));
    const erp = defined(
      destinations.find((company) => company.id === erpCompanyId),
      "authorized ERP company"
    );
    if (!properties) throw new TradingImportError(403, "Properties company not found");

    const [suppliers, erpBalances, propertiesBalances, parentAccounts, globalParentId] = await Promise.all([
      db
        .select({
          id: companyScopedSuppliers.id,
          companyId: companyScopedSuppliers.companyId,
          code: companyScopedSuppliers.code,
          name: companyScopedSuppliers.legalName,
          taxId: companyScopedSuppliers.taxId,
          active: companyScopedSuppliers.active,
          deletedAt: companyScopedSuppliers.deletedAt,
        })
        .from(companyScopedSuppliers)
        .where(inArray(companyScopedSuppliers.companyId, [propertiesCompanyId, erpCompanyId]))
        .orderBy(companyScopedSuppliers.id),
      getPartyBalances(db, { companyId: erpCompanyId, kind: "supplier", asOf }),
      getPartyBalances(db, { companyId: propertiesCompanyId, kind: "supplier", asOf }),
      loadCompanyIntercompanyAccounts(erp, [properties, ...destinations], asOf, { includeExplicitLinks: true }),
      hasRolePermission(role, "system.developer") ? storage.getParentCompanyId() : Promise.resolve(null),
    ]);
    const sourceBalances = new Map(erpBalances.parties.map((party) => [party.id, party]));
    const targetBalances = new Map(propertiesBalances.parties.map((party) => [party.id, party]));
    const sourceSuppliers = suppliers.filter((supplier) => supplier.companyId === erpCompanyId);
    const targets = suppliers.filter(
      (supplier) => supplier.companyId === propertiesCompanyId && !supplier.deletedAt && supplier.active
    );
    const lookup = { sourceBalances, targetBalances, targets };
    const rows = sourceSuppliers.map((supplier) => supplierCutoverRow(supplier, lookup));
    const visibleIds = new Set([propertiesCompanyId, ...destinations.map((company) => company.id)]);
    const children = destinations
      .filter((company) => company.parentCompanyId === erpCompanyId)
      .map(({ id, name }) => ({ id, name }));
    return {
      propertiesCompanyId,
      erpCompanyId,
      asOf,
      amountConvention: "USD historical base; debit-positive, credit-negative",
      completeGroupBaseline: false,
      properties: { id: properties.id, name: properties.name, parentCompanyId: properties.parentCompanyId },
      erp: { id: erp.id, name: erp.name, parentCompanyId: erp.parentCompanyId },
      globalParentId: globalParentId !== null && visibleIds.has(globalParentId) ? globalParentId : null,
      authorizedErpChildren: children,
      rows,
      parentAccounts: parentAccounts.map((account) => ({
        accountId: account.accountId,
        accountName: account.accountName,
        balance: account.balance,
        sources: account.sources,
        counterpartyCompanyIds: account.counterpartyCompanyIds.filter((id) => visibleIds.has(id)),
      })),
      warnings: [
        "Candidate supplier identities are unverified. No merging or balance transfer is authorized.",
        "Other posting companies, native FX, future-dated vouchers, all historical entries, child settings and journal provenance still require a complete audit.",
        "Existing intercompany opening balances are never modified by this review.",
      ],
    };
  });
}
