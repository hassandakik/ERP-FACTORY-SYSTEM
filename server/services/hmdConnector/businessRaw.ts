import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { administrator } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { writeAuditEvent } from "../audit";
import { createOpeningStockTx } from "../../routes/factory/raw-stock/opening-balance/registerOpeningBalanceCreateRoute";
import { deleteOpeningStockTx } from "../../routes/factory/raw-stock/opening-balance/crud";
import {
  importRawStockTx,
  type RawStockInput,
} from "../../routes/factory/bales/registerSupplierAndRawStockImportRoutes";
import { assertStockImportAllowedTx } from "../factory/stockImportPolicy";
import { openPeriodRevision } from "./accountingMutationSupport";
import { toMoney } from "../../lib/money";
import { getAuthoritativeSupplierRemainingKg } from "../factory/rawStockLockedRate";
const id = { type: "integer", minimum: 1, maximum: 2147483647 } as const;
const text = (maxLength: number) => ({ type: "string", minLength: 1, maxLength }) as const;
const fields = { receivedKg: text(14), costPerKg: text(14), arrivalDate: text(10) };
export const rawSchemas = {
  create: closedObject({ ...fields, supplierId: id, reference: text(60) }),
  delete: closedObject({ rawStockId: id }),
  import: closedObject({
    items: {
      type: "array",
      maxItems: 250,
      minItems: 1,
      items: closedObject({ ...fields, containerNumber: text(100), supplierName: text(150), usedKg: text(14) }),
    },
  }),
};
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
function validate({ receivedKg, costPerKg, arrivalDate, usedKg = "0" }: Omit<RawStockInput, "containerNumber">) {
  const kg = /^\d{1,10}(\.\d{1,3})?$/;
  if (
    !arrivalDate ||
    !/^\d{4}-\d\d-\d\d$/.test(arrivalDate) ||
    new Date(arrivalDate).toISOString().slice(0, 10) !== arrivalDate ||
    !kg.test(receivedKg) ||
    !Number(receivedKg) ||
    !kg.test(usedKg) ||
    Number(usedKg) > Number(receivedKg) ||
    !/^\d{1,7}(\.\d{1,6})?$/.test(costPerKg)
  )
    reject();
}
async function authorizeRawStock(
  db: PoolClient,
  userId: string,
  companyId: number,
  action: keyof typeof rawSchemas,
  input: Json
) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, userId);
  await assertStockImportAllowedTx(tx, companyId);
  return { db, companyId, action, input, tx, actor };
}
async function removeOpeningStock({ db, companyId, input, tx, actor }: Awaited<ReturnType<typeof authorizeRawStock>>) {
  const { rawStockId: id } = input as { rawStockId: number };
  const [row] = (
    await db.query(
      `select r.*,c.container_number from factory_raw_stock r join factory_containers c on c.id=r.container_id and c.company_id=r.company_id
where r.id=$1 and r.company_id=$2 and r.deleted_at is null and c.deleted_at is null and c.status='OPENING_BALANCE' and r.used_kg=0 and coalesce(r.commission_amount,0)=0 for update`,
      [id, companyId]
    )
  ).rows;
  if (
    !row ||
    (await db.query("select 1 from factory_mix_batch_sources where container_id=$1", [row.container_id])).rowCount
  )
    reject();
  async function apply() {
    await deleteOpeningStockTx(tx, companyId, id, row.container_id);
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        action: "delete",
        tableName: "factory_raw_stock",
        recordId: id,
        recordIdentifier: row.container_number,
        changes: { receivedKg: { old: row.received_kg } },
      },
      tx
    );
    return "raw-remove-" + companyId + "-" + id;
  }
  return {
    summary: { container: row.container_number, kg: row.received_kg, unitCost: row.cost_per_kg },
    revision: JSON.stringify(row),
    apply,
  };
}
async function importOpeningStock({ db, companyId, input, tx, actor }: Awaited<ReturnType<typeof authorizeRawStock>>) {
  const { items } = input as { items: RawStockInput[] };
  const suppliers = [];
  for (const item of items) {
    validate(item);
    if (
      !/^[A-Z0-9-]+$/.test(item.containerNumber) ||
      !item.supplierName?.trim() ||
      item.supplierName !== item.supplierName.trim() ||
      /[%_\\]/.test(item.supplierName)
    )
      reject();
    await openPeriodRevision(tx, companyId, String(item.arrivalDate));
    const matches = await db.query(
      "select id,is_active from factory_suppliers where company_id=$1 and lower(name)=lower($2) for share",
      [companyId, item.supplierName]
    );
    if (matches.rowCount !== 1 || !matches.rows[0].is_active) reject();
    suppliers.push(matches.rows[0].id);
  }
  const codes = items.map((i) => i.containerNumber);
  if (
    new Set(codes).size !== codes.length ||
    (
      await db.query(
        "select id from factory_containers where company_id=$1 and upper(container_number)=any($2::text[])",
        [companyId, codes]
      )
    ).rowCount
  )
    reject();
  async function apply() {
    const result = await importRawStockTx(tx, companyId, items, actor);
    if (result.errors.length || result.imported !== items.length) reject();
    const [row] = (
      await db.query("select id from factory_containers where company_id=$1 and container_number=$2", [
        companyId,
        codes[0],
      ])
    ).rows;
    if (!row) reject();
    return "raw-import-" + companyId + "-" + row.id;
  }
  return {
    summary: { rows: items.length, currency: "USD", supplierIds: suppliers },
    revision: JSON.stringify(suppliers),
    apply,
  };
}
async function openingAmounts({ tx, db, companyId, input }: Awaited<ReturnType<typeof authorizeRawStock>>) {
  const data = input as {
    receivedKg: string;
    costPerKg: string;
    arrivalDate: string;
    reference: string;
    supplierId: number;
  };
  validate(data);
  await openPeriodRevision(tx, companyId, data.arrivalDate);
  const [supplier] = (
    await db.query("select * from factory_suppliers where company_id=$1 and id=$2 and is_active for update", [
      companyId,
      data.supplierId,
    ])
  ).rows;
  const notes = "Opening " + data.reference.trim();
  if (
    !supplier ||
    !data.reference.trim() ||
    (
      await db.query(
        "select id from factory_containers where company_id=$1 and notes=$2 and status='OPENING_BALANCE'",
        [companyId, notes]
      )
    ).rowCount
  )
    reject();
  const remaining = await getAuthoritativeSupplierRemainingKg(tx, companyId, supplier.id);
  const total = toMoney(data.receivedKg).times(data.costPerKg);
  return { data, supplier, notes, remaining, total };
}
export async function rawPlan(
  db: PoolClient,
  userId: string,
  companyId: number,
  action: keyof typeof rawSchemas,
  input: Json
) {
  const rawStockState = await authorizeRawStock(db, userId, companyId, action, input);
  if (action === "delete") return removeOpeningStock(rawStockState);
  if (action === "import") return importOpeningStock(rawStockState);
  const { tx, actor } = rawStockState;
  const { data, supplier, notes, remaining, total } = await openingAmounts(rawStockState);
  async function apply() {
    const { container, rawStock } = await createOpeningStockTx(tx, {
      companyId,
      existingSupplier: supplier,
      kgVal: Number(data.receivedKg),
      rateVal: Number(data.costPerKg),
      currencyCode: "USD",
      fxRate: 1,
      costPerKgUsd: Number(data.costPerKg),
      totalPayable: total,
      totalPayableUsd: total,
      notes,
      commAmountInput: toMoney(0),
      hasCommissionReq: false,
      commCurrencyCode: "USD",
      commFxRateResolved: 1,
      today: data.arrivalDate,
    });
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        action: "create",
        tableName: "factory_raw_stock",
        recordId: rawStock.id,
        recordIdentifier: container.containerNumber,
        changes: { receivedKg: { new: rawStock.receivedKg } },
      },
      tx
    );
    return "raw-opening-" + companyId + "-" + rawStock.id;
  }
  return {
    summary: {
      supplier: supplier.name,
      previousKg: remaining,
      previousRate: supplier.current_raw_material_cost_per_kg_usd,
      amountUsd: total.toFixed(2),
    },
    revision: JSON.stringify(supplier),
    apply,
  };
}
