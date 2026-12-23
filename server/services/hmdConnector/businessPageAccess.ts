import { and, eq } from "drizzle-orm";
import { factoryUserPageAccess } from "@shared/schema";
import { factoryPageAllowsRole, hasFactoryPageGrant, FACTORY_ACCESS_REGISTRY } from "@shared/factoryAccessRegistry";
import { normalizePersistedFactoryPageKeysFailClosed } from "@shared/factoryPermissionCatalog";
import { applyCustomFactoryPageRestriction } from "@shared/customFactoryPages";
import { customDataReadAllowed } from "@shared/customDataReadPolicy";
import type { CustomUserType } from "@shared/customUserTypes";
import type { PoolClient } from "pg";
import { connectorTransaction } from "./connectorTransaction";
import business from "./business-reads.json";
const catalog = new Map(business.map((b) => ["phase5." + b.name, b]));
const pages: Record<string, string[]> = {
  "factory.stock-allocation": ["factory/stock-allocation-v5"],
  "factory.accounting": ["factory/accounts"],
  "factory.accounting.create": ["factory/accounts"],
  "factory.vouchers.create": ["factory/vouchers"],
  "factory.vouchers.edit": ["factory/vouchers"],
  "factory.vouchers.detail": ["factory/vouchers"],
  "factory.daybook": ["factory/daybook"],
  "factory.rentals": ["factory/rental/shops", "factory/rental/warehouses"],
  "factory.inventory": ["factory/location-inventory"],
  "factory.invoicing": ["factory/invoicing"],
  "factory.reports": ["factory/production-report"],
  "factory.production.reports": ["factory/production-report"],
  "factory.containers": ["factory/containers-hub"],
  "factory.containers.new": ["factory/containers-hub", "factory/accounts"],
  "factory.loading": ["factory/invoicing"],
  "factory.loading.scan": ["factory/invoicing"],
  "factory.workers": ["factory/payroll-hub"],
  "factory.payroll": ["factory/payroll-hub"],
};
export function customRead(entry: CustomUserType, id: string) {
  const b = catalog.get(id);
  if (!b) return undefined;
  if (entry.maskFinancialFields || !b.features.every((key) => entry.grants.includes(key))) return false;
  if (b.action === "export" && entry.pageActionSignatures !== undefined) return false;
  return customDataReadAllowed(entry, [b.routeId], false);
}
type Subject = { role: string; companyId: number; employeeId: string; customType?: CustomUserType };
export async function assignedFactoryPage(client: PoolClient, a: Subject, pageId: string) {
  const keys = pages[pageId];
  if (!keys) return false;
  const rows = await connectorTransaction(client)
    .select({ key: factoryUserPageAccess.pageKey })
    .from(factoryUserPageAccess)
    .where(and(eq(factoryUserPageAccess.companyId, a.companyId), eq(factoryUserPageAccess.userId, a.employeeId)))
    .for("share");
  const grants = applyCustomFactoryPageRestriction(
    normalizePersistedFactoryPageKeysFailClosed(rows.map((r) => r.key)),
    a.customType?.factoryPages
  );
  return keys.every((key) => {
    const page = FACTORY_ACCESS_REGISTRY.find((p) => p.key === key);
    return page && factoryPageAllowsRole(page, a.role) && hasFactoryPageGrant(page, grants);
  });
}
