import type { PoolClient } from "pg";
import { SecurityFault } from "hmd-system-connector/security";
import { connectorTransaction } from "./connectorTransaction";
import { erpRows, type QueryInput, type PageRows } from "./isolatedErpQueries";

// Every statement has fixed identifiers, an explicit company predicate and stable ordering.
// No field, table, predicate or fragment is derived from a request.
const header =
  "select id,voucher_number as number,voucher_type as type,voucher_date::text as date,currency,total_amount::text as total from vouchers where company_id=$1 and not optional and deleted_at is null";
const propertyPayments = `from property_payments p
join property_units u on u.company_id=p.company_id and u.id=p.unit_id and u.module=p.module
join property_contracts t on t.company_id=p.company_id and t.id=p.contract_id and t.unit_id=p.unit_id and t.module=p.module
where p.company_id=$1 and p.posting_status='POSTED' and (p.voucher_id is null or exists
(select 1 from vouchers v where v.company_id=p.company_id and v.id=p.voucher_id and v.deleted_at is null and not v.optional))`;
const units =
  "select id,unit_number as number,unit_type as type,location_group as location from property_units where company_id=$1 and active";
const payments =
  "select p.id,p.payment_date::text as date,p.amount::text,p.currency " + propertyPayments + " and p.unit_id=$4";
const queries = new Map<string, string>([
  ["voucher", header + " and source_module='FACTORY' and id=$4"],
  ["daybook", header + " and source_module='FACTORY' and voucher_date=$4::date"],
  ["sales", header + " and source_module='ERP' and voucher_type='Sales' and voucher_date=$4::date"],
  [
    "financial",
    `select min(id) id,voucher_type as type,currency,sum(total_amount)::text total,count(*)::text as count
 from vouchers where company_id=$1 and deleted_at is null and not optional and source_module='ERP' and voucher_date=$4::date group by voucher_type,currency`,
  ],
  ["erp_units", units + " and module='ERP'"],
  ["factory_units", units + " and module='FACTORY'"],
  ["erp_payments", payments + " and p.module='ERP'"],
  ["factory_payments", payments + " and p.module='FACTORY'"],
  [
    "property",
    `select min(p.id) id,p.payment_date::text as date,p.currency,sum(p.amount)::text amount,count(*)::text as count ${propertyPayments}
 and p.module='PROPERTIES' group by p.payment_date,p.currency`,
  ],
  [
    "raw",
    "select id,received_kg::text received,used_kg::text used from factory_raw_stock where company_id=$1 and deleted_at is null",
  ],
  [
    "invoice",
    "select id,invoice_number as number,order_date::text as date,status from customer_orders where company_id=$1 and deleted_at is null and invoice_number is not null and id=$4",
  ],
  [
    "production",
    "select id,article_code as code,weight_kg::text weight from factory_bales where company_id=$1 and deleted_at is null and finalized_at is not null",
  ],
  [
    "mix",
    "select id,batch_code as code,status,total_weight_kg::text weight from factory_mix_batches where company_id=$1 and deleted_at is null",
  ],
  [
    "containers",
    "select id,container_number as number,status from factory_containers where company_id=$1 and deleted_at is null",
  ],
  [
    "loads",
    `select d.id,d.status from factory_loading_dispatches d join customer_orders o on o.id=d.order_id and o.company_id=d.company_id
 where d.company_id=$1 and o.deleted_at is null and d.order_id=$4`,
  ],
  [
    "scans",
    `select s.id,s.bale_reference as reference,s.weight_kg::text as weight from factory_loading_dispatch_scans s
 join factory_loading_dispatches d on d.id=s.dispatch_id and d.company_id=s.company_id and d.order_id=s.order_id
 join customer_orders o on o.id=s.order_id and o.company_id=s.company_id
 join factory_bales b on b.id=s.bale_id and b.company_id=s.company_id
 where s.company_id=$1 and o.deleted_at is null and b.deleted_at is null and s.removed_at is null and d.id=$4`,
  ],
  [
    "workers",
    "select id,coalesce(employee_code,'') code,full_name as name from factory_workers where company_id=$1 and active",
  ],
  [
    "payroll",
    `select p.id,p.period_start::text as "start",p.period_end::text as "end",p.status from factory_payrolls p
 join factory_workers w on w.company_id=p.company_id and w.id=p.worker_id where p.company_id=$1`,
  ],
  ["payruns", "select id,date,status from erp_payroll_runs where company_id=$1"],
  ["products", "select id,code,name from retail_products where company_id=$1 and active"],
]);

export async function businessRows(
  client: PoolClient,
  key: string,
  companyId: number,
  input: QueryInput,
  parent: string | null
): PageRows {
  if (key === "business_accounts") return erpRows(connectorTransaction(client), "accounts", companyId, input);
  const query = queries.get(key.slice("business_".length));
  if (!query || !key.startsWith("business_")) throw new SecurityFault("access_denied");
  const params: (number | string)[] = [companyId, input.limit + 1, input.offset];
  if (parent) {
    const value = (input.filters as Record<string, number | string>)[parent];
    if (value === undefined) throw new SecurityFault("invalid_request");
    params.push(value);
  }
  const { rows } = await client.query<Awaited<PageRows>[number]>(query + " order by 1 limit $2 offset $3", params);
  return rows;
}
