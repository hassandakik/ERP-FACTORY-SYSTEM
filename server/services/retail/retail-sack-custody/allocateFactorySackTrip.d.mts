export interface FactorySackTripAllocation { baleId:number;goodsCost:string;billableChargeCost:string;discountCost:string;payableCost:string }
export function allocateFactorySackTrip(source:{currency:string;goodsSubtotal:string;billableChargesTotal:string;discountTotal:string;customerTotal:string;bales:readonly {baleId:number;lineTotal:string}[];charges:readonly {id:number;currency:string;kind:string;amount:string}[]}):FactorySackTripAllocation[];
export function allocateFactorySackOrderCharge(total:string,bales:readonly {baleId:number;lineTotal:string}[]):Map<number,string>;
