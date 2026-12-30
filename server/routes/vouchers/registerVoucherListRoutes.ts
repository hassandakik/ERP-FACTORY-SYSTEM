import { pool } from "../../db";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "../../services/security/databaseScopeRuntimeContext";
import { linkLedgerContainers } from "../../services/vouchers/linkLedgerContainers";
import { attributeLedgerDestinations } from "./attributeLedgerDestinations";
// Extracted from ./voucherQueryRoutes.ts
import { visibleVoucherChargeSql } from "../../services/intercompany/retiredLocalChargeDaybook";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { searchAny } from "@shared/searchNormalization";
import type { Express } from "express";
import { logger } from "../../lib/logger";
import { db } from "../../db";
import { storage } from "../../storage";
import { requireAuth, requireNonPOS } from "../../auth";
import { vouchers } from "@shared/schema";
import { eq, and, sql, isNull } from "drizzle-orm";
import { buildVoucherPage, filterAndSortVouchers, parseVoucherListQuery } from "./voucherListPaging";
import { buildUnifiedSupplierLedger } from "../../services/vouchers/unifiedSupplierLedger";
import {
  assertActiveCompanyAccess,
  getAccessibleCompanyIds,
  isPrivilegedRole,
  resolveAuthorizedCompanyId,
  sendCompanyAccessError,
} from "../../security/companyAccessBoundary";
import { withStockTransferNarrations } from "../../services/inventory/stockTransferNarration";
import { withPosZmwNativeTotals } from "../../services/pos/posVoucherNativeTotals";
import { withPosVoucherShiftUserIds } from "../../services/pos/posVoucherShiftOwnership";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { scopePosDaybookVouchers } from "../../services/pos/posDaybookTransferAccess";
import { withPropertiesRentalTenantNames } from "../../services/rental/rentalVoucherTenantRead";
import { keepRoutineVoucher } from "../../services/accounting/operationalCorrectionVisibility";
import {
  isInternalFactoryAdvanceReconciliation,
  isInternalHistoricalSupplierCatchup,
} from "../../services/accounting/internalHistoricalSupplierRoutineVisibility";

