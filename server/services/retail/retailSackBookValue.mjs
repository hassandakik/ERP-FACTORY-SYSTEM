import {rangeMicros,bookedSackPieceCost} from "./retailSackPosAllocation.mjs";
import {summarizeSackOffload} from "./retailSackOffloadPlan.mjs";
const S=1000000n,D=S*S,HALF_CENT=D/200n;
const decimal = (value, scale) => {
 const match = typeof value === "string" && /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);
 if (!match) throw Error("Invalid valuation decimal");
 const [, sign, whole, fraction = ""] = match;
 if (fraction.length > scale) throw Error("Invalid valuation decimal");
 const magnitude = BigInt(whole) * 10n ** BigInt(scale) + BigInt(fraction.padEnd(scale, "0"));
 return sign === "-" ? -magnitude : magnitude;
};
const fixed=(n,scale)=>{const d=10n**BigInt(scale),v=n<0n?-n:n;return (n<0n?"-":"")+v/d+"."+(v%d).toString().padStart(scale,"0");};
const abs=n=>n<0n?-n:n;
const cents=n=>(n+5000n)/10000n;
const key=(r)=>r.variantId+":"+r.locationId;
function merge(ranges){
 const out=[];
 for(const r of [...ranges].sort((a,b)=>a.offset-b.offset)){
  const start=r.offset,end=r.offset+r.quantity,last=out.at(-1);
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||last&&start<last.end)
   throw Error("Overlapping or invalid offload history");
  if(last&&start===last.end)last.end=end;else out.push({start,end});
 }
 return out;
}
/** Compute booked value of tracked stock independently of its current blended
 * cost. Input sources have already passed full immutable range validation.
 * Verify historical offload intervals and cumulative totals without writing. */
export function valueTrackedSack(sackId,sack,events){
 const summary=summarizeSackOffload(sackId,sack);
 const lines=new Map(sack.allocation.lines.map(l=>[l.rowNumber,l]));
 const original=new Map(sack.batches.map(r=>[r.rowNumber,r]));
 const resolve=r=>{const line=lines.get(r.rowNumber);if(!line)throw Error("Missing original sack cost");return line;};
 const expected=new Map(),actual=new Map();
 const add=(map,r)=>{const list=map.get(r.rowNumber)??[];list.push(r);map.set(r.rowNumber,list);};
 const live=[],consumed=[];
 for(const r of sack.batches){
  if(r.status!=="receiving")add(expected,r);
  const value=rangeMicros(resolve(r),r.offset,r.quantity);
  if(r.status==="receiving"||r.status==="available")live.push({...r,value:fixed(value,6)});
  else if(r.status==="sold"||r.status==="discarded"||r.status==="in_transit")consumed.push({...r,value:fixed(value,6)});
  else throw Error("Unknown sack disposition");
 }
 let moved=0n,quantity=0,lastId=0;
 for(const e of events){
  if(!Number.isSafeInteger(e.operationId)||e.operationId<=lastId||e.sackId!==sackId||
   e.fromLocationId!==sack.locationId||e.toLocationId!==summary.destinationLocationId||
   e.sourceAccountId!==sack.offloadState?.sourceAccountId||e.destinationAccountId!==sack.offloadState?.destinationAccountId||
   !Array.isArray(e.movedRanges)||!e.movedRanges.length)throw Error("Offload identity is inconsistent");
  lastId=e.operationId;
  let value=0n,q=0;
  for(const r of e.movedRanges){
   const source=original.get(r.rowNumber);
   if(!source||r.sackId!==sackId||r.locationId!==e.toLocationId||r.variantId!==source.variantId||
      r.barcode!==source.barcode||r.status!=="available")throw Error("Offload provenance is inconsistent");
   const v=rangeMicros(resolve(r),r.offset,r.quantity);
   if(v!==decimal(r.value,6))throw Error("Offload range value changed");
   add(actual,r);value+=v;q+=r.quantity;
  }
  const prior=cents(moved);moved+=value;quantity+=q;
  if(q!==e.movedQuantity||value!==decimal(e.movedValue,6)||quantity!==e.cumulativeQuantity||
     moved!==decimal(e.cumulativeValue,6)||cents(moved)!==decimal(e.cumulativeBookedValue,2)||
     cents(moved)-prior!==decimal(e.bookedValue,2))throw Error("Offload cumulative value changed");
 }
 for(const row of new Set([...expected.keys(),...actual.keys()])){
  if(JSON.stringify(merge(expected.get(row)??[]))!==JSON.stringify(merge(actual.get(row)??[])))throw Error("Offload history coverage is incomplete");
 }
 if(quantity!==summary.priorQuantity||moved!==decimal(summary.priorValue,6))throw Error("Offload history does not reconcile");
 const originalBooked=cents(decimal(sack.baseTotal,6));
 const removedBooked=decimal(bookedSackPieceCost(events,consumed,r=>resolve(r)),2);
 if(removedBooked>originalBooked)throw Error("Sold sack booked value exceeds original receipt");
 return {live,bookedRemaining:fixed(originalBooked-removedBooked,2),bookedConsumed:fixed(removedBooked,2)};
}
/** Replace only the tracked portion of aggregate inventory. Preserve the
 * ordinary/untracked residual (including legacy negative stock on unrelated
 * rows). Fully tracked rows never inherit accumulated weighted-average dust. */
