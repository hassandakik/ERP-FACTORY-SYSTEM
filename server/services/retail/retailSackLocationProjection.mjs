/** Exact read-only location projection. The caller validates complete sack coverage
 * and attaches the original saved item descriptors before invoking this function.
 * No catalog average costs or aggregate variant quantities enter the result. */
import { retailSackRangeCost } from "./retailSackCostAllocation.mjs";
const SCALE=1000000n;
const micros=s=>{if(typeof s!=="string"||!/^\d+\.\d{6}$/.test(s))throw Error("Invalid exact sack value");return BigInt(s.replace(".",""));};
const money=n=>`${n/SCALE}.${(n%SCALE).toString().padStart(6,"0")}`;
const normalize=s=>String(s??"").normalize("NFKC").trim().toLowerCase();
const safeAdd=(a,b)=>{const sum=a+b;if(!Number.isSafeInteger(sum))throw Error("Sack inventory quantity exceeds safe precision");return sum;};
function matches(row,f){
 if(f.sackId&&row.sackId!==f.sackId)return false;
 if(f.supplierId&&row.supplierId!==f.supplierId)return false;
 if(f.locationId&&row.locationId!==f.locationId)return false;
 if(f.sackReference&&![row.sackReference,row.sackCode].some(v=>normalize(v)===normalize(f.sackReference)))return false;
 if(f.status==="remaining"&&!["receiving","available"].includes(row.status))return false;
 if(f.status&&f.status!=="remaining"&&f.status!=="all"&&row.status!==f.status)return false;
 for(const field of ["category","brand","size","color"])if(f[field]&&normalize(row[field])!==normalize(f[field]))return false;
 if(f.search&&![row.name,row.sku,row.barcode,row.sackReference,row.sackCode,row.category,row.brand,row.size,row.color].some(v=>normalize(v).includes(normalize(f.search))))return false;
 return true;
}
export function projectSackLocationInventory(sacks,filters={}){
 const grouped=new Map();
 const facet={category:new Set(),brand:new Set(),size:new Set(),color:new Set()};
 const summary={receivingQuantity:0,availableQuantity:0,soldQuantity:0,discardedQuantity:0,inTransitQuantity:0,remainingQuantity:0};
 let remaining=0n,receiving=0n,available=0n,sold=0n,discarded=0n,inTransit=0n;
 const seenSacks=new Set();
 for(const sack of sacks){
  if(seenSacks.has(sack.sackId))throw Error("Duplicate sack in location inventory");
  seenSacks.add(sack.sackId);
  const lines=new Map(sack.allocation.lines.map(l=>[l.rowNumber,l]));
  const items=new Map(sack.contents.map(l=>[l.rowNumber,l]));
  if(lines.size!==sack.allocation.lines.length||items.size!==sack.contents.length||items.size!==lines.size)throw Error("Sack line identity mismatch");
  for(const range of sack.batches){
   const line=lines.get(range.rowNumber),item=items.get(range.rowNumber);
   if(!line||!item||line.quantity!==item.quantity||range.sackId!==sack.sackId)throw Error("Missing original sack item");
   const row={sackId:sack.sackId,sackReference:sack.sackReference,sackCode:sack.sackCode,
    supplierId:sack.supplierId,receivedDate:sack.receivedDate,version:sack.version,originalLocationId:sack.locationId,
    rowNumber:range.rowNumber,variantId:range.variantId,barcode:range.barcode,locationId:range.locationId,status:range.status,
    name:item.name,category:item.category,brand:item.brand,size:item.size,color:item.color,sku:item.sku,originalQuantity:line.quantity};
   const value=micros(retailSackRangeCost(line,range.offset,range.quantity));
   if(matches(row,{...filters,category:undefined,brand:undefined,size:undefined,color:undefined})){
    for(const field of Object.keys(facet))if(row[field])facet[field].add(row[field]);
   }
   if(!matches(row,filters))continue;
   const key=[row.sackId,row.rowNumber,row.variantId,row.locationId,row.status].join(":");
   const old=grouped.get(key);
   if(old){old.quantity=safeAdd(old.quantity,range.quantity);old.value+=value;}
   else grouped.set(key,{...row,key,quantity:range.quantity,value});
   const q=range.quantity;
   if(row.status==="receiving"){summary.receivingQuantity=safeAdd(summary.receivingQuantity,q);receiving+=value;}
   else if(row.status==="available"){summary.availableQuantity=safeAdd(summary.availableQuantity,q);available+=value;}
   else if(row.status==="sold"){summary.soldQuantity=safeAdd(summary.soldQuantity,q);sold+=value;}
   else if(row.status==="in_transit"){summary.inTransitQuantity=safeAdd(summary.inTransitQuantity,q);inTransit+=value;}
   else if(row.status==="discarded"){summary.discardedQuantity=safeAdd(summary.discardedQuantity,q);discarded+=value;}
   else throw Error("Unknown sack range state");
  }
 }
 summary.remainingQuantity=safeAdd(summary.receivingQuantity,summary.availableQuantity);
 remaining=receiving+available;
 const rows=[...grouped.values()].sort((a,b)=>b.sackId-a.sackId||a.rowNumber-b.rowNumber||a.locationId-b.locationId||a.status.localeCompare(b.status))
  .map(({value,...row})=>({...row,remainingQuantity:["receiving","available"].includes(row.status)?row.quantity:0,
    value:money(value),remainingValue:money(["receiving","available"].includes(row.status)?value:0n),
    averageCost:money((value+BigInt(row.quantity)/2n)/BigInt(row.quantity))}));
 const offset=filters.offset??0,limit=filters.limit??50;
 return {rows:rows.slice(offset,offset+limit),total:rows.length,nextOffset:offset+limit<rows.length?offset+limit:null,
  summary:{...summary,remainingValue:money(remaining),receivingValue:money(receiving),availableValue:money(available),soldValue:money(sold),discardedValue:money(discarded),inTransitValue:money(inTransit)},
  facets:Object.fromEntries(Object.entries(facet).map(([k,v])=>[k,[...v].sort((a,b)=>a.localeCompare(b))]))};
}
