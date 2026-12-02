import { describe, expect, it } from "vitest";
import { compareDocument, summarizeComparison } from "../client/src/pages/factory/factoryDocumentPriceComparison";
import { defaultComparisonFilters, filterComparisonRows, rangeValue, comparisonFilterMetadata } from "../client/src/pages/factory/factoryComparisonFilters";

const rows = compareDocument([
  {articleCode:"A",name:"Winter coat",quantity:2,documentAmount:100},
  {articleCode:"B",name:"Summer shirt",quantity:4,documentAmount:100},
  {articleCode:"C",name:"Winter trousers",quantity:1,documentAmount:100},
  {articleCode:"D",name:"Missing",quantity:3,documentAmount:100},
], [
  {articleCode:"A",sellingPrice:75,categoryId:1,active:true,weightPerBaleKg:40},
  {articleCode:"B",sellingPrice:10,categoryId:2,active:false,weightPerBaleKg:20},
  {articleCode:"C",sellingPrice:100,categoryId:1,active:true,weightPerBaleKg:50},
]).rows;
const names = new Map([["1","Winter"],["2","Summer"]]);
const filters = defaultComparisonFilters;
describe("factory comparison filters",()=>{
  it("combines search, category, activity and outcome",()=>{
    const result = filterComparisonRows(rows,{...filters(),search:"winter coat",category:"1",activity:"active",outcome:"positive"},names);
    expect(result.map(r=>r.articleCode)).toEqual(["A"]);
    expect(summarizeComparison(result)).toMatchObject({complete:true,quantity:2,matchedDocument:100,currentTotal:150,difference:50});
  });
  it("distinguishes positive, negative, zero and unresolved",()=>{
    for(const [outcome,code] of [["positive","A"],["negative","B"],["zero","C"],["unresolved","D"]]) {
      expect(filterComparisonRows(rows,{...filters(),outcome}).map(r=>r.articleCode)).toEqual([code]);
    }
    expect(filterComparisonRows(rows,{...filters(),status:"Article not found"}).map(r=>r.articleCode)).toEqual(["D"]);
  });
  it("supports signed and derived inclusive ranges without treating unknown values as zero",()=>{
    expect(filterComparisonRows(rows,{...filters(),ranges:{difference:{min:"-60",max:"0"}}}).map(r=>r.articleCode)).toEqual(["B","C"]);
    expect(filterComparisonRows(rows,{...filters(),ranges:{percentDifference:{min:"50",max:"50"},totalWeight:{min:"80",max:"80"}}}).map(r=>r.articleCode)).toEqual(["A"]);
    expect(rangeValue(rows[0],"unitDifference")).toBe(25);
    expect(rangeValue(rows[3],"percentDifference")).toBeNull();
    expect(filterComparisonRows(rows,{...filters(),ranges:{quantity:{min:"5",max:"1"}}})).toEqual([]);
  });
  it("sorts without mutating source and keeps nulls last in either direction",()=>{
    expect(filterComparisonRows(rows,{...filters(),sort:"difference",descending:true}).map(r=>r.articleCode)).toEqual(["A","C","B","D"]);
    expect(filterComparisonRows(rows,{...filters(),sort:"difference"}).map(r=>r.articleCode)).toEqual(["B","C","A","D"]);
    expect(filterComparisonRows(rows,filters())).toEqual(rows);
    expect(rows.map(r=>r.articleCode)).toEqual(["A","B","C","D"]);
  });
  it("records active export filters and preserves incomplete totals",()=>{
    const f = {...filters(),category:"1",outcome:"positive",ranges:{difference:{min:"0",max:"100"}}};
    expect(comparisonFilterMetadata(f,names)).toEqual(expect.arrayContaining([{label:"Category",value:"Winter"},{label:"Gain / shortfall ($)",value:"0 to 100"}]));
    expect(summarizeComparison(filterComparisonRows(rows,{...filters(),outcome:"unresolved"}))).toMatchObject({complete:false,unmatched:1,difference:0});
    expect(summarizeComparison([]).complete).toBe(false);
  });
});
