import type { PoolClient } from "pg";
import { BROWSER_RENT_RECEIPT_KIND } from "@shared/browserTransactionInput";
import { PHASE9_CUSTOMER_CREATE_KIND } from "../../edge/customerCreateEnvelope.mjs";
import { PHASE9_SUPPLIER_CREATE_KIND } from "../../edge/supplierEnvelope.mjs";
import { PHASE9_FACTORY_REQUEST_KIND } from "../../edge/factoryRequestEnvelope.mjs";
import { PHASE9_RECEIVING_KIND } from "../../edge/receivingEnvelope.mjs";
import { BrowserSyncRefusal, type PreparedOperation } from "./browserSyncApplyTypes";

export function browserConflictRequiresReview(kind:string):boolean {
  return [PHASE9_CUSTOMER_CREATE_KIND,PHASE9_SUPPLIER_CREATE_KIND,PHASE9_FACTORY_REQUEST_KIND,PHASE9_RECEIVING_KIND,BROWSER_RENT_RECEIPT_KIND]
    .some(value=>value===kind);
}

export async function verifyBrowserPartyCreation(client:PoolClient,event:PreparedOperation["event"],cloudRef:number,deviceId:string,outcome:string) {
  const customer=event.kind===PHASE9_CUSTOMER_CREATE_KIND;
  if(!customer&&event.kind!==PHASE9_SUPPLIER_CREATE_KIND)return;
  const p=(customer?event.payload.customer:event.payload.supplier) as Record<string,unknown>;
  const type=customer?"customer":"supplier";
  // A browser cannot merge a held create into a different party. Any mapping
  // without a prior receipt must match all the original safe input fields.
  const mapping=await client.query(
    "SELECT 1 FROM factory_edge_pc_record_map WHERE site_id=$1::uuid AND company_id=$2 AND record_type=$3 AND local_id=$4 AND cloud_id=$5 AND operation_id=$6::uuid",
    [deviceId,event.companyId,type,event.localRef,cloudRef,event.operationId]);
  if(mapping.rows.length!==1)throw new BrowserSyncRefusal("OFFLINE_BROWSER_PARTY_RECEIPT_MISMATCH",500);
  const result=customer?await client.query(
    `SELECT 1 FROM customers c JOIN ledger_accounts a ON a.id=c.ledger_account_id AND a.company_id=c.company_id
      WHERE c.id=$1 AND c.company_id=$2 AND c.deleted_at IS NULL AND c.opening_balance=0
        AND c.legal_name=$3 AND COALESCE(c.phone,'')=COALESCE($4::text,'') AND c.active=$5
        AND c.opening_balance_side=$6 AND COALESCE(c.statement_note,'')=COALESCE($7::text,'')
        AND c.payment_terms_days IS NOT DISTINCT FROM $8::int
        AND a.opening_balance=0 AND a.deleted_at IS NULL AND a.active=true
        AND a.account_type='Asset' AND a.sub_type='Accounts Receivable' AND a.code='CUST-'||c.code`,
    [cloudRef,event.companyId,p.legalName,p.phone,p.active,p.openingBalanceSide,p.statementNote,p.paymentTermsDays])
    :await client.query(
    `SELECT 1 FROM suppliers WHERE id=$1 AND company_id=$2 AND deleted_at IS NULL
       AND opening_balance=0 AND stock_group_id IS NULL AND legal_name=$3 AND COALESCE(phone,'')=COALESCE($4::text,'')
       AND active=$5 AND COALESCE(email,'')=COALESCE($6::text,'') AND COALESCE(address,'')=COALESCE($7::text,'')
       AND COALESCE(tax_id,'')=COALESCE($8::text,'') AND COALESCE(payment_terms,'')=COALESCE($9::text,'')`,
    [cloudRef,event.companyId,p.legalName,p.phone,p.active,p.email,p.address,p.taxId,p.paymentTerms]);
  if(result.rows.length!==1 || !["cloud-applied","already-present"].includes(outcome)) throw new BrowserSyncRefusal("OFFLINE_BROWSER_PARTY_RECEIPT_MISMATCH",500);
}
