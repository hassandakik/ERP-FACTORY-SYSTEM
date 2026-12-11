import {describe,it,expect} from "vitest";
import {planLinkedContainerSale,type LinkedContainerSaleFacts} from "../server/services/intercompany/planLinkedContainerSale";
const facts:LinkedContainerSaleFacts={tradeId:213,receiptId:1,companyId:1,destinationCompanyId:1,expectedTradeVersion:1,currentTradeVersion:1,activeReceipt:true,alreadySold:false,periodOpen:true,verifiedReceiptAndStock:true,basis:"historical-periodic",landedCost:"60920.86",localChargeTotal:"20000.00",commission:"1000.00",customerLedgerId:11,salesAccountId:12,commissionAccountId:13,inventoryAccountId:14,cogsAccountId:15,items:[{stockItemId:101,movementId:201,quantity:"647.000",value:"80920.86"}]};
describe("Linked whole-container sale",()=>{
 it("includes local landed charges once and keeps periodic purchase expense intact",()=>{
   const p=planLinkedContainerSale(facts);
   expect(p.containerCost).toBe("80920.86");expect(p.totalAmount).toBe("81920.86");expect(p.cogs).toEqual([]);
   expect(p.sales).toEqual([{ledgerAccountId:11,debit:"81920.86",credit:"0.00"},{ledgerAccountId:12,debit:"0.00",credit:"80920.86"},{ledgerAccountId:13,debit:"0.00",credit:"1000.00"}]);expect(p.postingAuthorized).toBe(false);
 });
 it("posts exact cost only for a GIT/inventory basis",()=>expect(planLinkedContainerSale({...facts,basis:"git"}).cogs).toEqual([{ledgerAccountId:15,debit:"80920.86",credit:"0.00"},{ledgerAccountId:14,debit:"0.00",credit:"80920.86"}]));
 it("does not allow a source-company, stale, sold, unverified, unreceived or closed-period sale",()=>{
   for(const change of [{companyId:13},{currentTradeVersion:2},{alreadySold:true},{activeReceipt:false},{periodOpen:false},{verifiedReceiptAndStock:false}])expect(()=>planLinkedContainerSale({...facts,...change})).toThrow();
 });
 it("rejects inconsistent stock cost, duplicate stock, invalid accounts and negative amounts",()=>{
   for(const change of [{items:[{...facts.items[0],value:"60920.86"}]},{items:[facts.items[0],facts.items[0]]},{commissionAccountId:12},{commission:"-0.01"}])expect(()=>planLinkedContainerSale({...facts,...change})).toThrow();
 });
});
