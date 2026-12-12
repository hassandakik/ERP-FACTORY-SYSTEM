type Stock={quantity:string;averageCost:string;exactValue?:string};
type Projection=Stock&{valueDelta:string};
export function projectSackOffload(source:Stock,destination:Stock,quantity:number,value:string):{source:Projection;destination:Projection};
export function reconcileSackOffload(projections:ReadonlyArray<{source:Projection;destination:Projection}>,value:string):{sourceDelta:string;destinationDelta:string;combinedDelta:string};
