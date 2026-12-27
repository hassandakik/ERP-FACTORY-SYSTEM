// Extracted from ./loadingDispatchCombinedInvoiceService.ts
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../../db";

import { arr, numberId, raise, type CombinedInvoiceScope } from "./loadCombinedInvoicePlanTx";

// prettier-ignore
export async function invoiceNumberTx(tx:DbTransaction,companyId:number):Promise<string>{
  await tx.execute(sql`
    INSERT INTO customer_invoice_sequences(company_id,next_number)
    VALUES (${companyId},1) ON CONFLICT(company_id) DO NOTHING
  `);
  const [seq]=await arr(tx,sql`
    SELECT next_number AS "nextNumber"
     FROM customer_invoice_sequences WHERE company_id=${companyId} FOR UPDATE
  `);
  const n=numberId(seq?.nextNumber);
  const updated=await arr(tx,sql`
    UPDATE customer_invoice_sequences SET next_number=${n+1}
     WHERE company_id=${companyId} AND next_number=${n} RETURNING id
  `);
  if(updated.length!==1)raise("COMBINED_INVOICE_SEQUENCE_CHANGED","Invoice number sequence was modified concurrently");
  return "INV-"+String(n).padStart(6,"0");
}
// prettier-ignore
export async function writeFinanceEventTx(tx:DbTransaction,s:CombinedInvoiceScope,type:string,details:Record<string,unknown>){
  await tx.execute(sql`
    INSERT INTO factory_dispatch_financial_events
      (company_id,order_id,dispatch_id,financial_id,event_type,details,reason,actor_user_id,actor_username)
    VALUES (${s.companyId},${s.orderId},NULL,NULL,${type},
      ${JSON.stringify(details)}::jsonb,${s.reason},${s.userId},${s.username})
  `);
}
// prettier-ignore
export interface CombinedInvoiceFinalResult {
  invoiceNumber:string;invoiceTotal:string;orderId:number;goodsSubtotal:string;
  voucherIds:number[];includedPostingIds:string[];tripCount:number;replayed:boolean;
  canonicalDocumentFrozen?:boolean;
}
