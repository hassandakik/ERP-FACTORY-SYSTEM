/** Phase 2: read-only identity and original-parent evidence, never posting authority. */
type Supplier={id:number;companyId:number;code:string;name:string;taxId:string|null;active:boolean;deleted:boolean};
type Po={id:number;companyId:number;containerId:number;poNumber:string;supplierId:number;voucherId:number|null;currency:string;itemsTotal:string|null;freight:string|null;surcharge:string|null;fumigation:string|null;documentCharges:string|null;otherCharges:string|null;discount:string|null;freightPaidBy:string|null;freightParentAccountId:number|null;freightOwnAccountId:number|null};
type Voucher={id:number;companyId:number;voucherNumber:string;voucherType:string;voucherDate:string;effectiveDate:string|null;description:string|null;currency:string;totalAmount:string|null;optional:boolean;deletedAt:Date|null;reversalOfVoucherId:number|null};
type Entry={id:number;companyId:number;voucherId:number;ledgerAccountId:number|null;supplierId:number|null;bankAccountId:number|null;fixedAssetId:number|null;employeeId:number|null;customerId:number|null;factorySupplierId:number|null;debitAmount:string|null;creditAmount:string|null;baseDebitAmount:string|null;baseCreditAmount:string|null;transactionCurrency:string|null;narration:string|null};
type Account={id:number;companyId:number;name:string;accountType:string;active:boolean;deletedAt:Date|null};
type Link={id:number;sourceCompanyId:number;sourceLedgerAccountId:number;destCompanyId:number;destLedgerAccountId:number;active:boolean};
type Marker={companyId:number;voucherId:number;sourceType:string;sourceId:string;idempotencyKey:string};
type Documents={supplierMasters:readonly Supplier[];pos:readonly Po[];physical:readonly {id:number;companyId:number;containerNumber:string;status:string;deleted:boolean;offloadDate:string|null}[];voucherRows:readonly Voucher[];entries:readonly Entry[];ledgerMasters:readonly Account[];settings:readonly {companyId:number;parentCreditAccountId:number|null}[];links:readonly Link[];parentMarkers:readonly Marker[];policies:readonly {destinationSupplierId:number|null;destinationCompanyId:number}[]};
type Balance={supplierId:number;total:string;matchCandidates:readonly {supplierId:number;reason:string;conflictingTaxIds:boolean}[];balanceByPostingCompany:readonly {companyId:number;canonical:string;byCurrency:readonly {currency:string;debit:string;credit:string}[]}[]};
const norm=(v:string|null)=>String(v??"").normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
const cents=(v:string|null)=>{
  const value=v??"0";
  if(!/^-?\d+(?:\.\d{1,2}0*)?$/.test(value))throw new Error("Non-cent accounting evidence");
  const negative=value.startsWith("-");
  const [whole,fraction=""]=value.replace(/^-/,"").split(".");
  const n=BigInt(whole)*100n+BigInt(fraction.slice(0,2).padEnd(2,"0"));
  return negative?-n:n;
};
function amount(v:bigint){const n=v<0n?-v:v;return (v<0n?"-":"")+(n/100n)+"."+(n%100n).toString().padStart(2,"0");}
const live=(v:Voucher,asOf:string,reversed:ReadonlySet<number>)=>!v.optional&&!v.deletedAt&&!v.reversalOfVoucherId&&!reversed.has(v.id)&&(v.effectiveDate??v.voucherDate)<=asOf;
const booked=(v:Voucher)=>v.effectiveDate??v.voucherDate;
function signed(e:Entry){
  const dr=cents(e.debitAmount),cr=cents(e.creditAmount);
  if(dr<0n||cr<0n||(dr===0n)===(cr===0n)||
    (e.transactionCurrency!==null&&e.transactionCurrency!=="USD")||
    (e.baseDebitAmount!==null&&cents(e.baseDebitAmount)!==dr)||
    (e.baseCreditAmount!==null&&cents(e.baseCreditAmount)!==cr)||
    [e.ledgerAccountId,e.supplierId,e.bankAccountId,e.fixedAssetId,e.employeeId,e.customerId,e.factorySupplierId].filter(x=>x!==null).length!==1)
      throw new Error("Unsupported parent journal leg");
  return dr-cr;
}
export function exactContainerToken(text:string|null|undefined,number:string){
  const n=number.trim().toUpperCase();
  if(!n||n.length>100)return false;
  const hay=String(text??"").toUpperCase();
  let i=hay.indexOf(n);
  while(i>=0){
    const left=i===0||!/[A-Z0-9]/.test(hay[i-1]);
    const right=i+n.length===hay.length||!/[A-Z0-9]/.test(hay[i+n.length]);
    if(left&&right)return true;
    i=hay.indexOf(n,i+1);
  }
  return false;
}
export function legacyParentNumberMatches(number:string,childId:number,poNumber:string){
  return ["IC-"+childId+"-"+poNumber+"-","IC-"+poNumber+"-","INTERCO-PARENT-"+poNumber+"-","INTERCO-"+poNumber+"-"].some(prefix=>
    number.startsWith(prefix)&&/^(?:[0-9]+|SQLFIX-[0-9]{8})$/.test(number.slice(prefix.length)));
}

