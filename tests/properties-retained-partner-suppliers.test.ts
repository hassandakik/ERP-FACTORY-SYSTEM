import {describe,it,expect} from "vitest";
import {reviewRetainedPartnerSuppliers} from "../server/services/intercompany/payment-core/retainedPartnerSuppliers";
const d={sourceSupplierId:15,partnerCompanyId:10,evidence:"Reviewed separate settled supplier partner identity"};
const candidate={sourceSupplierId:15,companyId:1,active:true,deleted:false,signedBalance:"0.00",balances:[{canonical:"0.00",recomputed:"0.00",byCurrency:[]}],verifiedPartnerCompanyIds:[10],outstandingPoIds:[],mappingAction:"hold",heldReasons:["operator-hold"]};
const input={ownerCompanyId:1,fullGroup:true,decisions:[d],candidates:[candidate],companies:[{id:10,active:true,companyType:"supplier_partner",parentCompanyId:1}]};
describe("explicit retained supplier partner scope",()=>{
 it("retains only documented settled separate history, without financial posting",()=>expect(reviewRetainedPartnerSuppliers(input)).toEqual([{...d,signedBalance:"0.00",financialPostingRequired:false}]));
 it("rejects nonzero, open, unsupported, ambiguous and unauthorized exclusions",()=>{
  for(const c of [{...candidate,signedBalance:"0.01"},{...candidate,balances:[{canonical:"1.00",recomputed:"0.00",byCurrency:[]}]},{...candidate,outstandingPoIds:[9]},{...candidate,heldReasons:["operator-hold","native-currency-exposure"]},{...candidate,verifiedPartnerCompanyIds:[]},{...candidate,mappingAction:"create"}])expect(()=>reviewRetainedPartnerSuppliers({...input,candidates:[c]})).toThrow();
  expect(()=>reviewRetainedPartnerSuppliers({...input,decisions:[d,d]})).toThrow();
  expect(()=>reviewRetainedPartnerSuppliers({...input,fullGroup:false})).toThrow();
  expect(()=>reviewRetainedPartnerSuppliers({...input,companies:[{...input.companies[0],parentCompanyId:13}]})).toThrow();
 });
});
