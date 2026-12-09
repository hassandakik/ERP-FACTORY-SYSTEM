import { auditDigest,exactAmount } from "./cutoverAuditCore";
import type { collectCutoverCompanyControls } from "./collectCutoverCompanyControls";
type Control=Awaited<ReturnType<typeof collectCutoverCompanyControls>>;
type Delta={companyId:number;kind:"ledger"|"supplier";id:number;amount:string};

/** Only four signed account deltas per converted container are permitted.
 * Supplier balances, GIT or Purchases, all existing openings, cash, stock and net P&L
 * are conserved. Gross technical journal turnover is intentionally not compared
 * for allowed internal clearing/P&L/GIT rows; their closing and net are checked.
 */
export function assertHistoricalOtwControls(before:Control[],after:Control[],deltas:Delta[]){
  const key=(kind:string,id:number|null)=>kind+":"+(id??"-");
  const ids=(rows:Control[])=>rows.map(r=>r.companyId).sort((a,b)=>a-b).join(",");
  if(ids(before)!==ids(after)||new Set(after.map(r=>r.companyId)).size!==after.length||deltas.some(d=>!after.some(c=>c.companyId===d.companyId)))throw new Error("Incomplete affected-company reconciliation");
  for(const current of after){
    const original=before.find(c=>c.companyId===current.companyId);
    if(!original)throw new Error("Original company controls missing");
    if(auditDigest(original.stock)!==auditDigest(current.stock)||original.totals.closingNet!==current.totals.closingNet||
       original.totals.openingNet!==current.totals.openingNet||auditDigest(original.totals.pnlByClass)!==auditDigest(current.totals.pnlByClass))throw new Error("Historical conversion changed inventory, trial balance, opening or net P&L");
    const expected=new Map<string,ReturnType<typeof exactAmount>>();
    for(const delta of deltas.filter(d=>d.companyId===current.companyId)){
      const k=key(delta.kind,delta.id);
      expected.set(k,(expected.get(k)??exactAmount("0")).plus(exactAmount(delta.amount)));
    }
    const oldRows=new Map(original.ledger.map(row=>[key(row.kind,row.id),row]));
    const newRows=new Map(current.ledger.map(row=>[key(row.kind,row.id),row]));
    for(const k of new Set([...oldRows.keys(),...newRows.keys(),...expected.keys()])){
      const a=oldRows.get(k),b=newRows.get(k);
      const delta=exactAmount(b?.historicalBaseClosing??"0").minus(exactAmount(a?.historicalBaseClosing??"0"));
      if(!delta.eq(expected.get(k)??exactAmount("0"))||
          !exactAmount(a?.masterOpening??"0").eq(exactAmount(b?.masterOpening??"0")))throw new Error(`Unexpected account or opening change: ${current.companyId}:${k}`);
    }
  }
}
