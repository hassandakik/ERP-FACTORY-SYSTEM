/** Exact USD reconciliation shared by preview, rehearsal and archived statements.
 * Strings remain decimal money; no floating-point sums or fabricated cash. */
export function supplierCents(value:string):bigint{
  if(!/^-?\d+(?:\.\d{1,2}0*)?$/.test(value))throw new Error("Supplier amount is not exact cents");
  const [whole,fraction=""]=value.replace(/^-/,"").split(".");
  const n=BigInt(whole)*100n+BigInt(fraction.slice(0,2).padEnd(2,"0"));
  return value.startsWith("-")?-n:n;
}
export function supplierMoney(value:bigint):string{
  const n=value<0n?-value:value;
  return (value<0n?"-":"")+(n/100n).toString()+"."+(n%100n).toString().padStart(2,"0");
}
type Transfer={sourceSupplierId:number;balance:string};
export function projectSupplierTransferBridge(rows:readonly Transfer[]){
  const seen=new Set<number>();
  let payables=0n,advances=0n,zeroCount=0;
  for(const row of rows){
    if(!Number.isSafeInteger(row.sourceSupplierId)||row.sourceSupplierId<=0||seen.has(row.sourceSupplierId))throw new Error("Repeated or invalid supplier transfer identity");
    seen.add(row.sourceSupplierId);
    const value=supplierCents(row.balance);
    if(value<0n)payables-=value;else if(value>0n)advances+=value;else zeroCount++;
  }
  const net=advances-payables;
  return {supplierCount:rows.length,zeroCount,nonzeroCount:rows.length-zeroCount,
    grossPayables:supplierMoney(payables),grossAdvances:supplierMoney(advances),
    signedExternalBalance:supplierMoney(net),sourceClearingDelta:supplierMoney(net),propertiesClearingDelta:supplierMoney(-net),
    journalDebitTotalPerCompany:supplierMoney(payables+advances),journalCreditTotalPerCompany:supplierMoney(payables+advances),
    groupMatchedClearing:supplierMoney(net<0n?-net:net),groupClearingDifference:"0.00",
    externalSupplierBalanceDifference:"0.00",cashMovement:"0.00",openingBalanceMovement:"0.00",
    postingAuthorized:false as const};
}
export function reconcileSupplierClearing(input:{
  projected:ReturnType<typeof projectSupplierTransferBridge>;
  sourceBefore:string;sourceAfter:string;targetBefore:string;targetAfter:string;
}){
  const source=supplierCents(input.sourceAfter)-supplierCents(input.sourceBefore);
  const target=supplierCents(input.targetAfter)-supplierCents(input.targetBefore);
  if(source!==supplierCents(input.projected.sourceClearingDelta)||target!==supplierCents(input.projected.propertiesClearingDelta)||source+target!==0n)
    throw new Error("Supplier clearing pair delta is not fully matched");
  const old=supplierCents(input.sourceBefore)+supplierCents(input.targetBefore);
  if(old!==0n||supplierCents(input.sourceAfter)+supplierCents(input.targetAfter)!==0n)
    throw new Error("Existing or final migration clearing pair has an unmatched balance");
  return {sourceClosing:supplierMoney(supplierCents(input.sourceAfter)),propertiesClosing:supplierMoney(supplierCents(input.targetAfter)),
    matched:supplierMoney(source<0n?-source:source),difference:"0.00",manualSettlementRequired:source!==0n};
}
