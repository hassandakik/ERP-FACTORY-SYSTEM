import type { RefSacNetPositionDisclosure } from "@shared/factoryRefSacReports";
/** Response shape of GET /api/factory/net-position as the Details page reads it. */
export interface AccountItem {
  id?: number;
  name: string;
  code: string;
  value: number;
  fxWalletCurrentUsd?: number;
  category: string;
  breakdown?: Array<{ label: string; native?: string; usd: number; sourceKey?: string }>;
}

export interface BreakdownItem {
  name: string;
  value: number;
}

export interface FactoryNetPositionData {
  companyId?: number;
  refSacStock?: RefSacNetPositionDisclosure;
  asOf?: string;
  businessToday?: string;
  historyCompleteness?: "current" | "partial" | "complete";
  historyWarnings?: string[];
  forUsTotal: number;
  onUsTotal: number;
  netPosition: number;
  netPositionLabel: string;
  forUs: { total: number; breakdown: BreakdownItem[]; accounts: AccountItem[] };
  onUs: { total: number; breakdown: BreakdownItem[]; accounts: AccountItem[] };
  supplierLiabilities: number;
  inventoryValue: number;
  rawMaterialValue: number;
  ledgerAssets: number;
  ledgerLiabilities: number;
}
