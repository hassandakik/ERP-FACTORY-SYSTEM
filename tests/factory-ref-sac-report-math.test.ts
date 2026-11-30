import { describe, expect, it } from "vitest";
import { assertRefSacWeightConservation, classifyRefSacSaleEvidence, describeCurrentRefSacValuation, summarizeRefSacSales, summarizeRefSacStock, type RefSacStockMeasure, type RefSacSaleEvidence, type RefSacSaleRow } from "../shared/factoryRefSacReportMath";

const stock: RefSacStockMeasure = {
  masterCount:1,openMasterCount:1,originalKg:"100.000",remainingKg:"10.000",
  availableCount:2,availableKg:"50.000",soldCount:1,soldKg:"40.000",
  voidedCount:1,physicalKg:"60.000",availableSellingUsd:"190.00",nonUsdAvailableCount:0,
};
const evidence: RefSacSaleEvidence = {
  saleId:1,saleNumber:"FPOS-1",date:"2026-11-28",locationName:"A",customerName:"C",
  paymentType:"CREDIT",status:"COMPLETED",sackCount:2,kg:"50.000",refSacRevenueUsd:"190.00",
  wholeSaleUsd:"300.00",wholeLineTotalUsd:"300.00",daybookUsd:"300.00",
  voucherRevenueUsd:"300.00",receiptNumber:"FPOS-RCPT-1",lineMatches:true,stockMatches:true,
  customerBalancesMatch:true,daybookCount:1,voucherCount:1,voucherBalanced:true,receiptCurrency:"USD",saleCurrency:"USD",
};

describe("Independent REF SAC reporting and valuation",()=>{
  it("counts the original master once, excludes sold/voided sacks, and sums physical kg exactly",()=>{
    expect(summarizeRefSacStock([stock,stock],true)).toMatchObject({
      masterCount:2,originalKg:"200.000",remainingKg:"20.000",availableKg:"100.000",soldKg:"80.000",
      physicalKg:"120.000",availableSellingUsd:"380.00",
    });
    expect(summarizeRefSacStock([stock],false).availableSellingUsd).toBeNull();
    expect(()=>assertRefSacWeightConservation({...stock,physicalKg:"100.000"})).toThrow(/reconcile/);
  });
  it("adds only available known selling value in selling mode and no fabricated cost",()=>{
    expect(describeCurrentRefSacValuation(stock,"cost")).toMatchObject({includedSellingUsd:"0.00",availableSellingUsd:"190.00"});
    expect(describeCurrentRefSacValuation(stock,"selling")).toMatchObject({includedSellingUsd:"190.00",physicalKg:"60.000"});
    expect(describeCurrentRefSacValuation(summarizeRefSacStock([],true),"selling")).toBeNull();
  });
  it("keeps whole mixed-sale voucher evidence separate from REF SAC revenue and excludes reversed sales",()=>{
    const matched:RefSacSaleRow={...evidence,reconciliation:"matched"};
    const reversed:RefSacSaleRow={...matched,saleId:2,status:"VOIDED",reconciliation:"reversed",refSacRevenueUsd:"50.25",kg:"10.125",sackCount:1};
    expect(summarizeRefSacSales([matched,reversed],true)).toEqual({completedCount:2,completedKg:"50.000",completedRevenueUsd:"190.00",reversedCount:1,reversedKg:"10.125",reversedRevenueUsd:"50.25",reviewSaleCount:0});
    expect(summarizeRefSacSales([matched],false).completedRevenueUsd).toBeNull();
  });
  it("flags missing/duplicate or wrong daybook, ledger, customer and stock evidence",()=>{
    expect(classifyRefSacSaleEvidence(evidence)).toBe("matched");
    for(const change of [{stockMatches:false},{lineMatches:false},{customerBalancesMatch:false},{daybookCount:2},{daybookUsd:"299.99"},{voucherCount:0},{voucherBalanced:false},{voucherRevenueUsd:"190.00"},{saleCurrency:"EUR"}]){
      expect(classifyRefSacSaleEvidence({...evidence,...change})).toBe("review");
    }
    const reversed={...evidence,status:"VOIDED",daybookCount:0,voucherCount:0};
    expect(classifyRefSacSaleEvidence(reversed)).toBe("reversed");
    expect(classifyRefSacSaleEvidence({...reversed,voucherCount:1})).toBe("review");
  });
  it("supports zero-price sale without a receipt and preserves exact large decimals",()=>{
    expect(classifyRefSacSaleEvidence({...evidence,wholeSaleUsd:"0.00",wholeLineTotalUsd:"0.00",daybookUsd:"0.00",voucherCount:0})).toBe("matched");
    expect(summarizeRefSacStock([{...stock,availableSellingUsd:"999999999999999999.99"},{...stock,availableSellingUsd:"0.01"}],true).availableSellingUsd).toBe("1000000000000000000.00");
  });
});
