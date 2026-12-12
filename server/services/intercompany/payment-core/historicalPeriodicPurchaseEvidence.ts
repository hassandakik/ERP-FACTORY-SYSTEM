import { exactContainerToken } from "./phase2ReviewEvidence";
/** Exact, read-only proof of the original periodic purchase. Not a posting plan. */
type Money = string | null;
type Line = {
  companyId: number; voucherId: number; ledgerAccountId: number | null; supplierId: number | null;
  bankAccountId: number | null; fixedAssetId: number | null; employeeId: number | null;
  customerId: number | null; factorySupplierId: number | null;
  debitAmount: Money; creditAmount: Money; baseDebitAmount: Money; baseCreditAmount: Money;
  transactionCurrency: string | null;
  narration?:string|null;
};
type Account = {id: number; companyId: number; code: string; active: boolean; deletedAt: Date | null};
type Po = {id: number; companyId: number; containerId?:number; supplierId: number; voucherId: number | null; currency: string;
  freightPaidBy: string | null; freight: Money; freightOwnAccountId: number | null; freightParentAccountId: number | null;
  nativeLineCount: number | null; historicalExchangeRate: Money};
type Evidence = {
  inventoryCutovers: readonly {companyId: number; cutover: unknown}[];
  pos: readonly {id: number; voucherId: number | null}[];
  supplierMasters: readonly {id: number; companyId: number}[];
  ledgerMasters: readonly Account[];
  voucherRows: readonly {id: number; companyId: number; voucherType: string; voucherNumber: string;
    optional: boolean; deletedAt: Date | null; reversalOfVoucherId: number | null; currency: string;
    voucherDate: string; effectiveDate: string | null; totalAmount: Money; description?:string|null}[];
  entries: readonly Line[];
  postingMarkers: readonly {companyId: number; sourceType: string; sourceId: string}[];
  parentMarkers: readonly {sourceId: string}[];
};
function cents(value: Money): bigint {
  const text = value ?? "0";
  if (!/^\d+(?:\.\d{1,2}0*)?$/.test(text)) throw new Error("Original amount must be nonnegative and cent-exact");
  const [whole, fraction = ""] = text.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.slice(0,2).padEnd(2,"0"));
}
function money(value: bigint): string {
  return (value / 100n).toString() + "." + (value % 100n).toString().padStart(2,"0");
}
function signed(line: Line): bigint {
  const debit = cents(line.debitAmount), credit = cents(line.creditAmount);
  if ((debit === 0n) === (credit === 0n) ||
      (line.transactionCurrency !== null && line.transactionCurrency !== "USD") ||
      (line.baseDebitAmount !== null && cents(line.baseDebitAmount) !== debit) ||
      (line.baseCreditAmount !== null && cents(line.baseCreditAmount) !== credit) ||
      [line.ledgerAccountId,line.supplierId,line.bankAccountId,line.fixedAssetId,line.employeeId,line.customerId,line.factorySupplierId]
        .filter(id => id !== null).length !== 1) throw new Error("Original periodic voucher has unsupported lines");
  return debit - credit;
}
export function verifyLegacyPeriodicPurchase(
  d: Evidence, po: Po & {poNumber: string}, landed: string, asOf: string
) {
  const cutovers = d.inventoryCutovers.filter(c => c.companyId === po.companyId);
  if (cutovers.length !== 1 || cutovers[0].cutover !== null) throw new Error("Explicit absence of inventory cutover required");
  if (d.voucherRows.some(v => v.companyId === po.companyId && v.voucherNumber === "GIT-PO-" + po.id) ||
      d.postingMarkers.some(m => m.companyId === po.companyId && m.sourceType === "perpetual-po-git" && m.sourceId === String(po.id)))
    throw new Error("Historical GIT evidence must not be treated as periodic");
  if (po.currency !== "USD" || po.nativeLineCount !== null || po.historicalExchangeRate !== null ||
      !d.supplierMasters.some(s => s.id === po.supplierId && s.companyId === po.companyId) ||
      d.parentMarkers.some(m => m.sourceId === po.companyId + ":" + po.poNumber + ":parent-intercompany"))
    throw new Error("Foreign supplier, FX or legacy parent journal requires separate review");
  const gross = cents(landed);
  const original = d.voucherRows.filter(v => v.id === po.voucherId);
  const v = original[0];
  if (gross <= 0n || original.length !== 1 || !v || v.companyId !== po.companyId || v.voucherType !== "Purchase" ||
      v.currency !== "USD" || v.optional || v.deletedAt || v.reversalOfVoucherId || (v.effectiveDate ?? v.voucherDate) > asOf ||
      cents(v.totalAmount) !== gross || d.pos.filter(p => p.voucherId === v.id).length !== 1 ||
      d.voucherRows.some(r => r.reversalOfVoucherId === v.id && !r.deletedAt && !r.optional))
    throw new Error("Original periodic purchase voucher is missing, shared, reversed or mismatched");
  const purchases = d.ledgerMasters.filter(a => a.companyId === po.companyId && a.code === "PURCHASES" && a.active && !a.deletedAt);
  if (purchases.length !== 1) throw new Error("Unique original Purchases account required");
  const purchaseId = purchases[0].id;
  let freight = 0n;
  let freightId: number | null = null;
  if (po.freightPaidBy === "parent") {
    freight = cents(po.freight);
    freightId = po.freightParentAccountId;
    if (freight <= 0n || freight >= gross || po.freightOwnAccountId || !freightId || freightId === purchaseId ||
        !d.ledgerMasters.some(a => a.id === freightId && a.companyId === po.companyId && a.active && !a.deletedAt))
      throw new Error("Original parent freight credit requires exact same-company account proof");
  } else if (po.freightPaidBy !== "supplier" || po.freightOwnAccountId || po.freightParentAccountId) {
    throw new Error("Unsupported freight payer or account");
  }
  const lines = d.entries.filter(e => e.voucherId === v.id);
  if (lines.some(e => e.companyId !== po.companyId) || lines.length !== (freightId === null ? 2 : 3))
    throw new Error("Original periodic voucher has unexpected counterpart lines");
  const amounts = lines.map(line => ({line, amount: signed(line)}));
  const supplierCredit = gross - freight;
  if (!amounts.some(({line,amount}) => line.ledgerAccountId === purchaseId && amount === gross) ||
      !amounts.some(({line,amount}) => line.supplierId === po.supplierId && amount === -supplierCredit) ||
      (freightId !== null && !amounts.some(({line,amount}) => line.ledgerAccountId === freightId && amount === -freight)))
    throw new Error("Original periodic purchase and credit split do not reconcile");
  return {mode:"legacy-periodic" as const, purchaseVoucherId:v.id, purchaseAccountId:purchaseId,
    gross:money(gross), supplierCredit:money(supplierCredit), freightCredit:money(freight), freightAccountId:freightId,
    postingAuthorized:false as const};
}

