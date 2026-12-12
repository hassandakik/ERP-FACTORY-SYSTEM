import { describe,expect,it } from "vitest";
import { historicalPolicySnapshot,assertHistoricalPolicySnapshot,selectHistoricalGroupScope } from "../server/services/intercompany/payment-core/historicalLifecyclePolicy";
const policy={id:1,sourceCompanyId:10,destinationCompanyId:20,baseCurrency:"USD",relationshipType:"container_trade",sourceReceivableAccountId:100,sourcePurchaseAccountId:101,sourceSalesAccountId:102,sourceCostAccountId:103,destinationGitAccountId:104,destinationSupplierId:100};
describe("Historical lifecycle immutable posting identities",()=>{
  it("allows distinct ledger identities and a supplier in its own ID namespace",()=>expect(()=>assertHistoricalPolicySnapshot(historicalPolicySnapshot(policy),policy)).not.toThrow());
  it("rejects every changed recorded field",()=>{const snapshot=historicalPolicySnapshot(policy);for(const [key,value] of Object.entries(policy))expect(()=>assertHistoricalPolicySnapshot(snapshot,{...policy,[key]:typeof value==="number"?value+1000:"changed"})).toThrow();});
  it("rejects incomplete or aliased posting targets",()=>{expect(()=>historicalPolicySnapshot({...policy,sourceCostAccountId:null})).toThrow();expect(()=>historicalPolicySnapshot({...policy,sourceCostAccountId:100})).toThrow();expect(()=>assertHistoricalPolicySnapshot(null,policy)).toThrow();});
});
describe("Historical group scope",()=>{
  const input={fullGroup:true,selectedContainerIds:[2,1],requiredContainerIds:[1,2],selectedPoSupplierIds:[5],requiredSupplierIds:[5,6],readySupplierIds:[5,6]};
  it("includes a supplier with no open PO",()=>expect(selectHistoricalGroupScope(input)).toEqual([5,6]));
  it("rejects partial group and held or unreviewed suppliers",()=>{expect(()=>selectHistoricalGroupScope({...input,selectedContainerIds:[1]})).toThrow();expect(()=>selectHistoricalGroupScope({...input,readySupplierIds:[5]})).toThrow();});
  it("retains explicit partial pilot scope",()=>expect(selectHistoricalGroupScope({...input,fullGroup:false,selectedContainerIds:[1],readySupplierIds:[5]})).toEqual([5]));
});