export function registerVoucherListRoutes(app: Express) {
  app.get("/api/vouchers", requireAuth, async (req, res) => {
    try {
      const access = await assertActiveCompanyAccess(req);
      const parsedListQuery = parseVoucherListQuery(req.query as Record<string, unknown>);
      if (!parsedListQuery.ok) return res.status(400).json({ message: parsedListQuery.message });
      const listQuery = parsedListQuery.query;
      const { startDate, endDate } = listQuery;

      // Always use the current company role; the session flag may be stale.
      const liveContext = await getActiveCompanyPermissionContext(req);
      const isPOS = hasRolePermission(liveContext.role, "pos.terminal");

      let vouchers;
      if (startDate && endDate) {
        vouchers = await storage.getVouchersByDateRange(access.activeCompanyId, startDate as string, endDate as string);
      } else {
        // No date range supplied — default to the last 90 days so we never do
        // a full-table scan. The UI already shows this window by default.
        // getVouchersByDateRange hits the vouchers_company_date_idx index.
        const end = new Date();
        const start = new Date();
        start.setDate(start.getDate() - 90);
        const fmt = (d: Date) => d.toISOString().slice(0, 10);
        vouchers = await storage.getVouchersByDateRange(access.activeCompanyId, fmt(start), fmt(end));
      }

      vouchers = (await withStockTransferNarrations(access.activeCompanyId, vouchers)).filter(
        (voucher) =>
          keepRoutineVoucher(voucher, req.session.currentRole) &&
          !isInternalHistoricalSupplierCatchup({
            companyId: access.activeCompanyId,
            voucherNumber: voucher.voucherNumber,
            description: voucher.description,
            createdAt: voucher.createdAt,
          }) &&
          // Internal, already-posted historical GL backfills are not routine
          // operator journals. Keep all official accounting and audit effects.
          !isInternalFactoryAdvanceReconciliation({
            companyId: access.activeCompanyId,
            id: voucher.id,
            voucherNumber: voucher.voucherNumber,
            voucherDate: voucher.voucherDate,
            description: voucher.description,
          })
      );

      // Preserve historical GL descriptions; enrich only the read model.
      vouchers = await withPropertiesRentalTenantNames(access.activeCompanyId, vouchers);

      // The source and destination stock legs, not a voucher header, decide
      // whether an assigned cashier can see each transfer. Zero all POS
      // transfer amounts; a transfer is movement, not cashier revenue.
      const sanitizedVouchers = isPOS ? await scopePosDaybookVouchers(vouchers, liveContext) : vouchers;

      const ownedVouchers = isPOS
        ? await withPosVoucherShiftUserIds(sanitizedVouchers, access.activeCompanyId)
        : sanitizedVouchers;
      const filteredVouchers = await withPosZmwNativeTotals(filterAndSortVouchers(ownedVouchers, listQuery));
      res.setHeader("Cache-Control", "private, max-age=30, stale-while-revalidate=30");
      if (!listQuery.paginated) return res.json(filteredVouchers);
      return res.json(buildVoucherPage(filteredVouchers, listQuery.page, listQuery.pageSize));
    } catch (error: unknown) {
      return sendCompanyAccessError(res, error);
    }
  });

  // Get unified ledger for a supplier across explicitly accessible companies
  console.info("Container profitability registered on supplier ledger");
  app.get("/api/suppliers/:supplierId/unified-ledger", requireAuth, async (req, res) => {
    try {
      const access = await assertActiveCompanyAccess(req);
      const supplierId = parseInt(req.params.supplierId);

      if (isNaN(supplierId)) {
        return res.status(400).json({ message: "Invalid supplier ID" });
      }

      const { companyId, startDate, endDate } = req.query;
      const accessibleCompanyIds = isPrivilegedRole(access.role)
        ? [...(await getAccessibleCompanyIds(access.userId))].sort((left, right) => left - right)
        : [access.activeCompanyId];
      const companyIds = companyId ? [await resolveAuthorizedCompanyId(req, companyId)] : accessibleCompanyIds;

      if (req.query.report === "container-margins") {
        res.set("Cache-Control","private, no-store");
        if (supplierId!==82 || access.activeCompanyId!==13 || !isPrivilegedRole(access.role) ||
            ![1,7,9,12,13,17,19].every(id=>accessibleCompanyIds.includes(id))) {
          return res.status(403).json({message:"Hassan Trading and shop access required"});
        }
      const result=await runWithDatabaseScopeRuntimeContext(
        createTenantDatabaseScope(13,accessibleCompanyIds,"authorized-companies"),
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
        return res.json({report:"container-margins",rows:result.rows});
      }

      // Wave 14: one supplier rule (the posting company) — the engine's lines
      // and period opening per company, never the global parent setting.
      const isoDay = (value: unknown) =>
        typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
      const result = await buildUnifiedSupplierLedger({
        supplierId,
        companyIds,
        startDate: isoDay(startDate),
        endDate: isoDay(endDate),
      });

      await linkLedgerContainers(result, companyIds);

      await attributeLedgerDestinations(result, supplierId, companyIds, accessibleCompanyIds, access.activeCompanyId);

      res.json(result); // Already in chronological order
    } catch (error: unknown) {
      return sendCompanyAccessError(res, error);
    }
  });

  app.get("/api/vouchers/optional", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const access = await assertActiveCompanyAccess(req);
      const companyId = access.activeCompanyId;

      const { type, locationId, startDate, endDate, search } = req.query;

      const conditions = [eq(vouchers.companyId, companyId), eq(vouchers.optional, true), isNull(vouchers.deletedAt)];
      conditions.push(sql.raw(visibleVoucherChargeSql));

      if (type) {
        conditions.push(eq(vouchers.voucherType, type as string));
      }
      if (locationId) {
        conditions.push(eq(vouchers.locationId, parseInt(locationId as string)));
      }
      if (startDate) {
        conditions.push(sql`${vouchers.voucherDate} >= ${startDate as string}`);
      }
      if (endDate) {
        conditions.push(sql`${vouchers.voucherDate} <= ${endDate as string}`);
      }

      const results = await db
        .select()
        .from(vouchers)
        .where(and(...conditions))
        .orderBy(sql`${vouchers.voucherDate} DESC`);

      let filtered = results;
      if (search) {
        filtered = filtered.filter((r) => searchAny(search, r.voucherNumber, r.description, r.locationName));
      }

      res.json(filtered);
    } catch (error: unknown) {
      logger.error("Optional vouchers error:", { error });
      return sendCompanyAccessError(res, error);
    }
  });
}
