import { describe,expect,it } from "vitest";
import { historicalOtwJournalPlan,historicalOtwClearingRemainder } from "../server/services/intercompany/payment-core/historicalOtwJournalPlan";
import { exactAmount } from "../server/services/intercompany/payment-core/cutoverAuditCore";
describe("historical OTW at-cost resale",()=>{
  const input={cost:"100.00",erpClearingId:1,propertiesClearingId:2,gitId:3,propertiesSupplierId:4,purchaseId:5,receivableId:6,salesId:7,cogsId:8};
  it("preserves GIT and external liability, and nets internal income and expenses",()=>{
    const plan=historicalOtwJournalPlan(input);
    const rows=Object.values(plan);
    for(const lines of rows){
      expect(lines.reduce((n,l)=>n.plus(exactAmount(String(l.debit??"0"))).minus(exactAmount(String(l.credit??"0"))),exactAmount("0")).isZero()).toBe(true);
    }
    const all=rows.flat();
    for(const id of [3,5,7,8])expect(all.filter(l=>l.ledgerAccountId===id).reduce((n,l)=>n.plus(exactAmount(String(l.debit??"0"))).minus(exactAmount(String(l.credit??"0"))),exactAmount("0")).isZero()).toBe(true);
    expect(all.filter(l=>l.supplierId!==undefined)).toEqual([{supplierId:4,credit:"100.00",narration:"Properties at-cost resale payable"}]);
  });
  it("preserves earlier payments in the remaining clearing balance, never inventing cash",()=>{
    expect(historicalOtwClearingRemainder("-30.00","100.00")).toEqual({erp:"70.00",properties:"-70.00"});
    expect(historicalOtwClearingRemainder("-100.00","100.00")).toEqual({erp:"0.00",properties:"0.00"});
    expect(historicalOtwClearingRemainder("0.00","100.00")).toEqual({erp:"100.00",properties:"-100.00"});
  });
  it("replaces periodic Purchases on the same account with no GIT posting",()=>{
    const plan=historicalOtwJournalPlan({...input,destinationPeriodicPurchaseId:9});
    const lines=Object.values(plan).flat();
    expect(lines.some(l=>l.ledgerAccountId===3)).toBe(false);
    expect(plan.erpRelease[1]).toMatchObject({ledgerAccountId:9,credit:"100.00"});
    expect(plan.destinationPurchase[0]).toMatchObject({ledgerAccountId:9,debit:"100.00"});
    expect(lines.filter(l=>l.ledgerAccountId===9).reduce((n,l)=>n.plus(exactAmount(String(l.debit??"0"))).minus(exactAmount(String(l.credit??"0"))),exactAmount("0")).isZero()).toBe(true);
    expect(()=>historicalOtwJournalPlan({...input,destinationPeriodicPurchaseId:input.gitId})).toThrow();
  });
  it("rejects invalid or aliased posting accounts",()=>{
    expect(()=>historicalOtwJournalPlan({...input,cost:"0.001"})).toThrow();
    expect(()=>historicalOtwJournalPlan({...input,cogsId:input.salesId})).toThrow();
  });
});
