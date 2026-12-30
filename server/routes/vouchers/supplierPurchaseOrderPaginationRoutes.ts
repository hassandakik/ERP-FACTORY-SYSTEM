import { pool } from "../../db";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "../../services/security/databaseScopeRuntimeContext";
import type { Express } from "express";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { requireAuth } from "../../auth";
import { db } from "../../db";
import {
  assertActiveCompanyAccess,
  getAccessibleCompanyIds,
  isPrivilegedRole,
  resolveAuthorizedCompanyId,
  sendCompanyAccessError,
} from "../../security/companyAccessBoundary";

import { purchaseOrders } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { parseListPagination, wantsListPagination } from "../../lib/listPagination";
import { loadSupplierPurchaseOrdersPage } from "../../services/vouchers/loadSupplierPurchaseOrdersPage";

const PAGE_SIZES = { defaultPageSize: 100, maxPageSize: 250 };

export function registerSupplierPurchaseOrderPaginationRoutes(app: Express): void {
  app.get("/api/reports/container-margins", requireAuth, async (req,res)=>{
    res.set("Cache-Control","private, no-store");
    try {
      const access=await assertActiveCompanyAccess(req);
      const ids=[...(await getAccessibleCompanyIds(access.userId))];
      if(access.activeCompanyId!==13 || !isPrivilegedRole(access.role) || ![1,7,9,12,13,17,19].every(id=>ids.includes(id))) {
        return res.status(403).json({message:"Hassan Trading and shop access required"});
      }
      const result=await runWithDatabaseScopeRuntimeContext(
        createTenantDatabaseScope(13,ids,"authorized-companies"),
        ()=>pool.query(`with legacy(num,key) as (values ('INV1',143),('INVOICE-2',153),('INV3',165),('INV-04',169),('INV#5',209),('INV#6',210),('ZAATARINV1',217),('INVJANH#2',224),('INVJNAH#444',247),('INVJNAH#555',15),('INVJNAH#666',16),('INVJNAH#667',17),('INV#777',19),('INV#8776',23),('INV#87767',24),('INV#22868',257),('INV#112344',258),('INV9986',26),('INV17137',27),('INV#77897',28),('INV8876528',29),('JNAH-268-T02',30),('JNAH-987654',31),('JNAH#32',32),('JNAH#33',33),('JNAH#34',34),('JNAH#35',35),('INV-EXTRA',269),('INV-012013',274),('INV-012014',277),('INV8876',262)),
orders as (
 select o.id,o.invoice_number,o.order_date,o.destination,coalesce(case when o.id=265 then 'INV8875527 / INV8876527 / INV8876527-MALI' end,l.num,nullif(trim(o.container_number),''),o.invoice_number) num,
 coalesce(f.valuation_date,o.order_date) sold_on,f.id fid,f.snapshot_revision,f.dispatch_id,
 coalesce(f.customer_total,gl.amount) billed,coalesce(f.goods_subtotal,o.subtotal_bales) goods
 from customer_orders o
 left join factory_dispatch_trip_financials f on f.order_id=o.id and f.company_id=12 and f.status in ('POSTED','CONSOLIDATED')
 left join legacy l on l.key=case when f.dispatch_id between 19 and 22 then 19 when f.id is not null then f.dispatch_id else o.id end and (l.key<100)=(f.id is not null)
 left join lateral (
 select sum(e.debit_amount-e.credit_amount) amount from vouchers v join voucher_entries e on e.voucher_id=v.id
 where v.company_id=12 and e.ledger_account_id=845 and not v.optional and v.deleted_at is null
 and (v.voucher_number='INV-GL-12-'||o.id or starts_with(v.voucher_number,'CHARGE-'||o.invoice_number||'-'))
 ) gl on f.id is null
 where o.company_id=12 and o.customer_id=23 and o.deleted_at is null and (f.id is not null or o.status='FINALIZED')
), lines as (
 select o.*,b.bale_id from orders o left join lateral (
 select bale_id from customer_order_bales where order_id=o.id and o.fid is null
 union all select bale_id from factory_dispatch_trip_financial_bales where financial_id=o.fid and snapshot_revision=o.snapshot_revision and company_id=12
 ) b on true
), costs as (
 select num,count(*) n,count(*) filter(where b.total_cost is null or b.total_cost<=0) missing,
 round(sum(b.total_cost),2) cost from lines l left join factory_bales b on b.id=l.bale_id and b.company_id=12 group by num
), sold as (
 select num,string_agg(distinct invoice_number,', ') invoice,max(sold_on)::date::text sold_on,string_agg(distinct destination,', ') destination,
 case when count(billed)=count(*) then sum(billed) end billed,sum(goods) goods,bool_or(id=265) split
 from orders group by num
), payments as (
 select company_id,regexp_replace(description,'^(Duties|Transport fees) for container ','') num,
 sum(total_amount) filter(where description like 'Duties%') duty,
 sum(total_amount) filter(where description like 'Transport%') transport,
 string_agg(voucher_number,', ') refs from vouchers
 where company_id in (1,7,9,17,19) and voucher_type='Payment' and not optional and deleted_at is null and description~'^(Duties|Transport fees) for container ' group by 1,2
), shop as (
 select s.num,count(distinct c.id) containers,count(o.id) receipts,
 sum(o.duties) due,sum(o.transport_fees) fare,
 sum(coalesce(p.duty,0)) filter(where o.id is not null or p.refs is not null) duty,
 sum(coalesce(p.transport,0)) filter(where o.id is not null or p.refs is not null) transport,
 string_agg(p.refs,', ') refs,
 bool_and(o.id is not null and o.duties=coalesce(p.duty,0) and o.transport_fees=coalesce(p.transport,0)) matched
 from sold s join containers c on (c.container_number=s.num or (s.split and c.container_number in ('INV8875527','INV8876527','INV8876527-MALI')))
 and c.company_id in (1,7,9,17,19) and c.supplier_id in (27,84) and c.deleted_at is null
 left join container_offloads o on o.container_id=c.id and not o.optional
 left join payments p on p.company_id=c.company_id and p.num=c.container_number
 group by s.num
), external_sale as (
 select c.container_number num,sum(cs.total_amount) revenue from containers c join container_sales cs on cs.container_id=c.id and cs.company_id=13
 join vouchers v on v.id=cs.voucher_id and v.company_id=13 and v.deleted_at is null and not v.optional
 where c.company_id=13 and c.supplier_id=82 and c.status='SOLD' and c.deleted_at is null and cs.currency='USD' group by 1
), summary as (
 select s.*,k.n,k.missing,case when k.missing=0 then cost end actual,
 case when revenue is not null and h.num is null then 0 else duty end duty,
 case when revenue is not null and h.num is null then 0 else transport end transport,
 refs,due,fare,revenue,
 (revenue is not null and h.num is null) or (matched and receipts=containers and containers=case when split then 3 else 1 end) ok
 from sold s join costs k using(num) left join shop h using(num) left join external_sale x using(num)
)
select *,case when ok then billed-goods-duty-transport end profit,
case when ok then billed-actual-duty-transport end factory,
case when ok then revenue-goods-duty-transport end resale,
case when ok then revenue-actual-duty-transport end combined
from summary order by sold_on desc,num`)
      );
      return res.json(result.rows);
    } catch {
      return res.status(500).json({message:"Container report unavailable"});
    }
  });
  app.get("/api/suppliers/:supplierId/purchase-orders", requireAuth, async (req, res) => {
    try {
      const supplierId = Number.parseInt(req.params.supplierId, 10);
      if (!Number.isInteger(supplierId)) {
        return res.status(400).json({ message: "Invalid supplier ID" });
      }
      const access = await assertActiveCompanyAccess(req);
      const companyIds =
        req.query.companyId != null
          ? [await resolveAuthorizedCompanyId(req, req.query.companyId)]
          : req.query.includeAccessibleCompanies === "1" && isPrivilegedRole(access.role)
            ? [...(await getAccessibleCompanyIds(access.userId))].sort((left, right) => left - right)
            : [access.activeCompanyId];
      if (!companyIds.length) return res.status(403).json({ message: "No accessible companies" });

      const [supplier] = await db
        .select({ id: companyScopedSuppliers.id })
        .from(companyScopedSuppliers)
        .where(
          and(
            eq(companyScopedSuppliers.id, supplierId),
            inArray(companyScopedSuppliers.companyId, companyIds),
            isNull(companyScopedSuppliers.deletedAt)
          )
        )
        .limit(1);
      if (!supplier) return res.status(404).json({ message: "Supplier not found" });

      const { page, limit, offset } = parseListPagination(req.query, PAGE_SIZES);
      const condition = and(eq(purchaseOrders.supplierId, supplierId), inArray(purchaseOrders.companyId, companyIds));
      const structured = wantsListPagination(req.query);
      const { total, totalPages, attributedRows } = await loadSupplierPurchaseOrdersPage({
        condition,
        structured,
        limit,
        offset,
        companyIds,
      });
      res.setHeader("X-Total-Count", String(total));
      res.setHeader("X-Page", String(page));
      res.setHeader("X-Page-Size", String(limit));
      res.setHeader("X-Total-Pages", String(totalPages));
      res.setHeader("Access-Control-Expose-Headers", "X-Total-Count, X-Page, X-Page-Size, X-Total-Pages");

      if (!structured) return res.json(attributedRows);
      return res.json({
        items: attributedRows,
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1 && totalPages > 0,
      });
    } catch (error: unknown) {
      return sendCompanyAccessError(res, error);
    }
  });
}
