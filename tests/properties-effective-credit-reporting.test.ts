import {describe,it,expect} from "vitest";
import {projectCreditPairs,type CreditHandoverMapping} from "../server/services/intercompany/projectCreditPairs";
const m:CreditHandoverMapping={companyId:7,formerParentId:1,propertiesId:13,originalChildAccountId:348,formerReceivableId:349,unusedChildAccountId:4211,propertiesReceivableId:4212,effectiveDate:"2026-12-08"};
const pairs=[{id:1,erpCompanyId:7,pairKind:"legacy-credit",leftCompanyId:1,leftLedgerAccountId:349,rightCompanyId:7,rightLedgerAccountId:348},{id:2,erpCompanyId:7,pairKind:"new-credit",leftCompanyId:13,leftLedgerAccountId:4212,rightCompanyId:7,rightLedgerAccountId:4211},{id:3,erpCompanyId:1,pairKind:"new-credit",leftCompanyId:13,leftLedgerAccountId:4210,rightCompanyId:1,rightLedgerAccountId:4209}];
describe("Date-effective original parent credit handover",()=>{
 it("preserves historical reporting before handover",()=>expect(projectCreditPairs(pairs,[m],"2026-12-07")).toEqual(pairs));
 it("reuses original child once and leaves retired control visible",()=>{
  const next=projectCreditPairs(pairs,[m],"2026-12-08");
  expect(next.map(p=>p.rightLedgerAccountId)).toEqual([4211,348,4209]);
  expect(next[0].pairKind).toBe("retired-credit");expect(next[1].pairKind).toBe("new-credit");
  expect(pairs[0].rightLedgerAccountId).toBe(348);
 });
 it("handles per-company slices",()=>expect(projectCreditPairs([pairs[1]],[m],"2026-12-08")[0].rightLedgerAccountId).toBe(348));
 it("rejects duplicate and mismatched mappings",()=>{
  expect(()=>projectCreditPairs(pairs,[m,m],"2026-12-08")).toThrow();
  expect(()=>projectCreditPairs(pairs,[{...m,originalChildAccountId:999}],"2026-12-08")).toThrow();
 });
});
