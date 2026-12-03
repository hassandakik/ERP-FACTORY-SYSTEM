import type {OffloadSource,OffloadRange} from "./retailSackOffloadPlan.mjs";
export type ValuationEvent={operationId:number;sackId:number;fromLocationId:number;toLocationId:number;sourceAccountId:number;destinationAccountId:number;movedQuantity:number;movedValue:string;bookedValue:string;cumulativeQuantity:number;cumulativeValue:string;cumulativeBookedValue:string;movedRanges:Array<OffloadRange&{value:string}>};
export type ValuationSource={sackId:number;sack:OffloadSource;events:ValuationEvent[]};
export function valueTrackedSack(sackId:number,sack:OffloadSource,events:readonly ValuationEvent[]):{live:Array<OffloadRange&{value:string}>;bookedRemaining:string;bookedConsumed:string};
export function reconcileSackBookValue(aggregateValue:string,stockRows:ReadonlyArray<{variantId:number;locationId:number;quantity:string;averageCost:string}>,sacks:readonly ValuationSource[]):{value:string;trackedExactValue:string;trackedBookedValue:string;projectionResidual:string};
