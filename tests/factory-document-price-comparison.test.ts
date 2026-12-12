import { describe, expect, it } from "vitest";
import { compareDocument, proformaLine, numberOrNull } from "../client/src/pages/factory/document-price-comparison/factoryDocumentPriceComparison";

describe("factory document current-price comparison", () => {
  it("uses document merchandise amounts and quantity-weighted current selling prices", () => {
    const result = compareDocument([
      { articleCode:"A",name:"A",quantity:100,documentAmount:5500 },
      { articleCode:"B",name:"B",quantity:50,documentAmount:1900 },
    ], [{articleCode:"A",sellingPrice:"50"},{articleCode:"B",sellingPrice:"40"}]);
    expect(result.rows.map(r=>r.difference)).toEqual([-500,100]);
    expect(result.rows.map(r=>r.status)).toEqual(["Current below document","Current above document"]);
    expect(result).toMatchObject({complete:true,documentTotal:7400,currentTotal:7000,difference:-400,quantity:150});
  });
  it("converts kg-priced proformas to the same bale basis without substituting missing weights", () => {
    const input = {articleCode:"A",productName:"A",quantity:10,pricePerBale:"99",pricingMode:"per_kg",pricePerKg:"1.25",weightPerBaleKg:"40"};
    expect(proformaLine(input).documentAmount).toBe(500);
    expect(proformaLine({...input,weightPerBaleKg:null}).documentAmount).toBeNull();
  });
  it("does not manufacture a winning or losing result for missing, zero or ambiguous prices", () => {
    const lines = ["A","B","C","D"].map(articleCode=>({articleCode,name:articleCode,quantity:2,documentAmount:100}));
    const result = compareDocument(lines,[
      {articleCode:"A",sellingPrice:40},{articleCode:"B",sellingPrice:0},
      {articleCode:"C",sellingPrice:10},{articleCode:"c",sellingPrice:20},
    ]);
    expect(result).toMatchObject({complete:false,unmatched:3,documentTotal:400,matchedDocument:100,currentTotal:80,difference:-20});
    expect(result.rows.slice(1).map(r=>r.difference)).toEqual([null,null,null]);
  });
  it("uses exact article identity, not a similar name, and refuses invalid numbers", () => {
    expect(numberOrNull(null)).toBeNull();
    expect(numberOrNull("")).toBeNull();
    expect(numberOrNull("12kg")).toBeNull();
    expect(compareDocument([{articleCode:"A",name:"B",quantity:1,documentAmount:50}], [{articleCode:"B",sellingPrice:50}]).complete).toBe(false);
  });
  it("handles equal prices and actual invoice totals rather than rounded unit prices", () => {
    const result = compareDocument([{articleCode:"A",name:"A",quantity:3,documentAmount:130}], [{articleCode:" A ",sellingPrice:43.333333}]);
    expect(result).toMatchObject({complete:true,difference:0,currentTotal:130});
    expect(result.rows[0].status).toBe("On target");
  });
});
