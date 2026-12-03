export type OriginalCostLine={quantity:number;unitCostFloor:string;higherCostQuantity:number;totalCost:string};
export type SaleRange={sackId:number;sackReference:string;rowNumber:number;variantId:number;locationId:number;offset:number;quantity:number;value:string};
export type AvailableRange=Omit<SaleRange,"value">&{status:"receiving"|"available";allocation:OriginalCostLine};
export type SaleAllocation={quantity:number;ranges:SaleRange[];legacyQuantity:number;legacyCost:string;exactCost:string};
export type ReturnAllocation=Omit<SaleAllocation,"quantity">&{unitCost:string};
export function rangeMicros(line:OriginalCostLine,offset:number,quantity:number):bigint;
export function planSackPosSale(stock:{quantity:string;averageCost:string},sources:readonly AvailableRange[],variantId:number,locationId:number,quantity:number):ReturnAllocation&{quantity:string;averageCost:string};
export function planSackPosReturn(sale:SaleAllocation,alreadyReturned:number,quantity:number,resolveAllocation:(range:SaleRange)=>OriginalCostLine):ReturnAllocation;
