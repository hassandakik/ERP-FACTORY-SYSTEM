/** Exact allocation for tracked POS stock. Pure helpers: no database or journal writes. */
const S=1000000n;
const CENT12=10000000000n;
const MAX=10n**20n-1n;
const micros=s=>{
 if(typeof s!=="string"||!/^\d{1,14}(?:\.\d{1,6})?$/.test(s))throw Error("Invalid stock decimal");
 const [w,f=""]=s.split(".");return BigInt(w)*S+BigInt(f.padEnd(6,"0"));
};
const fixed=(n,scale=6)=>{const d=10n**BigInt(scale),v=n<0n?-n:n;return (n<0n?"-":"")+v/d+"."+(v%d).toString().padStart(scale,"0");};
const round=(n,d)=>{if(n<0n||d<=0n)throw Error("Invalid cost calculation");return (n+d/2n)/d;};
const count=n=>{if(!Number.isSafeInteger(n)||n<1)throw Error("Tracked sack sales and returns require whole pieces");return n;};
const abs=n=>n<0n?-n:n;
const sum=(values)=>values.reduce((a,b)=>a+b,0n);

export function rangeMicros(line,offset,quantity){
 count(quantity);
 if(!Number.isSafeInteger(offset)||offset<0||offset+quantity>line.quantity||
   !Number.isSafeInteger(line.higherCostQuantity)||line.higherCostQuantity<0||line.higherCostQuantity>line.quantity)
   throw Error("Invalid original piece range");
 const floor=micros(line.unitCostFloor);
 if(floor*BigInt(line.quantity)+BigInt(line.higherCostQuantity)!==micros(line.totalCost))throw Error("Original allocation is inconsistent");
 return floor*BigInt(quantity)+BigInt(Math.max(0,Math.min(quantity,line.higherCostQuantity-offset)));
}
function key(r){return r.sackId+":"+r.rowNumber;}
function validateSources(sources,variantId,locationId){
 const sorted=[...sources].sort((a,b)=>a.sackId-b.sackId||a.rowNumber-b.rowNumber||a.offset-b.offset);
 const last=new Map();
 for(const r of sorted){
  count(r.quantity);count(r.sackId);count(r.rowNumber);
  if(r.variantId!==variantId||r.locationId!==locationId||!["receiving","available"].includes(r.status))
   throw Error("Unexpected sack location or stock status");
  rangeMicros(r.allocation,r.offset,r.quantity);
  const end=last.get(key(r));if(end!==undefined&&end>r.offset)throw Error("Overlapping sack ranges");
  last.set(key(r),r.offset+r.quantity);
 }
 return sorted;
}
/** Tracked receipts are consumed FIFO; legacy residual stock is explicitly untracked. */
export function planSackPosSale(stock,sources,variantId,locationId,quantity){
 count(quantity);
 const q=micros(stock.quantity),avg=micros(stock.averageCost),original=q*avg;
 const ranges=validateSources(sources,variantId,locationId);
 const trackedQty=sum(ranges.map(r=>BigInt(r.quantity)*S));
 const trackedValue=sum(ranges.map(r=>rangeMicros(r.allocation,r.offset,r.quantity)))*S;
 const legacyQty=q-trackedQty;
 if(legacyQty<0n)throw Error("Aggregate quantity is below the recorded sack stock");
 let legacyValue=original-trackedValue;
 if(legacyValue<0n&&abs(legacyValue)>=CENT12/2n||legacyQty===0n&&abs(legacyValue)>=CENT12/2n)
   throw Error("Aggregate stock value disagrees with tracked sack cost");
 if(legacyQty===0n||legacyValue<0n)legacyValue=0n;
 let remaining=quantity;
 const moved=[];
 let trackedCost=0n;
 for(const r of ranges){
  if(r.status!=="available"||remaining===0)continue;
  const n=Math.min(remaining,r.quantity),value=rangeMicros(r.allocation,r.offset,n);
  moved.push({sackId:r.sackId,sackReference:r.sackReference,rowNumber:r.rowNumber,variantId,locationId,
    offset:r.offset,quantity:n,value:fixed(value)});
  trackedCost+=value;remaining-=n;
 }
 const legacySold=BigInt(remaining)*S;
 if(legacySold>legacyQty)throw Error("Insufficient sellable stock; receiving sack pieces must be offloaded first");
 const legacyCost=legacySold===0n?0n:round(legacyValue*legacySold,legacyQty*S);
 const total=trackedCost+legacyCost,after=q-BigInt(quantity)*S;
 let afterValue=original-total*S;
 if(afterValue<0n&&abs(afterValue)>=CENT12/2n||after===0n&&abs(afterValue)>=CENT12/2n)
   throw Error("Sale cost exceeds aggregate stock value");
 const nextAverage=after===0n||afterValue<=0n?0n:round(afterValue,after);
 if(nextAverage>MAX)throw Error("Sale cost exceeds inventory precision");
 const delta=original-after*nextAverage;
 // Weighted-average projection can be lossy; never permit a material mismatch.
 if(abs(delta-total*S)>=CENT12/2n)throw Error("Sale cost cannot reconcile to aggregate inventory precision");
 return {quantity:fixed(after),averageCost:fixed(nextAverage),exactCost:fixed(total),
  unitCost:fixed(round(total,BigInt(quantity))),ranges:moved,legacyQuantity:remaining,legacyCost:fixed(legacyCost)};
}

