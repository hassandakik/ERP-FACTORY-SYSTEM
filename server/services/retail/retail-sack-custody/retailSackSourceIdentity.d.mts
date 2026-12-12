export interface FactorySackSourceIdentity {
  factoryCompanyId: number; retailCompanyId: number; customerId: number; supplierId: number;
  receivingLocationId: number; orderId: number; dispatchId: number; financialId: number;
  revision: number; baleId: number; baleReference: string; sourceScanId: string;
  sourceFingerprint: string; goodsCost: string;
  allocationVersion?: 1; orderChargeCost?: string; orderChargeFingerprint?: string; billableChargeCost?: string; discountCost?: string; payableCost?: string;
}
export function retailSackSourceKey(factoryCompanyId:number,baleId:number):string;
export function retailSackPairKey(factoryCompanyId:number,customerId:number):string;
export function assertSackSourceReplay(previous:FactorySackSourceIdentity,requested:FactorySackSourceIdentity):void;