type SubsidiaryEvidence = Omit<Evidence,"pos"|"ledgerMasters"|"parentMarkers"> & {
  pos: readonly {id:number;companyId:number;poNumber:string;voucherId:number|null}[];
  ledgerMasters: readonly (Account & {accountType:string})[];
  physical?:readonly {id:number;companyId:number;containerNumber:string}[];
  settings: readonly {companyId:number;parentCreditAccountId:number|null}[];
  links: readonly {sourceCompanyId:number;destCompanyId:number;sourceLedgerAccountId:number;destLedgerAccountId:number;active:boolean}[];
  parentMarkers: readonly {companyId:number;sourceId:string;sourceType:string;voucherId:number;idempotencyKey:string}[];
};
type Phase2ParentCandidate={poId:number;companyId:number;status:string;originalParentCompanyId:number|null;parentVoucherId:number|null;parentReceivableAccountId:number|null;candidates:readonly {voucherId:number;receivableAccountId:number;recorded:boolean;containerEvidence:boolean}[]};
export type HistoricalParentProof = {voucherId:number;receivableAccountId:number;evidence:string;localCorrectionVoucherIds?:number[];previousContainerNumber?:string};

function originalVoucher(d: Evidence, id:number|null, companyId:number, kind:string, gross:bigint, asOf:string) {
  const candidates=d.voucherRows.filter(v=>v.id===id);
  const v=candidates[0];
  if(candidates.length!==1||!v||v.companyId!==companyId||v.voucherType!==kind||
     v.currency!=="USD"||v.optional||v.deletedAt||v.reversalOfVoucherId||(v.effectiveDate??v.voucherDate)>asOf||
     cents(v.totalAmount)!==gross||d.voucherRows.some(r=>r.reversalOfVoucherId===v.id&&!r.deletedAt&&!r.optional))
    throw new Error("Original subsidiary or parent voucher is missing, reversed or mismatched");
  return v;
}
function matchesLegacyNumber(voucherNumber:string,companyId:number,poNumber:string,unqualifiedUnique:boolean,reviewedCorrection=false) {
  const prefixes=["IC-"+companyId+"-"+poNumber+"-",...(unqualifiedUnique?["IC-"+poNumber+"-"]:[])];
  return prefixes.some(prefix=>voucherNumber.startsWith(prefix)&&(/^[0-9]+$/.test(voucherNumber.slice(prefix.length))||reviewedCorrection&&/^SQLFIX-[0-9]{8}$/.test(voucherNumber.slice(prefix.length))));
}


