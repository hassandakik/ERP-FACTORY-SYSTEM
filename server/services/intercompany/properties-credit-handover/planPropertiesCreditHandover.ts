/**
 * Read-only planning for a follow-up to the committed v1 Properties cutover.
 * The old owner and voucher identities must survive. This module does NOT
 * post journals, change enrollment, or grant authority to do either.
 */
export type CreditEnrollment = {
  erpCompanyId:number;
  propertiesCompanyId:number;
  formerParentCompanyId:number|null;
  formerChildCreditAccountId:number|null;
  formerParentReceivableAccountId:number|null;
  newChildCreditAccountId:number;
  newParentReceivableAccountId:number;
};
export type CreditBalance = {
  companyId:number; accountId:number; signedClosing:string;
  /** True only when the fresh evidence proves no posting or opening history. */
  unused:boolean;
};
function cents(value:string):bigint{
  if(!/^-?\d+\.\d{2}$/.test(value))throw new Error("Exact cent balance required");
  const sign=value.startsWith("-")?-1n:1n;
  const [whole,fraction]=value.replace(/^-/,"").split(".");
  return sign*(BigInt(whole)*100n+BigInt(fraction));
}
function money(value:bigint):string{
  const abs=value<0n?-value:value;
  return (value<0n?"-":"")+(abs/100n).toString()+"."+(abs%100n).toString().padStart(2,"0");
}
type Entry={accountId:number|null;accountRole:"former-parent-receivable"|"properties-successor"|"handover-clearing";debit:string;credit:string};
function entry(accountId:number|null,accountRole:Entry["accountRole"],signed:bigint):Entry{
  return {accountId,accountRole,debit:money(signed>0n?signed:0n),credit:money(signed<0n?-signed:0n)};
}

export function planPropertiesCreditHandover(input:{
  formerParentId:number;propertiesId:number;
  enrollments:readonly CreditEnrollment[];
  balances:readonly CreditBalance[];
}){
  if(input.formerParentId===input.propertiesId)throw new Error("Distinct former and new parent required");
  const indexed=new Map<string,CreditBalance>();
  for(const row of input.balances){
    const key=row.companyId+":"+row.accountId;
    if(indexed.has(key))throw new Error("Repeated account balance evidence");
    cents(row.signedClosing);
    indexed.set(key,row);
  }
  const account=(companyId:number,id:number)=>{
    const row=indexed.get(companyId+":"+id);
    if(!row)throw new Error(`Missing current account evidence: ${companyId}:${id}`);
    return row;
  };
  const seen=new Set<number>(),used=new Set<number>();
  let total=0n;
  const rows=input.enrollments.slice().sort((a,b)=>a.erpCompanyId-b.erpCompanyId).map(e=>{
    if(e.propertiesCompanyId!==input.propertiesId||e.erpCompanyId===input.propertiesId||seen.has(e.erpCompanyId))
      throw new Error("Invalid or repeated enrolled company");
    seen.add(e.erpCompanyId);
    const root=e.erpCompanyId===input.formerParentId;
    const ids=[e.newChildCreditAccountId,e.newParentReceivableAccountId,...(root?[]:[e.formerChildCreditAccountId,e.formerParentReceivableAccountId])];
    for(const id of ids){
      validateCreditId(id, used);
    }
    const newChild=account(e.erpCompanyId,e.newChildCreditAccountId),target=account(input.propertiesId,e.newParentReceivableAccountId);
    if(root){
      if(e.formerParentCompanyId!==null||e.formerChildCreditAccountId!==null||e.formerParentReceivableAccountId!==null)
        throw new Error("Former parent must retain its own new credit pair");
      return {companyId:e.erpCompanyId,action:"keep-new-pair" as const,
        effectiveChildAccountId:e.newChildCreditAccountId,propertiesReceivableAccountId:e.newParentReceivableAccountId,
        formerParentReceivableAccountId:null,unusedChildAccountId:null,carryBalance:"0.00",
        heldReasons:[] as string[],journals:[] as {companyId:number;entries:Entry[]}[]};
    }
    if(e.formerParentCompanyId!==input.formerParentId||e.formerChildCreditAccountId===null||e.formerParentReceivableAccountId===null)
      throw new Error("Missing verified original parent/child account pair");
    const old=account(input.formerParentId,e.formerParentReceivableAccountId),child=account(e.erpCompanyId,e.formerChildCreditAccountId);
    const balance=cents(old.signedClosing),heldReasons:string[]=[];
    if(balance+cents(child.signedClosing)!==0n)heldReasons.push("original-pair-does-not-reconcile");
    if(cents(newChild.signedClosing)!==0n||!newChild.unused)heldReasons.push("duplicate-child-account-not-unused");
    if(cents(target.signedClosing)!==0n||!target.unused)heldReasons.push("successor-account-not-unused");
    const journals: {companyId:number;entries:Entry[]}[]=[];
    if(!heldReasons.length&&balance!==0n){
      // Assign the receivable, not the original master or its vouchers.
      // Separate Hadi/Properties handover clearing legs mirror each other.
      // No child, income, expense, cash, supplier or inventory journal.
      journals.push({companyId:input.formerParentId,entries:[
        entry(e.formerParentReceivableAccountId,"former-parent-receivable",-balance),
        entry(null,"handover-clearing",balance)]});
      journals.push({companyId:input.propertiesId,entries:[
        entry(e.newParentReceivableAccountId,"properties-successor",balance),
        entry(null,"handover-clearing",-balance)]});
      total+=balance;
    }
    return {companyId:e.erpCompanyId,action:"reuse-original-child-credit" as const,
      effectiveChildAccountId:e.formerChildCreditAccountId,propertiesReceivableAccountId:e.newParentReceivableAccountId,
      formerParentReceivableAccountId:e.formerParentReceivableAccountId,unusedChildAccountId:e.newChildCreditAccountId,
      carryBalance:old.signedClosing,heldReasons,journals};
  });
  if(!seen.has(input.formerParentId))throw new Error("Former parent enrollment missing");
  const held=rows.some(r=>r.heldReasons.length>0);
  return {rows,signedTransferTotal:money(total),held,
    // This cannot be used as a posting authorization. The actual writer must
    // re-read all balances/links under locks, resolve clearing account IDs,
    // append the effective account mapping and compare consolidation reports.
    postingAuthorized:false as const,requiresCoordinatedAccountHandover:true as const};
}

function validateCreditId(id: number | null, used: Set<number>) {
  if (id === null || !Number.isSafeInteger(id) || id <= 0 || used.has(id))
    throw new Error("Invalid or repeated credit account identity");
  used.add(id);
}
