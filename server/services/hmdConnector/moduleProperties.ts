import { HttpError } from "../../lib/httpError";
import { rentalExpectedDue } from "../rental/rentalExpectedDue";
import type { PoolClient } from "pg";
import Decimal from "decimal.js";
import type { RemainingBinding } from "hmd-system-connector/remaining";
import { digest, exact, lookup, mutation, one, propertiesAdmin, scoped } from "./moduleSupport";
import { authorizeRetailStockCountRead } from "./retailStockCountAuthorization";

const local = ` from property_contracts t join property_units u on u.id=t.unit_id and u.company_id=t.company_id and u.module=t.module
 where t.company_id=$1 and t.module='PROPERTIES' and t.status='ACTIVE' and u.active`;
type Contract = {
  id: number;
  unit_id: number;
  currency: string;
  notes: string | null;
  is_internal: boolean;
  linked_company_id: number | null;
  version: string;
  startDate: string;
  rentalAmount: string;
  billingPolicy: string;
  openingAmount: string | null;
  openingProration: string;
};
// Financial writes never cross the linked or internal contract boundary.
export async function localContract(db: PoolClient, c: number, id: number) {
  const row = await contract(db, c, id, false);
  if (row && (row.is_internal || row.linked_company_id != null)) throw Error("Unsupported rental contract");
  return row;
}
async function contract(db: PoolClient, c: number, id: number, byUnit: boolean) {
  const { rows } = await db.query<Contract>(
    `select t.id,t.unit_id,t.currency,t.notes,t.is_internal,t.linked_company_id,t.xmin::text version,
 t.start_date::text "startDate",t.rental_amount "rentalAmount",t.billing_policy "billingPolicy",t.opening_amount "openingAmount",t.opening_proration "openingProration" ` +
      local +
      (byUnit ? " and u.id=$2" : " and t.id=$2") +
      " limit 2 for update of t",
    [c, id]
  );
  const row = rows[0];
  if (rows.length > 1 || (row && row.currency !== "USD")) throw Error("Unsupported rental contract");
  return row;
}
async function unit(db: PoolClient, c: number, r: { unitId: number; asOf: string }) {
  const { unitId, asOf } = r;
  const t = await contract(db, c, unitId, true);
  const fields = { unitId, asOf, module: "properties", currency: "USD" };
  if (!t) {
    await one(db, "select id from property_units where company_id=$1 and id=$2 and active and module='PROPERTIES'", [
      c,
      unitId,
    ]);
    return scoped(c, fields);
  }
  const months =
    (Number(asOf.slice(0, 4)) - Number(t.startDate.slice(0, 4))) * 12 +
    Number(asOf.slice(5, 7)) -
    Number(t.startDate.slice(5, 7));
  if (months >= 600) throw HttpError.coded(400, "RENTAL_PERIOD_RANGE_UNSUPPORTED");
  const { rows } = await db.query<{ year: number; month: number; expectedAmount: string }>(
    `select year,month,expected_amount "expectedAmount" from property_monthly_ledger
    where company_id=$1 and contract_id=$2 and unit_id=$3 and module='PROPERTIES'
    and make_date(year,month,1) between date_trunc('month',$4::date)::date and $5::date limit 601`,
    [c, t.id, unitId, t.startDate, asOf]
  );
  if (rows.length > 600 || new Set(rows.map((row) => row.year * 100 + row.month)).size !== rows.length)
    throw HttpError.coded(409, "RENTAL_LEDGER_AMBIGUOUS");
  const expected = rentalExpectedDue(t, rows, asOf).toString();
  const totals = await one<{ posted: string; scheduled: string; valid: boolean }>(
    db,
    `
   select coalesce(sum(p.amount) filter(where p.posting_status in ('POSTED','HISTORICAL') and p.payment_date<=$4::date and l.id is not null),0) posted,
   coalesce(sum(p.amount) filter(where p.posting_status='SCHEDULED'),0) scheduled,
   coalesce(bool_and(p.currency='USD' and p.posting_status in ('POSTED','HISTORICAL','SCHEDULED') and (p.ledger_row_id is null or l.id is not null)),true) valid
   from property_payments p left join property_monthly_ledger l on l.id=p.ledger_row_id and l.company_id=p.company_id and l.module=p.module and l.contract_id=p.contract_id and l.unit_id=p.unit_id
   where p.company_id=$1 and p.contract_id=$2 and p.unit_id=$3 and p.module='PROPERTIES' and p.posting_status <> 'VOID'`,
    [c, t.id, unitId, asOf]
  );
  if (!totals.valid) throw Error("Unsupported payment history");
  return scoped(
    c,
    {
      ...fields,
      contractId: t.id,
      status: "ACTIVE",
      notes: t.notes ?? "",
      expected: exact(expected),
      postedPaid: exact(totals.posted),
      scheduled: exact(totals.scheduled),
      outstanding: new Decimal(expected).minus(totals.posted).toFixed(2),
    },
    t
  );
}
export async function payment(db: PoolClient, c: number, input: { paymentId: number }) {
  return paymentDetails(db, c, input, "local-write");
}
async function paymentDetails(
  db: PoolClient,
  c: number,
  { paymentId }: { paymentId: number },
  mode: "read" | "local-write"
) {
  const row = await one<{
    contractId: number;
    unitId: number;
    ledgerRowId: number;
    accountId: number | null;
    paymentDate: string;
    currency: string;
    amount: string;
    status: string;
    voucher: number | null;
  }>(
    db,
    `select p.contract_id "contractId",p.unit_id "unitId",p.ledger_row_id "ledgerRowId",p.cash_account_id "accountId",p.payment_date::text "paymentDate",p.currency,p.amount,p.posting_status status,p.voucher_id voucher from property_payments p
 join property_contracts t on t.id=p.contract_id and t.company_id=p.company_id and t.unit_id=p.unit_id and t.module=p.module
 join property_monthly_ledger l on l.id=p.ledger_row_id and l.contract_id=t.id and l.company_id=t.company_id and l.unit_id=t.unit_id and l.module=t.module
 left join ledger_accounts a on a.id=p.cash_account_id and a.company_id=p.company_id
 where p.company_id=$1 and p.id=$2
 and (a.id is not null or (p.cash_account_id is null and p.posting_status='HISTORICAL' and p.voucher_id is null))
  and p.posting_status in ('POSTED','SCHEDULED','HISTORICAL') and p.module='PROPERTIES' and p.currency='USD' and t.currency='USD' and ($3::boolean or (t.is_internal is not true and t.linked_company_id is null)) and (p.voucher_id is null or exists(select from vouchers v where v.id=p.voucher_id and v.company_id=p.company_id and v.deleted_at is null))`,
    [c, paymentId, mode === "read"]
  );
  const { voucher, accountId, ...fields } = row;
  return scoped(c, {
    ...fields,
    paymentId,
    module: "properties",
    amount: exact(row.amount),
    ...(accountId === null ? {} : { accountId }),
    ...(voucher === null ? {} : { voucherId: voucher }),
  });
}
const note = mutation("rental_note", propertiesAdmin, async (db, c, r: { contractId: number; notes: string }) => {
  // As in the ERP contract-note handler, only the selected company's notes column changes.
  const t = await contract(db, c, r.contractId, false);
  if (!t || (t.notes ?? "") === r.notes) return null;
  const revision = digest([c, t]);
  const ledger = async () =>
    digest(
      await one(
        db,
        `select (select md5(string_agg(id::text||':'||xmin::text,',' order by id)) from property_monthly_ledger where company_id=$1 and contract_id=$2 and module='PROPERTIES') ledger,(select md5(string_agg(id::text||':'||xmin::text,',' order by id)) from property_payments where company_id=$1 and contract_id=$2 and module='PROPERTIES') payments`,
        [c, t.id]
      )
    );
  const ledgerDigest = await ledger();
  return {
    table: "property_contracts",
    effect: {
      companyId: c,
      revision,
      sourceKey: "rental-note:" + c + ":" + t.id + ":" + revision,
      contractId: t.id,
      notes: r.notes,
      module: "properties",
      ledgerDigest,
    },
    async save() {
      await one(
        db,
        "update property_contracts set notes=$3 where company_id=$1 and id=$2 and module='PROPERTIES' returning id",
        [c, t.id, r.notes]
      );
      if ((await contract(db, c, t.id, false))?.notes !== r.notes || (await ledger()) !== ledgerDigest)
        throw Error("Rental state changed");
      return t.id;
    },
  };
});
export const propertyModules: RemainingBinding<unknown>[] = [
  lookup("rental_unit", propertiesAdmin, unit),
  lookup("rental_payment", propertiesAdmin, (db, c, input: { paymentId: number }) =>
    paymentDetails(db, c, input, "read")
  ),
  note,
  {
    key: "retail_item",
    reviewId: "retail-item-v1",
    authorize(ctx, actor, c, r) {
      return authorizeRetailStockCountRead(ctx, actor, c, (r as { locationId: number }).locationId);
    },
    async read(ctx, _actor, c, r) {
      const { variantId, locationId } = r as { variantId: number; locationId: number };
      const row = await one<{
        sku: string;
        productId: number;
        active: boolean;
        availableQuantity: string;
        unitPrice: string;
      }>(
        ctx as PoolClient,
        `select v.sku,v.product_id "productId",v.active and p.active active,i.quantity "availableQuantity",v.selling_price "unitPrice" from retail_product_variants v join retail_products p on p.company_id=v.company_id and p.id=v.product_id join retail_variant_inventory i on i.variant_id=v.id and i.company_id=v.company_id join companies co on co.id=v.company_id and co.base_currency='USD' where v.company_id=$1 and v.id=$2 and i.location_id=$3`,
        [c, variantId, locationId]
      );
      return scoped(c, {
        ...row,
        variantId,
        locationId,
        currency: "USD",
        unitPrice: exact(row.unitPrice),
        availableQuantity: exact(row.availableQuantity, 3),
      });
    },
  },
];