/** Exact historical correction chain for a periodic child voucher where freight
 * was booked twice, then the supplier balance was cleared in two separate
 * posted journals. This validates existing evidence only, never repairs it.
 * The two explicitly reviewed journal IDs must be unique, belong to the child,
 * refer to this PO, be live USD journals, and match the exact historic legs.
 */
function verifyCorrectedSubsidiaryLocal(
  d:SubsidiaryEvidence,po:Po & {poNumber:string},gross:bigint,purchaseId:number,
  childCreditId:number,asOf:string,proof:HistoricalParentProof
) {
  const freight=cents(po.freight), ids=proof.localCorrectionVoucherIds??[];
  if(po.freightPaidBy!=="parent"||freight<=0n||freight>=gross||ids.length!==2||
     new Set(ids).size!==2||ids.some(id=>!Number.isSafeInteger(id)||id<=0||id===po.voucherId||
       d.pos.some(p=>p.voucherId===id)||d.parentMarkers.some(m=>m.voucherId===id))||
     proof.evidence.trim().length<8||proof.evidence.length>2000)
    throw new Error("Two distinct, reviewed local correction journal IDs are required");
  const local=originalVoucher(d,po.voucherId,po.companyId,"Purchase",gross+freight,asOf);
  const lines=d.entries.filter(e=>e.voucherId===local.id);
  // Four original legs: purchases/gross, supplier/gross, purchases/freight,
  // legacy parent credit/freight. Both later journals must be proven exactly.
  const same=(row:Line,account:number|null,supplier:number|null,amount:bigint)=>
    row.ledgerAccountId===account&&row.supplierId===supplier&&signed(row)===amount;
  const targets=[
    {account:purchaseId,supplier:null,amount:gross},
    {account:null,supplier:po.supplierId,amount:-gross},
    {account:purchaseId,supplier:null,amount:freight},
    {account:childCreditId,supplier:null,amount:-freight},
  ];
  if(lines.length!==4||lines.some(e=>e.companyId!==po.companyId)||
     targets.some(t=>lines.filter(e=>same(e,t.account,t.supplier,t.amount)).length!==1))
    throw new Error("Original duplicate-freight voucher shape does not match the reviewed correction model");
  const candidates=ids.map(id=>d.voucherRows.find(v=>v.id===id));
  if(candidates.some(v=>!v))throw new Error("Reviewed correction journal not captured in baseline");
  const proofFor=(amount:bigint,creditAccount:number)=>{
    const matches=ids.filter(id=>{
      const v=d.voucherRows.find(row=>row.id===id)!;
      if(cents(v.totalAmount)!==amount)return false;
      const e=d.entries.filter(row=>row.voucherId===id);
      return e.length===2&&e.every(row=>row.companyId===po.companyId)&&
        e.some(row=>same(row,null,po.supplierId,amount))&&
        e.some(row=>same(row,creditAccount,null,-amount));
    });
    if(matches.length!==1)throw new Error("Correction journals do not match the exact original supplier/credit and freight reversal legs");
    const v=originalVoucher(d,matches[0],po.companyId,"Journal",amount,asOf);
    // The transfer was booked with the original purchase. A subsequent
    // correction is allowed only on or after that date, and before the cutover.
    if((v.effectiveDate??v.voucherDate)<(local.effectiveDate??local.voucherDate))
      throw new Error("Correction predates its original PO");
    return v;
  };
  const transfer=proofFor(gross-freight,childCreditId), correction=proofFor(freight,purchaseId);
  if(transfer.id===correction.id||
     (transfer.effectiveDate??transfer.voucherDate)!==(local.effectiveDate??local.voucherDate)||
     (correction.effectiveDate??correction.voucherDate)<(transfer.effectiveDate??transfer.voucherDate))
    throw new Error("Original local correction chain dates or identities do not reconcile");
  // Net across all three live vouchers: Purchases Dr gross; old parent Cr
  // gross; original supplier zero. No cash, stock, opening or other legs.
  return {local,localCorrectionVoucherIds:[transfer.id,correction.id]};
}

