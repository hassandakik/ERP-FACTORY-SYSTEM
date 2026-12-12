import { supplierCents,supplierMoney } from "../supplierTransferReconciliation";

type TradeCost={containerId:number;destinationCompanyId:number;landed:string};
/** Keep the supplier transfer on the original owner; each resale on its own pair. */
export function projectHistoricalGroupBridge(owner:number,signedTransfer:string,trades:readonly TradeCost[]){
  const totals=new Map<number,bigint>([[owner,0n]]);
  const seen=new Set<number>();
  for(const trade of trades){
    if(seen.has(trade.containerId)||!Number.isSafeInteger(trade.containerId)||trade.containerId<=0||
      !Number.isSafeInteger(trade.destinationCompanyId)||trade.destinationCompanyId<=0)
      throw new Error("Invalid or repeated container in group bridge");
    seen.add(trade.containerId);
    const cost=supplierCents(trade.landed);
    if(cost<=0n)throw new Error("Invalid resale landed cost");
    totals.set(trade.destinationCompanyId,(totals.get(trade.destinationCompanyId)??0n)+cost);
  }
  const transfer=supplierCents(signedTransfer);
  const pairs=[...totals].sort(([a],[b])=>a-b).map(([companyId,cost])=>{
    const clearing=cost+(companyId===owner?transfer:0n);
    return {companyId,landed:supplierMoney(cost),supplierTransfer:supplierMoney(companyId===owner?transfer:0n),
      erpClearingDelta:supplierMoney(clearing),propertiesClearingDelta:supplierMoney(-clearing),
      propertiesReceivableDelta:supplierMoney(cost),erpPayableDelta:supplierMoney(-cost)};
  });
  const gross=[...totals.values()].reduce((a,b)=>a+b,0n);
  return {pairs,containerCount:trades.length,landedTotal:supplierMoney(gross),signedTransferTotal:supplierMoney(transfer),
    erpClearingDelta:supplierMoney(gross+transfer),propertiesClearingDelta:supplierMoney(-gross-transfer),
    postingAuthorized:false as const};
}

type Balance={before:string;after:string};
type Pair=ReturnType<typeof projectHistoricalGroupBridge>["pairs"][number];
export function assertHistoricalPairBridge(pair:Pair,erp:Balance,properties:Balance,resale?:{receivable:Balance;payable:Balance}){
  const delta=(b:Balance)=>supplierCents(b.after)-supplierCents(b.before);
  if(delta(erp)!==supplierCents(pair.erpClearingDelta)||delta(properties)!==supplierCents(pair.propertiesClearingDelta)||
    supplierCents(erp.before)+supplierCents(properties.before)!==0n||supplierCents(erp.after)+supplierCents(properties.after)!==0n)
    throw new Error(`Migration clearing pair does not reconcile: ${pair.companyId}`);
  if((supplierCents(pair.landed)!==0n&&!resale)||(resale&&(
    delta(resale.receivable)!==supplierCents(pair.propertiesReceivableDelta)||delta(resale.payable)!==supplierCents(pair.erpPayableDelta))))
    throw new Error(`Resale pair does not reconcile: ${pair.companyId}`);
  return {...pair,erpClearingClosing:erp.after,propertiesClearingClosing:properties.after,clearingDifference:"0.00",
    resaleDeltaDifference:"0.00",preexistingResaleDifference:resale?supplierMoney(supplierCents(resale.receivable.before)+supplierCents(resale.payable.before)):null,
    manualSettlementRequired:supplierCents(erp.after)!==0n};
}