/** Each exact journal candidate is bound to the original PO ID AND container,
 * supplier, date, debit account, and complete credit split. Reused PO numbers
 * can be disambiguated for review; repeated or conflicting vouchers are held.
 * Historical correction chains are explicitly a later financial verification.
 */
export function buildPhase2ParentReview(d:Documents,formerParentId:number,asOf:string){
  const owners=new Map(d.supplierMasters.map(s=>[s.id,s.companyId]));
  const vouchers=new Map(d.voucherRows.map(v=>[v.id,v]));
  const physical=new Map(d.physical.map(c=>[c.id,c]));
  const entries=new Map<number,Entry[]>();
  for(const e of d.entries){const group=entries.get(e.voucherId)??[];group.push(e);entries.set(e.voucherId,group);}
  const reversed=new Set(d.voucherRows.filter(v=>!v.optional&&!v.deletedAt&&booked(v)<=asOf&&v.reversalOfVoucherId!==null).map(v=>v.reversalOfVoucherId!));
  const journals=d.voucherRows.filter(v=>v.companyId===formerParentId&&v.voucherType==="Journal"&&v.currency==="USD"&&live(v,asOf,reversed));
  const rows=d.pos.filter(p=>p.companyId!==formerParentId&&owners.get(p.supplierId)===formerParentId).map(po=>{
    const local=po.voucherId===null?undefined:vouchers.get(po.voucherId);
    const container=physical.get(po.containerId);
    const key=po.companyId+":"+po.poNumber+":parent-intercompany";
    const markers=d.parentMarkers.filter(m=>m.sourceId===key);
    const candidates:Array<{voucherId:number;receivableAccountId:number;entryIds:number[];recorded:boolean;containerEvidence:boolean}>=[];
    let landed:string|null=null;
    const reasons:string[]=[];
    if(!container||container.companyId!==po.companyId||!local||local.companyId!==po.companyId||local.voucherType!=="Purchase"||
       !live(local,asOf,reversed)||po.currency!=="USD"||local.currency!=="USD") reasons.push("original-child-document-unresolved");
    else {
      try{
        const gross=cents(po.itemsTotal)+cents(po.freight)+cents(po.surcharge)+cents(po.fumigation)+cents(po.documentCharges)+cents(po.otherCharges)-cents(po.discount);
        landed=amount(gross);
        const freight=po.freightPaidBy==="parent"?cents(po.freight):0n;
        const freightId=freight>0n?po.freightParentAccountId:null;
        if(gross<=0n||freight<0n||freight>=gross||po.freightOwnAccountId||!["supplier","parent"].includes(po.freightPaidBy??"")||
           (freight>0n&&!freightId)||(freight===0n&&po.freightParentAccountId!==null))throw new Error("Unsupported PO costs");
        for(const v of journals){
          if(booked(v)!==booked(local)||cents(v.totalAmount)!==gross)continue;
          const recorded=markers.length===1&&markers[0].companyId===formerParentId&&markers[0].voucherId===v.id&&markers[0].sourceType==="po-import"&&markers[0].idempotencyKey==="infra:po-import:"+key;
          if(markers.length&&!recorded)continue;
          if(d.parentMarkers.some(m=>m.voucherId===v.id&&m.sourceId!==key))continue;
          const legs=entries.get(v.id)??[];
          const containerEvidence=exactContainerToken(v.description,container.containerNumber)||legs.some(e=>exactContainerToken(e.narration,container.containerNumber));
          const manualNumber=/^JOURNAL-\d+$/.test(v.voucherNumber)&&container.status==="OTW"&&!container.deleted&&!container.offloadDate&&
            d.physical.filter(c=>c.containerNumber.trim().toUpperCase()===container.containerNumber.trim().toUpperCase()).length===1;
          if(!recorded&&(!containerEvidence||(!legacyParentNumberMatches(v.voucherNumber,po.companyId,po.poNumber)&&!manualNumber)))continue;
          if(legs.length!==(freightId===null?2:3)||legs.some(e=>e.companyId!==formerParentId))continue;
          try{
            const values=legs.map(e=>({e,s:signed(e)}));
            const debit=values.filter(e=>e.s>0n);
            const ar=debit.length===1?debit[0].e.ledgerAccountId:null;
            if(ar===null||debit[0].s!==gross||!d.ledgerMasters.some(a=>a.id===ar&&a.companyId===formerParentId&&a.active&&!a.deletedAt&&/asset|intercompany/i.test(a.accountType)))continue;
            if(manualNumber&&!recorded){
              const childSettings=d.settings.filter(s=>s.companyId===po.companyId), credit=childSettings.length===1?childSettings[0].parentCreditAccountId:null;
              if(!credit||!d.links.some(l=>l.active&&((l.sourceCompanyId===formerParentId&&l.sourceLedgerAccountId===ar&&l.destCompanyId===po.companyId&&l.destLedgerAccountId===credit)||
                (l.destCompanyId===formerParentId&&l.destLedgerAccountId===ar&&l.sourceCompanyId===po.companyId&&l.sourceLedgerAccountId===credit))))continue;
            }
            if(!values.some(({e,s})=>e.supplierId===po.supplierId&&s===-(gross-freight)))continue;
            if(freightId!==null&&(!d.ledgerMasters.some(a=>a.id===freightId&&a.companyId===formerParentId&&a.active&&!a.deletedAt)||
               !values.some(({e,s})=>e.ledgerAccountId===freightId&&s===-freight)))continue;
            // A reused marker key is never definitive. Require the exact
            // container too, then hold any candidate shared across actual POs.
            if(recorded&&d.pos.filter(p=>p.companyId===po.companyId&&p.poNumber===po.poNumber).length!==1&&!containerEvidence)continue;
            candidates.push({voucherId:v.id,receivableAccountId:ar,entryIds:legs.map(e=>e.id).sort((a,b)=>a-b),recorded,containerEvidence});
          }catch{continue;}
        }
      }catch{reasons.push("unresolved-parent-accounting-basis");}
    }
    if(candidates.length!==1)reasons.push(candidates.length?"ambiguous-parent-journal":"missing-exact-parent-journal");
    return {poId:po.id,companyId:po.companyId,poNumber:po.poNumber,containerId:po.containerId,containerNumber:container?.containerNumber??null,
      otw:Boolean(container&&container.status==="OTW"&&!container.deleted&&!container.offloadDate),localVoucherId:po.voucherId,localVoucherTotal:local?.totalAmount??null,
      landed,candidates,heldReasons:reasons};
  }).sort((a,b)=>a.poId-b.poId);
  const counts=new Map<number,number>();
  for(const row of rows)for(const c of row.candidates)counts.set(c.voucherId,(counts.get(c.voucherId)??0)+1);
  return rows.map(row=>{
    if(row.candidates.some(c=>(counts.get(c.voucherId)??0)>1))row.heldReasons.push("shared-parent-journal");
    const proof=row.heldReasons.length===0?row.candidates[0]:null;
    return {...row,status:proof?(proof.recorded?"matched-recorded":"matched-legacy"):"held",
      originalParentCompanyId:proof?formerParentId:null,parentVoucherId:proof?.voucherId??null,
      parentReceivableAccountId:proof?.receivableAccountId??null,
      localCorrectionReviewRequired:row.localVoucherTotal!==null&&row.landed!==null&&row.localVoucherTotal!==row.landed&&(()=>{try{return cents(row.localVoucherTotal)!==cents(row.landed);}catch{return true;}})(),
      reviewOnly:true as const};
  });
}