/** Returns select the next original pieces in sale allocation order, including
 * damaged returns. Prior returned units cannot be selected a second time. */
export function planSackPosReturn(sale,alreadyReturned,quantity,resolveAllocation){
 count(quantity);
 if(!Number.isSafeInteger(alreadyReturned)||alreadyReturned<0||!Number.isSafeInteger(sale.quantity)||
   alreadyReturned+quantity>sale.quantity)throw Error("Invalid original sale return quantity");
 let cursor=0,cost=0n,legacyQuantity=0,legacyCost=0n;
 const ranges=[];
 const begin=alreadyReturned,end=begin+quantity;
 const totalQuantity=sale.ranges.reduce((n,r)=>n+r.quantity,0)+sale.legacyQuantity;
 if(totalQuantity!==sale.quantity)throw Error("Sale allocation quantity is inconsistent");
 let originalTotal=micros(sale.legacyCost);
 for(const r of sale.ranges){
   const line=resolveAllocation(r);
   const full=rangeMicros(line,r.offset,r.quantity);
   if(full!==micros(r.value))throw Error("Original sold piece cost changed");
   originalTotal+=full;
   const a=Math.max(begin,cursor),b=Math.min(end,cursor+r.quantity);
   if(a<b){
     const offset=r.offset+a-cursor,n=b-a,v=rangeMicros(line,offset,n);
     ranges.push({...r,offset,quantity:n,value:fixed(v)});cost+=v;
   }
   cursor+=r.quantity;
 }
 if(originalTotal!==micros(sale.exactCost))throw Error("Original sale total cost is inconsistent");
 const a=Math.max(begin,cursor),b=Math.min(end,cursor+sale.legacyQuantity);
 if(a<b){
   const value=micros(sale.legacyCost),n=BigInt(sale.legacyQuantity);
   legacyQuantity=b-a;
   // Prefix division makes every partial return sum exactly to the original legacy cost.
   legacyCost=(value*BigInt(b-cursor))/n-(value*BigInt(a-cursor))/n;
   cost+=legacyCost;
 }
 if(ranges.reduce((n,r)=>n+r.quantity,0)+legacyQuantity!==quantity)throw Error("Return allocation incomplete");
 return {ranges,legacyQuantity,legacyCost:fixed(legacyCost),exactCost:fixed(cost),unitCost:fixed(round(cost,BigInt(quantity)))};
}
