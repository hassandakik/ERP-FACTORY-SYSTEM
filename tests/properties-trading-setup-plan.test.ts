import {describe,it,expect} from "vitest";
import {planDedicatedPropertiesTradingSetup} from "../server/services/intercompany/payment-core/propertiesTradingSetupPlan";
const co=(id:number,companyType:string)=>({id,name:"Company "+id,companyType,active:true,baseCurrency:"USD"});
const base={propertiesId:13,destinationIds:[1,7,8,9,19],companies:[co(13,"properties"),...([1,7,8,9,19].map(id=>co(id,"erp"))),co(10,"supplier_partner")],ledgerMasters:[],supplierMasters:[],policies:[]};
describe("dedicated Properties trading setup",()=>{
 it("provisions five distinct pairs without any opening, old account or permission change",()=>{
   const p=planDedicatedPropertiesTradingSetup(base);
   expect(p.counts).toEqual({ledgers:19,suppliers:5,relationships:5});
   expect(p.heldReasons).toEqual([]);
   expect(p.ledgers.every(l=>l.openingBalance==="0.00")).toBe(true);
   expect(new Set(p.ledgers.map(l=>l.companyId+":"+l.code)).size).toBe(19);
   expect(p.automaticRepairEnabled).toBe(false);
   expect(p.postingAuthorized).toBe(false);
 });
 it("holds existing account or supplier codes and existing policies without guessing or remapping",()=>{
   const p=planDedicatedPropertiesTradingSetup({...base,ledgerMasters:[{id:1,companyId:13,code:" purchases ",name:"Prior"}],supplierMasters:[{id:1,companyId:7,code:"old",name:"Company 13",deleted:false}],policies:[{sourceCompanyId:13,destinationCompanyId:8,relationshipType:"container_trade"}]});
   expect(p.heldReasons).toEqual(["existing-ledger-requires-explicit-review:13:PURCHASES","existing-partner-supplier-requires-review:7","existing-policy-requires-explicit-review:8"]);
 });
 it("rejects unverified or duplicate destinations",()=>{
   expect(()=>planDedicatedPropertiesTradingSetup({...base,destinationIds:[1,1]})).toThrow();
   expect(()=>planDedicatedPropertiesTradingSetup({...base,destinationIds:[10]})).toThrow();
 });
});