export function buildPhase2SupplierReview(d:Documents,balances:readonly Balance[],sourceId:number,targetId:number,companyTypes:ReadonlyMap<number,string>,internalSupplierIds:readonly number[],companyNames:ReadonlyMap<number,string>=new Map()){
  const source=d.supplierMasters.filter(s=>s.companyId===sourceId).sort((a,b)=>a.id-b.id);
  const target=d.supplierMasters.filter(s=>s.companyId===targetId);
  const byId=new Map(balances.map(b=>[b.supplierId,b]));
  const internal=new Set(internalSupplierIds);
  return source.map(s=>{
    const b=byId.get(s.id);
    const reasons:string[]=[];
    const relatedPos=d.pos.filter(p=>p.supplierId===s.id);
    const partnerCompanyIds=[...new Set(relatedPos.filter(p=>companyTypes.get(p.companyId)==="supplier_partner").map(p=>p.companyId))].sort((a,b)=>a-b);
    // A settled legacy partner sales ledger may have no PO. Flag only where
    // the immutable voucher text explicitly identifies a configured partner
    // and the supplier has the same code/name token, not by name alone.
    const partnerJournalCompanyIds=[...companyTypes].filter(([,type])=>type==="supplier_partner").flatMap(([id])=>{
      const name=companyNames.get(id)??"";
      const tokens=name.split(/[^A-Za-z0-9]+/).filter(t=>t.length>=2);
      const token=tokens[0]??"";
      if(!token||!exactContainerToken(s.code+" "+s.name,token))return [];
      return d.entries.some(e=>e.supplierId===s.id&&exactContainerToken(e.narration,token))?[id]:[];
    }).sort((a,b)=>a-b);
    if(!s.active||s.deleted)reasons.push("inactive-or-deleted-master");
    if(internal.has(s.id))reasons.push("configured-internal-trade-supplier");
    if(partnerCompanyIds.length||partnerJournalCompanyIds.length)reasons.push("supplier-partner-history-review");
    if(!b)reasons.push("missing-signed-balance");
    if(target.some(t=>norm(t.code)===norm(s.code)||norm(t.name)===norm(s.name))||b?.matchCandidates.length)
      reasons.push("target-identity-review");
    if(source.some(t=>t.id!==s.id&&(norm(t.code)===norm(s.code)||norm(t.name)===norm(s.name))))reasons.push("source-identity-collision");
    const financialHolds:string[]=[];
    if(b?.balanceByPostingCompany.some(r=>r.companyId!==sourceId&&cents(r.canonical)!==0n))financialHolds.push("foreign-company-balance");
    if(b?.balanceByPostingCompany.some(r=>r.byCurrency.some(c=>c.currency!=="USD"&&(()=>{try{return cents(c.debit)!==cents(c.credit);}catch{return true;}})())))financialHolds.push("native-exposure");
    const proposedAction=reasons.length?"hold" as const:"create" as const;
    return {sourceSupplierId:s.id,sourceCode:s.code,sourceName:s.name,active:s.active,deleted:s.deleted,signedClosing:b?.total??null,
      relatedPoCount:relatedPos.length,partnerCompanyIds,partnerJournalCompanyIds,targetCandidateIds:b?.matchCandidates.map(c=>c.supplierId)??[],
      proposedAction,proposedTargetSupplierId:null,identityReviewReasons:reasons,financialHolds,
      evidence:"Preserve original supplier ID #"+s.id+" / company #"+sourceId+"; no automatic source-source merge. Destination master inventory checked.",
      approvalRequired:true as const};
  });
}
export function buildPhase2CreditReview(d:Documents,formerParentId:number,childIds:readonly number[],parents:ReturnType<typeof buildPhase2ParentReview>){
  return [...new Set(childIds)].sort((a,b)=>a-b).map(companyId=>{
    const settings=d.settings.filter(s=>s.companyId===companyId);
    const childCreditAccountId=settings.length===1?settings[0].parentCreditAccountId:null;
    const touching=d.links.filter(l=>l.active&&childCreditAccountId!==null&&
      ((l.sourceCompanyId===companyId&&l.sourceLedgerAccountId===childCreditAccountId)||(l.destCompanyId===companyId&&l.destLedgerAccountId===childCreditAccountId)));
    const oldLinks=touching.filter(l=>l.sourceCompanyId===formerParentId||l.destCompanyId===formerParentId);
    const linkAccounts=[...new Set(oldLinks.map(l=>l.sourceCompanyId===formerParentId?l.sourceLedgerAccountId:l.destLedgerAccountId))];
    const journalAccounts=[...new Set(parents.filter(p=>p.companyId===companyId&&p.parentReceivableAccountId!==null).map(p=>p.parentReceivableAccountId!))];
    const ids=[...new Set([...linkAccounts,...journalAccounts])].sort((a,b)=>a-b);
    const reasons:string[]=[];
    if(childCreditAccountId===null)reasons.push("missing-child-credit-setting");
    if(touching.length!==oldLinks.length)reasons.push("different-counterparty-link");
    if(ids.length!==1)reasons.push("ambiguous-or-missing-parent-receivable");
    const originalParentReceivableAccountId=ids.length===1?ids[0]:null;
    if(originalParentReceivableAccountId!==null&&!d.ledgerMasters.some(a=>a.id===originalParentReceivableAccountId&&a.companyId===formerParentId&&a.active&&!a.deletedAt&&/asset|intercompany/i.test(a.accountType)))reasons.push("parent-account-unavailable");
    return {companyId,childCreditAccountId,originalParentReceivableAccountId,linkIds:oldLinks.map(l=>l.id).sort((a,b)=>a-b),
      journalAccountIds:journalAccounts,reciprocalSamePair:oldLinks.length>1&&linkAccounts.length===1,
      missingDurableLink:oldLinks.length===0,heldReasons:reasons,approvalRequired:true as const};
  });
}
