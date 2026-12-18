import { invalid, supplierForPolicy, type SupplierRow } from "./provisionTradingRelationshipAccounts";
import { tradingProvisioningMessages } from "./tradingProvisioningMessages";
import { uniquePropertiesSupplier } from "./tradingProvisioningPlan";

type Pair = { sourceCompanyId: number; destinationCompanyId: number };
type Existing = Parameters<typeof supplierForPolicy>[1];

export function selectTradingSupplier(
  suppliers: SupplierRow[],
  sourceName: string,
  pair: Pair,
  existing?: Existing
): SupplierRow | undefined {
  if (existing?.destinationSupplierId != null) return supplierForPolicy(suppliers, existing, sourceName);
  try {
    return uniquePropertiesSupplier(suppliers, sourceName, pair);
  } catch (error) {
    throw invalid(error instanceof Error ? error.message : tradingProvisioningMessages.ambiguousSupplier);
  }
}