function exactVoucherToken(d:SubsidiaryEvidence,v:Evidence["voucherRows"][number],token:string){
  return exactContainerToken(v.description,token)||d.entries.some(e=>e.voucherId===v.id&&e.companyId===v.companyId&&exactContainerToken(e.narration,token));
}
function reviewedCurrentContainer(d:SubsidiaryEvidence,po:Po){
  const current=d.physical?.find(c=>c.id===po.containerId&&c.companyId===po.companyId);
  if(!current||!current.containerNumber.trim()||d.physical!.filter(c=>c.containerNumber.trim().toUpperCase()===current.containerNumber.trim().toUpperCase()).length!==1)
    throw new Error("Unique original physical container required for reviewed correction");
  return current;
}
/** Existing single reclassification: original child Dr Purchases / Cr supplier,
 * then Dr that supplier / Cr the exact old parent account. No new correction.
 */
function verifySingleSubsidiaryTransfer(d:SubsidiaryEvidence,po:Po&{poNumber:string},gross:bigint,purchaseId:number,creditId:number,asOf:string,proof:HistoricalParentProof){
  const current=reviewedCurrentContainer(d,po),ids=proof.localCorrectionVoucherIds??[];
  if(po.freightPaidBy!=="supplier"||po.freightOwnAccountId||po.freightParentAccountId||ids.length!==1||
    !Number.isSafeInteger(ids[0])||ids[0]<=0||ids[0]===po.voucherId||d.pos.some(p=>p.voucherId===ids[0])||
    d.parentMarkers.some(m=>m.voucherId===ids[0])||proof.evidence.trim().length<8||proof.evidence.length>2000)
    throw new Error("Reviewed single supplier-to-parent correction is invalid");
  const local=originalVoucher(d,po.voucherId,po.companyId,"Purchase",gross,asOf);
  const correction=originalVoucher(d,ids[0],po.companyId,"Journal",gross,asOf);
  const date=(v:Evidence["voucherRows"][number])=>v.effectiveDate??v.voucherDate;
  const identity=(v:Evidence["voucherRows"][number])=>exactVoucherToken(d,v,current.containerNumber)&&exactVoucherToken(d,v,po.poNumber);
  if(date(correction)!==date(local)||!identity(local)||!identity(correction))throw new Error("Original PO and single correction identity or date differs");
  const candidates=d.voucherRows.filter(v=>v.companyId===po.companyId&&v.voucherType==="Journal"&&v.currency==="USD"&&!v.optional&&!v.deletedAt&&!v.reversalOfVoucherId&&date(v)<=asOf&&identity(v)&&
    !d.voucherRows.some(r=>r.reversalOfVoucherId===v.id&&!r.deletedAt&&!r.optional)&&
    d.entries.some(e=>e.voucherId===v.id&&(e.supplierId===po.supplierId||e.ledgerAccountId===creditId)));
  if(candidates.length!==1||candidates[0].id!==correction.id)throw new Error("Single local correction must be unique for original PO and container");
  const exact=(v:number,debitAccount:number|null,debitSupplier:number|null,creditAccount:number|null,creditSupplier:number|null)=>{
    const rows=d.entries.filter(e=>e.voucherId===v);
    return rows.length===2&&rows.every(e=>e.companyId===po.companyId)&&
      rows.some(e=>e.ledgerAccountId===debitAccount&&e.supplierId===debitSupplier&&signed(e)===gross)&&
      rows.some(e=>e.ledgerAccountId===creditAccount&&e.supplierId===creditSupplier&&signed(e)===-gross);
  };
  if(!exact(local.id,purchaseId,null,null,po.supplierId)||!exact(correction.id,null,po.supplierId,creditId,null))
    throw new Error("Single local correction does not exactly reclassify the original supplier liability");
  return {local,localCorrectionVoucherIds:[correction.id]};
}

