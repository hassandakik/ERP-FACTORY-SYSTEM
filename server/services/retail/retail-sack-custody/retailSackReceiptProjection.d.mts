export function projectSackReceipt(beforeQuantity:string,beforeAverage:string,addedQuantity:number,addedValue:string,exactValue?:string):{quantity:string;averageCost:string;valueDelta:string};
export function reconcileSackReceipt(deltas:readonly string[],total:string):{projectedDelta:string;bookedValue:string};

export function stockValue12(quantityMicros:bigint,averageMicros:bigint,exactValue?:string):bigint;

export const projectStockReceipt:typeof projectSackReceipt;
