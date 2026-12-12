import { describe, expect, it } from "vitest";
import { groupHistoricalStockConflicts, type HistoricalStockAssignment } from "../server/services/intercompany/payment-core/historicalOtwStockMapping";
const row=(id:number,company:number,code="A",name="Bales",uom="BL",target:number|null=null):HistoricalStockAssignment=>({
  originalPoLineId:id,erpStockItemId:id,erpCompanyId:company,originalItemName:"Original description",historicalNameDiffers:true,
  propertiesStockItemId:target,code,name,uom,aliases:[],group:null
});
describe("group article identity",()=>{
  it("allows only identical code/name/UOM across different original companies",()=>{
    expect(groupHistoricalStockConflicts([row(1,10),row(2,20," a "," BALES ","bl")])).toEqual([]);
    expect(groupHistoricalStockConflicts([row(1,10),row(2,10)])).toEqual([1,2]);
  });
  it("holds conflicting codes, units, names and ambiguous aliases",()=>{
    expect(groupHistoricalStockConflicts([row(1,10),row(2,20,"A","Other")])).toEqual([1,2]);
    expect(groupHistoricalStockConflicts([row(1,10),row(2,20,"A","Bales","KG")])).toEqual([1,2]);
    expect(groupHistoricalStockConflicts([row(1,10),row(2,20,"B","Bales")])).toEqual([1,2]);
    expect(groupHistoricalStockConflicts([row(1,10,"A","Bales","BL",5),row(2,20,"B","Other","BL",5)])).toEqual([1,2]);
  });
});
