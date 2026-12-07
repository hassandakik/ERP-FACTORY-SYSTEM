import { db } from "../../db";
import { and,eq } from "drizzle-orm";
import { companies,factoryDispatchTripExports } from "@shared/schema";
import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import { runWithGroupCompanyScope } from "../../helpers/runWithGroupCompanyScope";
import { loadPostedTripPoSourceTx,findTripPoExportTx } from "../factory/customer-orders/loadingDispatchPoExportData";
import { buildTripPoExport,TRIP_PO_CHARGE_KEYS,type TripPoExportChoice } from "../factory/customer-orders/loadingDispatchPoExportModel";
import { toMoney } from "../../lib/money";
import type { FactoryTripPoIdentity } from "./factoryDispatchPoImportGuard";
import type { PoImportPreviewContainer } from "./po-import-preview";
import { PropertiesPurchasingRequired } from "../../services/intercompany/propertiesPurchasingPolicy";
import { pinVerifiedFactoryImportLines, type VerifiedFactoryImportManifest } from "./verifiedFactoryImportManifest";
import { hasVerifiedFactoryImportAuthorization } from "./verifiedFactoryImportAuthorization";

/** The ordinary importer only proves that the FD strings are well formed.
 * Once enrolled, require the actual immutable Factory export, live posted
 * revision, exact articles/quantity/rates/charges and explicit Factory access.
 * This does not grant a second company's membership to the caller.
 */
export async function assertVerifiedFactoryOriginForEnrollment(input:{
  erpCompanyId:number;userId:string;username:string;identity:FactoryTripPoIdentity;
  supplier:{companyId:number;code:string};container:PoImportPreviewContainer;
  freightPaidBy:string;freightParentAccountId:number|null;
  resolvedItems:readonly {index:number;stockItemId:number}[];
}){
  const fail=()=>{throw new PropertiesPurchasingRequired("Factory receipt exception requires the original posted Factory export, exact invoice, a local ERP supplier and privileged access to both ERP and the exporting Factory.");};
  const {identity,container,supplier}=input;
  if(supplier.companyId!==input.erpCompanyId||input.freightPaidBy!=="supplier"||input.freightParentAccountId!==null||!input.userId)
    return fail();
  if (!await hasVerifiedFactoryImportAuthorization(input.userId, input.erpCompanyId, identity.factoryCompanyId)) return fail();
  const allowed=await getAccessibleCompanyIds(input.userId);
  if(!allowed.has(identity.factoryCompanyId)||!allowed.has(input.erpCompanyId)||identity.factoryCompanyId===input.erpCompanyId)return fail();
  return runWithGroupCompanyScope(identity.factoryCompanyId,allowed,()=>db.transaction(async tx=>{
    const [factory]=await tx.select({id:companies.id,type:companies.companyType,active:companies.active})
      .from(companies).where(eq(companies.id,identity.factoryCompanyId));
    if(!factory?.active||!["factory","factory_v2"].includes(factory.type))return fail();
    const scope={companyId:identity.factoryCompanyId,orderId:identity.factoryOrderId,dispatchId:identity.factoryDispatchId,userId:input.userId,username:input.username};
    const source=await loadPostedTripPoSourceTx(tx,scope);
    const prior=await findTripPoExportTx(tx,scope,source.financialId);
    if(!prior||prior.revision!==source.revision||prior.sourceFingerprint!==source.sourceFingerprint||
      prior.supplierCode!==supplier.code||prior.poNumber!==identity.poNumber||prior.containerNumber!==identity.containerNumber)return fail();
    const [exported]=await tx.select({target:factoryDispatchTripExports.targetErpCompanyId})
      .from(factoryDispatchTripExports).where(and(eq(factoryDispatchTripExports.id,prior.id),eq(factoryDispatchTripExports.companyId,identity.factoryCompanyId)));
    if(!exported||(exported.target!==null&&exported.target!==input.erpCompanyId))return fail();
    const saved=prior.preview;
    if(!Array.isArray(saved.rates)||!saved.charges||typeof saved.charges!=="object"||Array.isArray(saved.charges))return fail();
    const exact=buildTripPoExport(source,{supplierCode:prior.supplierCode,rates:saved.rates,charges:saved.charges} as TripPoExportChoice);
    if(exact.exportFingerprint!==prior.exportFingerprint||exact.rows.length!==container.items.length||
       !toMoney(exact.erpGoodsTotal).eq(toMoney(container.itemsTotal).toDecimalPlaces(2))||
       !toMoney(exact.erpChargesTotal).eq(toMoney(container.chargesTotal).toDecimalPlaces(2))||
       !toMoney(exact.erpSupplierInvoiceTotal).eq(toMoney(container.grandTotal).toDecimalPlaces(2)))return fail();
    const articles=new Map(exact.rows.map(row=>[row.Item_Barcode,row]));
    for(const line of container.items){
      const expected=articles.get(line.barcode);
      if(!expected||line.poNumber!==expected.PO_Number||line.currency?.toUpperCase()!=="USD"||
        line.quantity!==expected.Quantity||!toMoney(line.rate).eq(toMoney(expected.Rate))||
        !toMoney(line.lineTotal).toDecimalPlaces(2).eq(toMoney(expected.Rate).times(expected.Quantity)))return fail();
      articles.delete(line.barcode);
    }
    if(articles.size||TRIP_PO_CHARGE_KEYS.some(key=>!toMoney(container.charges[key]??0).toDecimalPlaces(2).eq(toMoney(exact.charges[key])))||!toMoney(container.charges.otherCharges??0).isZero())return fail();
    const lines = pinVerifiedFactoryImportLines(exact.rows.map(row => ({
      articleCode: row.Item_Barcode, quantity: row.Quantity,
      rate: toMoney(row.Rate).toFixed(2),
      lineTotal: toMoney(row.Rate).times(row.Quantity).toFixed(2),
    })), container.items, input.resolvedItems);
    if (!lines) return fail();
    const manifest: VerifiedFactoryImportManifest = {
      version: 1, lines, goodsTotal: exact.erpGoodsTotal, chargesTotal: exact.erpChargesTotal,
      invoiceTotal: exact.erpSupplierInvoiceTotal, charges: exact.charges,
    };
    return {exportId:prior.id,exportFingerprint:prior.exportFingerprint,sourceFingerprint:prior.sourceFingerprint,manifest};
  },{isolationLevel:"repeatable read",accessMode:"read only"}));
}
