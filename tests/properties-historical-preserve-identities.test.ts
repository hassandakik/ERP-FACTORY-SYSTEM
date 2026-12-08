import {describe,it,expect} from "vitest";
import {planHistoricalSourcePoNumbers} from "../server/services/intercompany/historicalSourcePoNumbers";
import {preserveOriginalStockIdentities,historicalStockAssignments,groupHistoricalStockConflicts} from "../server/services/intercompany/historicalOtwStockMapping";
describe("historical identity preservation",()=>{
 it("allocates source-only unique references for repeated original numbers",()=>{
   const selected=[{id:1,companyId:7,poNumber:"PO-290"},{id:2,companyId:8,poNumber:"PO-290"},{id:3,companyId:1,poNumber:"HPO-7-1"},{id:4,companyId:1,poNumber:"PO-400"}];
   const map=planHistoricalSourcePoNumbers({selected,existingProperties:[{poNumber:"PO-400"}]});
   expect([...map.values()]).toEqual(["HPO-7-1-1","HPO-8-2","HPO-7-1","HPO-1-4"]);
   expect(selected[0].poNumber).toBe("PO-290");
 });
 it("preserves original item identity and units without a cross-company merge",()=>{
   const d={stockCatalog:[{id:1,companyId:7,code:"A",name:"Bales",uom:"BL",active:true,deletedAt:null},{id:2,companyId:8,code:"A",name:"Bales",uom:"KG",active:true,deletedAt:null}],stockAliases:[],lines:[{line:{id:1,poId:10,stockItemId:1,itemName:"Old label"}},{line:{id:2,poId:20,stockItemId:2,itemName:"Bales"}}]};
   const m=preserveOriginalStockIdentities(d,[1,2],13,new Map());
   const a=[...historicalStockAssignments(d,10,7,13,m),...historicalStockAssignments(d,20,8,13,m)];
   expect(a.map(r=>r.code)).toEqual(["HST-7-1-A","HST-8-2-A"]);
   expect(a.map(r=>r.uom)).toEqual(["BL","KG"]);
   expect(a[0].originalItemName).toBe("Old label");
   expect(groupHistoricalStockConflicts(a)).toEqual([]);
   expect(()=>preserveOriginalStockIdentities({...d,stockCatalog:[...d.stockCatalog,{id:3,companyId:13,code:"HST-7-1-A",name:"Other",uom:"BL",active:true,deletedAt:null}]},[1],13,new Map())).toThrow();
 });
});
it("normalizes only new master display whitespace and retains historical line identity and unit",()=>{
  const original={id:1,companyId:7,code:"WH",name:"WH MEN\nWINTER SHIRT",uom:"KG",active:true,deletedAt:null};
  const d={stockCatalog:[original],stockAliases:[],lines:[{line:{id:1,poId:10,stockItemId:1,itemName:"WH MEN\nWINTER SHIRT"}}]};
  const mapping=preserveOriginalStockIdentities(d,[1],13,new Map());
  expect(historicalStockAssignments(d,10,7,13,mapping)[0]).toMatchObject({erpStockItemId:1,code:"HST-7-1-WH",name:"WH MEN WINTER SHIRT",uom:"KG",originalItemName:"WH MEN\nWINTER SHIRT",originalMasterName:"WH MEN\nWINTER SHIRT"});
  expect(original.name).toBe("WH MEN\nWINTER SHIRT");
});
