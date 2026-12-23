import Decimal from "decimal.js";
import type { FactoryBinding } from "hmd-system-connector/factory";
import type { PoolClient } from "pg";
import { customerProformas, customerProformaLines, insertCustomerProformaSchema } from "@shared/schema";
import { syncProformaReservations } from "../../routes/factory/stock-allocation-v2/_stockReservationHelper";
import { normalizeProformaDestination } from "../../routes/factory/customer-proformas/destination";
import {
  loadCombinedInvoicePlanTx,
  finalizeCombinedInvoiceTx,
} from "../../routes/factory/customer-orders/loading-dispatch-combined-invoice/loadingDispatchCombinedInvoiceService";
import { connectorTransaction } from "./connectorTransaction";
import { digest, exact, lookup, mutation, factoryAdmin, one, scoped } from "./moduleSupport";
import { openPeriodRevision } from "./accountingMutationSupport";
import { companyBusinessDate } from "../accounting/companyBusinessDate";

async function proforma(db: PoolClient, c: number, { proformaId }: { proformaId: number }) {
  const row = await one<{ name: string; customerId: number; destination: string; active: boolean }>(
    db,
    `select p.name,p.customer_id "customerId",coalesce(p.destination,'') destination,p.is_active active from customer_proformas p join customers u on u.company_id=p.company_id and u.id=p.customer_id where p.company_id=$1 and p.id=$2 and p.deleted_at is null and u.deleted_at is null`,
    [c, proformaId]
  );
  const lines = (
    await db.query(
      `select l.article_code "articleCode",l.quantity::float8 quantity,l.price_per_bale "pricePerBale",l.pricing_mode "pricingMode",coalesce(l.price_per_kg,0) "pricePerKg" from customer_proforma_lines l join customer_proformas p on p.id=l.proforma_id where p.company_id=$1 and p.id=$2 and p.deleted_at is null order by l.id limit 101`,
      [c, proformaId]
    )
  ).rows;
  return scoped(c, { ...row, proformaId, lines });
}
type New = {
  customerId: number;
  name: string;
  destination: string;
  clientReference: string;
  lines: { articleCode: string; quantity: number; pricePerBale: string }[];
};
const create = mutation("proforma_create", factoryAdmin, async (db, c, r: New) => {
  const tx = connectorTransaction(db);
  const destination = normalizeProformaDestination(r.destination);
  if (!destination || destination !== r.destination) return null;
  const customer = await one(
    db,
    "select u.id,u.code from customers u join companies co on co.id=u.company_id and co.base_currency='USD' where u.company_id=$1 and u.id=$2 and u.active and u.deleted_at is null for update of u",
    [c, r.customerId]
  );
  if (
    (
      await db.query(
        "select 1 from customer_proformas where company_id=$1 and customer_id=$2 and lower(trim(name))=lower($3)",
        [c, r.customerId, r.name]
      )
    ).rowCount
  )
    return null;
  const products: (New["lines"][number] & { productName: string; productionPricePerBale: string })[] = [];
  for (const l of r.lines) {
    const row = await one<{ name: string; production_price: string }>(
      db,
      "select id,name,coalesce(production_price,0) production_price from factory_bale_products where company_id=$1 and article_code=$2 and active and deleted_at is null for share",
      [c, l.articleCode]
    );
    products.push({ ...l, productName: row.name, productionPricePerBale: row.production_price });
  }
  const total = Decimal.sum(...products.map((x) => new Decimal(x.pricePerBale).times(x.quantity))).toFixed(2);
  const data = insertCustomerProformaSchema.parse({
    companyId: c,
    customerId: r.customerId,
    name: r.name,
    destination,
    isActive: false,
  });
  return {
    table: "customer_proformas",
    effect: {
      companyId: c,
      revision: digest([customer, data, products]),
      sourceKey: "proforma:" + c + ":" + r.clientReference,
      customerId: r.customerId,
      name: r.name,
      destination,
      active: false,
      lines: r.lines,
      total,
    },
    async save() {
      const [saved] = await tx.insert(customerProformas).values(data).returning();
      await tx.insert(customerProformaLines).values(products.map((x) => ({ ...x, proformaId: saved.id })));
      await syncProformaReservations(tx, c, saved.id);
      const result = await proforma(db, c, { proformaId: saved.id });
      if (
        result.active ||
        result.lines.length !== products.length ||
        result.lines.some(
          (l, i) =>
            l.articleCode !== products[i].articleCode ||
            l.quantity !== products[i].quantity ||
            !new Decimal(l.pricePerBale).eq(products[i].pricePerBale)
        )
      )
        throw Error("Proforma mismatch");
      return saved.id;
    },
  };
});
const invoice = mutation(
  "trip_invoice",
  factoryAdmin,
  async (db, c, r: { orderId: number; reason: string; date: string }, actor) => {
    const tx = connectorTransaction(db);
    if (r.date > (await companyBusinessDate(c, tx))) return null;
    const period = await openPeriodRevision(tx, c, r.date);
    const scope = {
      orderId: r.orderId,
      companyId: c,
      postingDate: r.date,
      userId: actor.employeeId,
      username: "hmd-connector",
      reason: r.reason,
    };
    const { plan, customerId, bales } = await loadCombinedInvoicePlanTx(tx, scope);
    if (!plan.ready || !plan.tripCount || plan.tripCount !== plan.trips.length) return null;
    const trips = plan.trips.map(({ dispatchId, customerTotal, postedBales }) => ({
      dispatchId,
      customerTotal: exact(customerTotal),
      postedBales,
    }));
    const effect = {
      companyId: c,
      revision: digest([scope, plan, customerId, bales, period]),
      sourceKey: "combined-invoice:" + c + ":" + r.orderId,
      orderId: r.orderId,
      date: r.date,
      customerId,
      postingIds: plan.postingIds,
      trips,
      goods: exact(plan.goodsSubtotal),
      charges: exact(plan.tripBillableCharges),
      discounts: exact(plan.tripDiscounts),
      originalCharges: exact(plan.originalOrderCharges),
      total: exact(plan.finalInvoiceTotal),
      cost: exact(plan.totalCost),
      postCOGS: plan.postCOGS,
    };
    return {
      table: "customer_orders",
      effect,
      async save() {
        const posted = await finalizeCombinedInvoiceTx(tx, scope, plan.fingerprint);
        if (
          posted.replayed ||
          posted.orderId !== r.orderId ||
          posted.tripCount !== trips.length ||
          !new Decimal(posted.invoiceTotal).eq(effect.total) ||
          !new Decimal(posted.goodsSubtotal).eq(effect.goods) ||
          posted.includedPostingIds.slice().sort().join() !== plan.postingIds.slice().sort().join()
        )
          throw Error("Invoice changed");
        await one(
          db,
          "select id from customer_orders where company_id=$1 and id=$2 and invoice_number=$3 and customer_id=$4",
          [c, r.orderId, posted.invoiceNumber, customerId]
        );
        return posted.orderId;
      },
    };
  }
);
export const commercialModules: FactoryBinding<unknown>[] = [
  lookup("proforma_read", factoryAdmin, proforma),
  create,
  invoice,
];
