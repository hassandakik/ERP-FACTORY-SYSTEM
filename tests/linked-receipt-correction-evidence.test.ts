import { describe, expect, it } from "vitest";
import { linkedReceiptStockEvidence } from "../server/services/intercompany/linkedReceiptStockEvidence";
import { verifyLinkedReceiptCorrectionStock } from "../server/services/intercompany/verifyLinkedReceiptCorrectionStock";

const before = {quantity:"3.000", totalValue:"60.00", costMemory:"20.0000000"};
const after = {quantity:"5.000", totalValue:"102.00", costMemory:"20.4000000"};
const sample = linkedReceiptStockEvidence({
  companyId:2, receiptId:11, locationId:8, stockItemId:4, movementId:23,
  receivedQuantity:"2.000",receivedValue:"42.00",image:{existedBefore:true,before,after},
});
const fixture = {
  companyId:2, receiptId:11, locationId:8, tradeId:6, postingDate:"2026-12-09",
  evidenceVersion:"linked-receipt-stock-v1", evidence:[sample] as unknown,
  rows:[{stockItemId:4, receiptMovementId:23, latestMovementId:23,
    current:after, quantity:"2.000", value:"42.00", downstream:false,
    canonical:{id:23,companyId:2,locationId:8,stockItemId:4,sourceId:"6",kind:"receipt",
      sourceType:"intercompany-destination-receipt", postingDate:"2026-12-09",quantity:"2.000",value:"42.00"}}],
};

describe("proof required to correct linked offload stock",()=>{
  it("returns the verified original image, including the location’s exact previous cost memory",()=>{
    expect(verifyLinkedReceiptCorrectionStock(fixture)).toEqual([{stockItemId:4,movementId:23,quantity:"2.000",value:"42.00",before,after,existedBefore:true}]);
  });
  it("fails closed for legacy or settlement receipts without complete supported evidence",()=>{
    for(const evidenceVersion of [null,"linked-receipt-stock-v2"]){
      expect(()=>verifyLinkedReceiptCorrectionStock({...fixture,evidenceVersion})).toThrow(/stock evidence/);
    }
    expect(()=>verifyLinkedReceiptCorrectionStock({...fixture,evidence:[]})).toThrow();
  });
  it("rejects validly shaped but edited images, a later movement and downstream use",()=>{
    expect(()=>verifyLinkedReceiptCorrectionStock({...fixture,evidence:[{...sample,before:{...before,costMemory:"1.0000000"}}]})).toThrow();
    for(const update of [{latestMovementId:24},{downstream:true},{current:{...after,costMemory:"20.4000001"}}]){
      expect(()=>verifyLinkedReceiptCorrectionStock({...fixture,rows:[{...fixture.rows[0],...update}]})).toThrow();
    }
  });
  it("rejects canonical cross-company, wrong trade, wrong date and one-cent mismatches",()=>{
    for(const update of [{companyId:3},{sourceId:"99"},{postingDate:"2026-12-08"},{value:"41.99"}]){
      expect(()=>verifyLinkedReceiptCorrectionStock({...fixture,rows:[{...fixture.rows[0],canonical:{...fixture.rows[0].canonical,...update}}]})).toThrow();
    }
  });
  it("does not accept duplicate, extra, or omitted receipt evidence",()=>{
    for(const evidence of [[],[sample,sample],[{...sample,stockItemId:88}]]){
      expect(()=>verifyLinkedReceiptCorrectionStock({...fixture,evidence})).toThrow();
    }
  });
});
