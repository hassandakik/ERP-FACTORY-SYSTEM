/** Preserve pre-handover reporting and reuse the original child credit once.
 * Retired receivable and unused child remain a visible zero-balance control.
 */
export type CreditReportPair={erpCompanyId:number;pairKind:string;leftCompanyId:number;leftLedgerAccountId:number;rightCompanyId:number;rightLedgerAccountId:number|null};
export type CreditHandoverMapping={companyId:number;formerParentId:number;propertiesId:number;originalChildAccountId:number;formerReceivableId:number;unusedChildAccountId:number;propertiesReceivableId:number;effectiveDate:string};
export function projectCreditPairs<T extends CreditReportPair>(pairs:readonly T[],mappings:readonly CreditHandoverMapping[],asOf:string):T[]{
  const active=new Map<number,CreditHandoverMapping>();
  for(const m of mappings){
    if(m.effectiveDate>asOf)continue;
    if(active.has(m.companyId))throw new Error("Duplicate effective credit handover");
    active.set(m.companyId,m);
  }
  return pairs.map(p=>{
    const m=active.get(p.erpCompanyId);
    if(!m||!["legacy-credit","new-credit"].includes(p.pairKind))return p;
    if(p.rightCompanyId!==m.companyId)throw new Error("Credit handover company mismatch");
    if(p.pairKind==="legacy-credit"){
      if(p.leftCompanyId!==m.formerParentId||p.leftLedgerAccountId!==m.formerReceivableId||p.rightLedgerAccountId!==m.originalChildAccountId)
        throw new Error("Original credit reporting pair changed");
      return {...p,pairKind:"retired-credit",rightLedgerAccountId:m.unusedChildAccountId};
    }
    if(p.leftCompanyId!==m.propertiesId||p.leftLedgerAccountId!==m.propertiesReceivableId||p.rightLedgerAccountId!==m.unusedChildAccountId)
      throw new Error("New credit reporting pair changed");
    return {...p,rightLedgerAccountId:m.originalChildAccountId};
  });
}
