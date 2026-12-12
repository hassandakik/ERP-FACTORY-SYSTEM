import type {RetailSackCostLine} from "./retailSackCostAllocation.mjs";
export type SackLocationStatus="receiving"|"available"|"sold"|"discarded"|"in_transit";
export interface SackLocationSource {
 sackId:number;sackReference:string;sackCode:string;supplierId:number;receivedDate:string;version:number;locationId:number;
 allocation:{lines:RetailSackCostLine[]};
 contents:Array<{rowNumber:number;quantity:number;name:string;category:string;brand:string;size:string;color:string;sku:string}>;
 batches:Array<{sackId:number;rowNumber:number;variantId:number;barcode:string;locationId:number;status:SackLocationStatus;offset:number;quantity:number}>;
}
export interface SackLocationFilters {sackId?:number;supplierId?:number;locationId?:number;sackReference?:string;status?:"remaining"|"all"|SackLocationStatus;category?:string;brand?:string;size?:string;color?:string;search?:string;offset?:number;limit?:number}
export interface SackLocationRow {key:string;sackId:number;sackReference:string;sackCode:string;supplierId:number;receivedDate:string;version:number;originalLocationId:number;rowNumber:number;variantId:number;barcode:string;locationId:number;status:SackLocationStatus;name:string;category:string;brand:string;size:string;color:string;sku:string;originalQuantity:number;quantity:number;remainingQuantity:number;value:string;remainingValue:string;averageCost:string}
export interface SackLocationResult {rows:SackLocationRow[];total:number;nextOffset:number|null;summary:{receivingQuantity:number;availableQuantity:number;soldQuantity:number;discardedQuantity:number;inTransitQuantity:number;inTransitValue:string;remainingQuantity:number;remainingValue:string;receivingValue:string;availableValue:string;soldValue:string;discardedValue:string};facets:Record<"category"|"brand"|"size"|"color",string[]>}
export function projectSackLocationInventory(sacks:readonly SackLocationSource[],filters?:SackLocationFilters):SackLocationResult;