/** A subsidiary PO is not the source supplier's payable. Verify both original
 * journals separately, using recorded posting identity or an exact legacy
 * number with explicit reviewed IDs. Keep both legacy credit accounts intact.
 */
export function verifyLegacySubsidiaryPurchase(
  d: SubsidiaryEvidence, po: Po & {poNumber:string}, originalParentCompanyId:number,
  landed:string, asOf:string, approved?:HistoricalParentProof, phase2Candidate?:Phase2ParentCandidate
) {
  if(originalParentCompanyId===po.companyId||!d.supplierMasters.some(s=>s.id===po.supplierId&&s.companyId===originalParentCompanyId)||
      po.currency!=="USD"||po.nativeLineCount!==null||po.historicalExchangeRate!==null)
    throw new Error("Original supplier must belong to the verified historical parent");
  for(const companyId of [po.companyId,originalParentCompanyId]){
    const cutovers=d.inventoryCutovers.filter(c=>c.companyId===companyId);
    if(cutovers.length!==1||cutovers[0].cutover!==null)throw new Error("Both old books need explicit periodic accounting evidence");
  }
  if(d.voucherRows.some(v=>v.companyId===po.companyId&&v.voucherNumber==="GIT-PO-"+po.id)||
     d.postingMarkers.some(m=>m.companyId===po.companyId&&m.sourceType==="perpetual-po-git"&&m.sourceId===String(po.id)))
    throw new Error("Subsidiary GIT evidence requires separate review");
  const gross=cents(landed);
  if(gross<=0n)throw new Error("Positive exact original landed amount required");
  const purchase=d.ledgerMasters.filter(a=>a.companyId===po.companyId&&a.code==="PURCHASES"&&a.active&&!a.deletedAt);
  const settings=d.settings.filter(s=>s.companyId===po.companyId);
  const childCreditId=settings.length===1?settings[0].parentCreditAccountId:null;
  if(purchase.length!==1||!childCreditId||childCreditId===purchase[0].id||
     !d.ledgerMasters.some(a=>a.companyId===po.companyId&&a.id===childCreditId&&a.active&&!a.deletedAt))
    throw new Error("Original child Purchases and parent-credit account mapping required");
  const single=approved?.localCorrectionVoucherIds?.length===1;
  if(approved?.previousContainerNumber!==undefined&&!single)throw new Error("Previous container number requires a reviewed single correction");
  const corrected=single?
    verifySingleSubsidiaryTransfer(d,po,gross,purchase[0].id,childCreditId,asOf,approved!):
    approved?.localCorrectionVoucherIds?.length?verifyCorrectedSubsidiaryLocal(d,po,gross,purchase[0].id,childCreditId,asOf,approved):null;
  const local=corrected?.local??originalVoucher(d,po.voucherId,po.companyId,"Purchase",gross,asOf);
  if(d.pos.filter(p=>p.voucherId===local.id).length!==1)throw new Error("Shared original purchase voucher");
  const localLines=d.entries.filter(e=>e.voucherId===local.id);
  if(!corrected&&(localLines.length!==2||localLines.some(e=>e.companyId!==po.companyId)||
     !localLines.some(e=>e.ledgerAccountId===purchase[0].id&&signed(e)===gross)||
     !localLines.some(e=>e.ledgerAccountId===childCreditId&&signed(e)===-gross)))
    throw new Error("Subsidiary original Purchases and parent-credit legs do not reconcile; review any existing correction journals");
  // A marker, if present, is authoritative. Never fall back from conflicting
  // marker evidence to a narration or amount match.
  const key=po.companyId+":"+po.poNumber+":parent-intercompany";
  const markers=d.parentMarkers.filter(m=>m.sourceId===key);
  const samePoKey=d.pos.filter(p=>p.companyId===po.companyId&&p.poNumber===po.poNumber);
  const reviewedCandidate=phase2Candidate&&phase2Candidate.poId===po.id&&phase2Candidate.companyId===po.companyId&&phase2Candidate.originalParentCompanyId===originalParentCompanyId&&phase2Candidate.status!=="held"&&phase2Candidate.candidates.length===1&&phase2Candidate.candidates[0].voucherId===phase2Candidate.parentVoucherId&&phase2Candidate.candidates[0].receivableAccountId===phase2Candidate.parentReceivableAccountId&&phase2Candidate.candidates[0].containerEvidence?phase2Candidate.candidates[0]:null;
  if(samePoKey.length!==1&&!reviewedCandidate)throw new Error("Ambiguous original subsidiary PO identity");
  const uniquePoNumber=d.pos.filter(p=>p.poNumber===po.poNumber).length===1;
  const numberCandidates=d.voucherRows.filter(v=>v.companyId===originalParentCompanyId&&v.voucherType==="Journal"&&
    !v.deletedAt&&!v.optional&&matchesLegacyNumber(v.voucherNumber,po.companyId,po.poNumber,uniquePoNumber,Boolean(corrected&&approved)));
  let parentVoucherId:number;
  if(reviewedCandidate){
    if(markers.length&&(!reviewedCandidate.recorded||markers.length!==1||markers[0].voucherId!==reviewedCandidate.voucherId||markers[0].companyId!==originalParentCompanyId||markers[0].sourceType!=="po-import"||markers[0].idempotencyKey!=="infra:po-import:"+key))throw new Error("Conflicting durable original parent identity");
    if(d.parentMarkers.some(m=>m.voucherId===reviewedCandidate.voucherId&&m.sourceId!==key))throw new Error("Parent journal belongs to another recorded PO");
    parentVoucherId=reviewedCandidate.voucherId;
  }else if(markers.length){
    if(markers.length!==1||markers[0].companyId!==originalParentCompanyId||
       markers[0].sourceType!=="po-import"||markers[0].idempotencyKey!=="infra:po-import:"+key||
       d.parentMarkers.some(m=>m.voucherId===markers[0].voucherId&&m.sourceId!==key)||
       numberCandidates.some(v=>v.id!==markers[0].voucherId))throw new Error("Conflicting original parent posting identity");
    parentVoucherId=markers[0].voucherId;
  }else{
    if(numberCandidates.length!==1)throw new Error("Unique original parent journal number or durable posting identity required");
    parentVoucherId=numberCandidates[0].id;
    if(d.parentMarkers.some(m=>m.voucherId===parentVoucherId))throw new Error("Parent journal belongs to another recorded PO");
  }
  const parent=originalVoucher(d,parentVoucherId,originalParentCompanyId,"Journal",gross,asOf);
  if(single){
    const current=reviewedCurrentContainer(d,po),previous=approved!.previousContainerNumber?.trim().toUpperCase();
    if(approved!.previousContainerNumber!==undefined&&(!previous||!(/^[A-Z]{4}\d{7}$/.test(previous))||previous===current.containerNumber.trim().toUpperCase()||
      d.physical!.some(c=>c.containerNumber.trim().toUpperCase()===previous)))throw new Error("Reviewed previous container number is invalid or belongs to another physical container");
    // Do not infer renumbering, or override conflicting durable/Phase 2 evidence.
    if(markers.length||samePoKey.length!==1||!matchesLegacyNumber(parent.voucherNumber,po.companyId,po.poNumber,false,true)||
      numberCandidates.length!==1||numberCandidates[0].id!==parent.id||
      (phase2Candidate?.candidates.some(c=>c.voucherId!==parent.id))||
      !exactVoucherToken(d,parent,previous??current.containerNumber)||!exactVoucherToken(d,parent,po.poNumber))
      throw new Error("Reviewed parent journal does not prove the original container and unique child PO");
  }
  if((parent.effectiveDate??parent.voucherDate)!==(local.effectiveDate??local.voucherDate))
    throw new Error("Original parent and child accounting dates differ");
  const parentLines=d.entries.filter(e=>e.voucherId===parent.id);
  if(parentLines.some(e=>e.companyId!==originalParentCompanyId))throw new Error("Foreign original parent journal entry");
  const debits=parentLines.filter(e=>signed(e)>0n);
  const receivableId=debits.length===1?debits[0].ledgerAccountId:null;
  if(!receivableId||signed(debits[0])!==gross||
     !d.ledgerMasters.some(a=>a.id===receivableId&&a.companyId===originalParentCompanyId&&a.active&&!a.deletedAt&&/asset/i.test(a.accountType)))
    throw new Error("Exact original parent receivable debit required");
  const pairLinks=d.links.filter(l=>l.active&&(
    (l.sourceCompanyId===po.companyId&&l.sourceLedgerAccountId===childCreditId)||
    (l.destCompanyId===po.companyId&&l.destLedgerAccountId===childCreditId)||
    (l.sourceCompanyId===originalParentCompanyId&&l.sourceLedgerAccountId===receivableId)||
    (l.destCompanyId===originalParentCompanyId&&l.destLedgerAccountId===receivableId)));
  const matchesPair=(l:SubsidiaryEvidence["links"][number])=>
    (l.sourceCompanyId===po.companyId&&l.sourceLedgerAccountId===childCreditId&&l.destCompanyId===originalParentCompanyId&&l.destLedgerAccountId===receivableId)||
    (l.destCompanyId===po.companyId&&l.destLedgerAccountId===childCreditId&&l.sourceCompanyId===originalParentCompanyId&&l.sourceLedgerAccountId===receivableId);
  if(pairLinks.some(l=>!matchesPair(l)))throw new Error("Original credit account is linked to a different counterparty");
  if(single&&!pairLinks.some(matchesPair))throw new Error("Verified linked credit pair required for reviewed single correction");
  let freight=0n,freightId:number|null=null;
  if(po.freightPaidBy==="parent"){
    freight=cents(po.freight);freightId=po.freightParentAccountId;
    if(freight<=0n||freight>=gross||po.freightOwnAccountId||!freightId||freightId===receivableId||
       !d.ledgerMasters.some(a=>a.id===freightId&&a.companyId===originalParentCompanyId&&a.active&&!a.deletedAt))
      throw new Error("Original parent freight credit requires exact parent-owned account proof");
  }else if(po.freightPaidBy!=="supplier"||po.freightOwnAccountId||po.freightParentAccountId){
    throw new Error("Unsupported original subsidiary freight ownership");
  }
  if(parentLines.length!==(freightId===null?2:3)||
     !parentLines.some(e=>e.supplierId===po.supplierId&&signed(e)===-(gross-freight))||
     (freightId!==null&&!parentLines.some(e=>e.ledgerAccountId===freightId&&signed(e)===-freight)))
    throw new Error("Original parent supplier and freight credit split does not reconcile");
  if(reviewedCandidate&&reviewedCandidate.receivableAccountId!==receivableId)throw new Error("Phase 2 original account evidence changed");
  if(approved&&(approved.voucherId!==parent.id||approved.receivableAccountId!==receivableId||
      approved.evidence.trim().length<8||approved.evidence.length>2000))throw new Error("Reviewed historical parent evidence differs from the original journals");
  const needsExplicitParentProof=(!markers.length||!pairLinks.length||samePoKey.length!==1)&&!approved;
  return {mode:"legacy-subsidiary-periodic" as const,purchaseVoucherId:local.id,purchaseAccountId:purchase[0].id,
    gross:money(gross),supplierCredit:money(gross-freight),freightCredit:money(freight),freightAccountId:freightId,
    originalParentCompanyId,parentVoucherId:parent.id,childCreditAccountId:childCreditId,parentReceivableAccountId:receivableId,
    parentProofKind:markers.length?"recorded":"legacy-number-candidate",needsExplicitParentProof,
    localCorrectionVoucherIds:corrected?.localCorrectionVoucherIds??[],
    postingAuthorized:false as const};
}
