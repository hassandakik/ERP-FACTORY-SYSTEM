import { expect } from "vitest";
import { legacyModuleForResource } from "../shared/effectivePermissions";
import entries from "../server/services/hmdConnector/business-writes.json";
import type { PoolClient } from "pg";
export const cases = entries.map((b) => ({ ...b, delegated: false, createOnly: false, fx: "USD" }));
cases.push(
  ...cases
    .filter(
      (b) =>
        (["erp.parties", "erp.suppliers.edit", "erp.stock"].includes(b.resource) && b.action !== "import") ||
        (["erp.rentals", "factory.rentals", "properties.rentals", "retail.products"].includes(b.resource) &&
          b.action === "create") ||
        (["factory.stock-allocation", "factory.invoicing"].includes(b.resource) && b.action === "delete")
    )
    .map((b) => ({ ...b, delegated: true }))
);
cases.push(
  ...cases
    .filter(
      (b) =>
        !b.delegated &&
        b.action === "create" &&
        [
          "erp.stock",
          "erp.parties",
          "erp.rentals",
          "factory.rentals",
          "properties.rentals",
          "retail.products",
        ].includes(b.resource)
    )
    .map((b) => ({ ...b, createOnly: true }))
);
for (const fx of ["CFA", "ZMW", "CDF"])
  cases.push(
    ...cases.filter((b) => b.resource === "erp.sales.pos-import" && b.fx === "USD").map((b) => ({ ...b, fx }))
  );
for (const fx of ["CFA", "ZMW", "CDF", "BANK", "CREDIT"])
  cases.push(...cases.filter((b) => b.resource === "erp.sales.pos-edit" && b.fx === "USD").map((b) => ({ ...b, fx })));
export async function assignProfile(
  db: PoolClient,
  companyId: number,
  employeeId: string,
  permission: string,
  action: string,
  features: string[]
) {
  const membership = await db.query(
    "update user_company_roles set role='Normal User' where company_id=$1 and user_id=$2 returning id",
    [companyId, employeeId]
  );
  const entry = {
    id: "38b54dad-1a62-4a4f-ba3c-a8e12fdefeca",
    name: "Fixture",
    members: [membership.rows[0].id],
    grants: [
      ...new Set([...features, legacyModuleForResource(permission as Parameters<typeof legacyModuleForResource>[0])]),
    ],
    businessActions: [
      {
        resource: permission,
        action,
        ...(action === "delete" ? { days: permission === "factory.customer_orders" ? null : 1 } : {}),
      },
    ],
  };
  await db.query("insert into system_settings(key,value) values($1,$2)", [
    "custom-user-types:v1:" + companyId,
    JSON.stringify({ revision: 1, types: [entry] }),
  ]);
}

cases.push(
  ...cases
    .filter((b) => b.resource === "erp.purchase-orders.edit" && b.action === "edit")
    .flatMap((b) => ["POSTED", "OFFLOADED", "LINES"].map((fx) => ({ ...b, fx })))
);

export async function checkRevocation(
  db: PoolClient,
  companyId: number,
  permission: string,
  action: string,
  run: () => Promise<unknown>
) {
  await db.query("savepoint deny_before_post");
  await db.query("update system_settings set value=$2 where key=$1", [
    "custom-user-types:v1:" + companyId,
    JSON.stringify({ revision: 2, types: [] }),
  ]);
  await expect(run()).rejects.toThrow();
  await db.query("rollback to deny_before_post");
  if (permission === "erp.stock_items" && action === "delete") {
    await db.query("update stock_items set created_at='2020-01-01' where company_id=$1", [companyId]);
    await expect(run()).rejects.toThrow();
    await db.query("rollback to deny_before_post");
  }
  await db.query("release savepoint deny_before_post");
}

cases.push(
  ...cases
    .filter(
      (b) =>
        b.action === "reverse" &&
        ["factory.vouchers.create", "factory.vouchers.edit", "factory.daybook"].includes(b.resource)
    )
    .flatMap((b) => ["EUR", "AUD", "ZMW", "CFA", "CDF"].map((fx) => ({ ...b, fx })))
);
export async function verifyFinancialDrift(db: PoolClient, companyId: number, fx: string, run: () => Promise<unknown>) {
  if (fx === "LINES") {
    await db.query(
      "update po_line_items set quantity=14 where po_id in (select id from purchase_orders where company_id=$1)",
      [companyId]
    );
  } else {
    await db.query("update vouchers set exchange_rate=26 where company_id=$1", [companyId]);
    await db.query(
      "update voucher_entries set historical_exchange_rate=26,transaction_credit_amount=credit_amount*26,transaction_debit_amount=debit_amount*26 where company_id=$1",
      [companyId]
    );
  }
  await expect(run()).rejects.toThrow();
  await db.query("rollback to before_write");
}
