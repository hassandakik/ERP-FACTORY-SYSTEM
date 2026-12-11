// @vitest-environment node
import { describe, expect, it } from "vitest";
import { assertBrowserTransactionInput } from "../../shared/browserTransactionInput";

const kind = "receiving.container-offload.v1";
const input = { containerId: 1, locationId: 2, offloadDate: "2026-12-10",
  receivingFingerprint: "a".repeat(64), duties: "8000", dutiesAccountId: 5,
  transportFees: "0", transportAccountId: null, additionalCharges: [{ description: "Other", amount: "1.25", ledgerAccountId: 5 }] };
describe("browser receiving input", () => {
  it("accepts the immutable ordinary receipt",()=>expect(()=>assertBrowserTransactionInput(kind,input,7)).not.toThrow());
  it.each([
    {...input,receivingFingerprint:"bad"}, {...input,dutiesAccountId:null},
    {...input,transportFees:"12.34"}, {...input,duties:"1.001"},
    {...input,containerId:1_000_000_001}, {...input,mode:"edit"},
    {...input,agentChargeLines:[]}, {...input,optional:true},
    {...input,additionalCharges:[{description:"",amount:"1",ledgerAccountId:5}]}
  ])("refuses unsafe receiving input %o",value=>expect(()=>assertBrowserTransactionInput(kind,value,7)).toThrow());
});
