import type { CutoverBaseline } from "./supplierTransferPlan";
import { exactAmount } from "./cutoverAuditCore";

type Documents=CutoverBaseline["data"]["documents"];
type Voucher=Documents["voucherRows"][number];
type Line=Documents["entries"][number];

function validVoucher(v:Voucher,all:Voucher[],companyId:number,type:string,asOf:string,cost:string){
  return v.companyId===companyId&&v.voucherType===type&&!v.optional&&!v.deletedAt&&!v.reversalOfVoucherId&&
    v.currency==="USD"&&(v.effectiveDate??v.voucherDate)<=asOf&&
    exactAmount(v.totalAmount).eq(exactAmount(cost))&&
    !all.some(r=>r.reversalOfVoucherId===v.id&&!r.deletedAt&&!r.optional);
}
function side(line:Line){
  const dr=exactAmount(line.debitAmount??"0"),cr=exactAmount(line.creditAmount??"0");
  if(dr.lt(0)||cr.lt(0)||(!dr.isZero()&&!cr.isZero())||dr.plus(cr).isZero()||
      (line.transactionCurrency!==null&&line.transactionCurrency!=="USD")||
      (line.baseDebitAmount!==null&&!exactAmount(line.baseDebitAmount).eq(dr))||
      (line.baseCreditAmount!==null&&!exactAmount(line.baseCreditAmount).eq(cr)))throw new Error("Unsupported original voucher currency or line");
  const targets=[line.ledgerAccountId,line.bankAccountId,line.fixedAssetId,line.supplierId,line.employeeId,line.customerId,line.factorySupplierId].filter(id=>id!==null);
  if(targets.length!==1)throw new Error("Original voucher must contain only unambiguous single-target lines");
  return dr.minus(cr);
}

function exactPair(lines:Line[],debit:{ledgerAccountId:number},credit:{ledgerAccountId:number}|{supplierId:number},cost:string){
  if(lines.length!==2)return false;
  const amount=exactAmount(cost);
  return lines.some(l=>l.ledgerAccountId===debit.ledgerAccountId&&side(l).eq(amount))&&
    lines.some(l=>("ledgerAccountId" in credit?l.ledgerAccountId===credit.ledgerAccountId:l.supplierId===credit.supplierId)&&side(l).eq(amount.negated()));
}

/** Recognize only a proven original GIT debit or the exact existing PO
 * Purchases→GIT journal. Historical opening-transit and mixed/parent credit
 * postings are held; never infer a container's GIT from a company total. */
export function verifyOriginalOtwCapitalization(d:Documents,po:Documents["pos"][number],gitId:number,cost:string,asOf:string){
  const original=d.voucherRows.find(v=>v.id===po.voucherId);
  if(!original||!validVoucher(original,d.voucherRows,po.companyId,"Purchase",asOf,cost))throw new Error("Original PO purchase voucher is missing, reversed or mismatched");
  if(d.pos.filter(p=>p.voucherId===original.id).length!==1)throw new Error("Original voucher is shared by multiple POs");
  const lines=d.entries.filter(e=>e.voucherId===original.id);
  const gitRows=d.voucherRows.filter(v=>v.companyId===po.companyId&&!v.deletedAt&&!v.optional&&(
    v.voucherNumber==="GIT-PO-"+po.id||
    d.postingMarkers.some(m=>m.voucherId===v.id&&m.companyId===po.companyId&&m.sourceType==="perpetual-po-git"&&m.sourceId===String(po.id))));
  if(exactPair(lines,{ledgerAccountId:gitId},{supplierId:po.supplierId},cost)){
    if(gitRows.length)throw new Error("Direct GIT posting also has a linked GIT journal");
    return {mode:"direct-git" as const,purchaseVoucherId:original.id,gitVoucherId:null};
  }
  const purchases=d.ledgerMasters.filter(l=>l.companyId===po.companyId&&l.code==="PURCHASES"&&!l.deletedAt&&l.active);
  if(purchases.length!==1||!exactPair(lines,{ledgerAccountId:purchases[0].id},{supplierId:po.supplierId},cost))throw new Error("Original purchase is not a verified external payable/GIT posting");
  if(gitRows.length!==1)throw new Error("Unique existing GIT capitalization journal is required");
  const git=gitRows[0];
  if(!validVoucher(git,d.voucherRows,po.companyId,"Journal",asOf,cost)||
      !exactPair(d.entries.filter(e=>e.voucherId===git.id),{ledgerAccountId:gitId},{ledgerAccountId:purchases[0].id},cost))throw new Error("Existing GIT journal does not reconcile");
  return {mode:"purchase-and-git" as const,purchaseVoucherId:original.id,gitVoucherId:git.id};
}