export function reconcileSackBookValue(aggregateValue,stockRows,sacks,byLocation=false){
 let value=decimal(aggregateValue,12),booked=0n,exact=0n,fullyTrackedResidual=0n;
 // Per-location changes replace the tracked part of the local blended stock;
 // actual booked assets follow the original posting account, even after remapping.
 const locationMap=new Map();
 const local=id=>{if(!locationMap.has(id))locationMap.set(id,{adjust:0n,accounts:new Map()});return locationMap.get(id);};
 const addBooked=(locationId,accountId,amount)=>{
   if(!Number.isSafeInteger(accountId)||accountId<=0)throw Error("Missing inventory account for tracked sack");
   const l=local(locationId);l.accounts.set(accountId,(l.accounts.get(accountId)??0n)+amount);
 };
 const tracked=new Map(),seen=new Set();
 for(const entry of sacks){
  if(seen.has(entry.sackId))throw Error("Duplicate sack valuation");seen.add(entry.sackId);
  const result=valueTrackedSack(entry.sackId,entry.sack,entry.events);
  booked+=decimal(result.bookedRemaining,2)*D/100n;
  if(byLocation){
    const {sack,events}=entry,lines=new Map(sack.allocation.lines.map(l=>[l.rowNumber,l]));
    const batches=new Map();
    for(const r of result.live.filter(r=>r.status==="available")){
      const accountId=r.inventoryAccountId??sack.offloadState.destinationAccountId;
      const k=r.locationId+":"+accountId;
      if(!batches.has(k))batches.set(k,{locationId:r.locationId,accountId,ranges:[]});
      batches.get(k).ranges.push(r);
    }
    let located=0n;
    for(const g of batches.values()){
      const bookedCents=decimal(bookedSackPieceCost(events,g.ranges,r=>lines.get(r.rowNumber)),2);
      addBooked(g.locationId,g.accountId,bookedCents);located+=bookedCents;
    }
    const receiving=cents(decimal(sack.baseTotal,6))-decimal(sack.offloadState?.bookedValue??"0",2);
    if(receiving<0n||located+receiving!==decimal(result.bookedRemaining,2))throw Error("Located sack value does not reconcile");
    if(result.live.some(r=>r.status==="receiving"))addBooked(sack.locationId,sack.receivingAccountId,receiving);
    else if(receiving!==0n)throw Error("Unallocated receiving asset");
  }
  for(const r of result.live){
   const k=key(r),old=tracked.get(k)??{quantity:0n,value:0n};
   old.quantity+=BigInt(r.quantity)*S;old.value+=decimal(r.value,6)*S;tracked.set(k,old);
  }
 }
 const stock=new Map();
 for(const row of stockRows){const k=key(row);if(stock.has(k))throw Error("Duplicate aggregate stock row");stock.set(k,row);}
 for(const [k,t] of tracked){
  const row=stock.get(k);
  if(!row)throw Error("Tracked sack inventory row is missing");
  const q=decimal(row.quantity,6),a=decimal(row.averageCost,6),aggregate=row.exactValue===undefined?q*a:decimal(row.exactValue,12),residual=aggregate-t.value;
  if(q<t.quantity||a<0n)throw Error("Tracked sack quantity exceeds aggregate stock");
  if(residual<0n&&abs(residual)>=HALF_CENT||q===t.quantity&&abs(residual)>=HALF_CENT)
   throw Error("Tracked sack aggregate value requires reconciliation");
  exact+=t.value;
  if(q===t.quantity||residual<0n){value-=aggregate;fullyTrackedResidual+=residual;}
  else value-=t.value;
  if(byLocation)local(row.locationId).adjust-=q===t.quantity||residual<0n?aggregate:t.value;
 }
 value+=booked;
 return {value:fixed(value,12),trackedExactValue:fixed(exact,12),trackedBookedValue:fixed(booked/(D/100n),2),
  projectionResidual:fixed(fullyTrackedResidual,12),
  locations:[...locationMap].map(([locationId,l])=>({locationId,aggregateAdjustment:fixed(l.adjust,12),
    accounts:[...l.accounts].map(([accountId,c])=>({accountId,booked:fixed(c,2)}))}))};
}
