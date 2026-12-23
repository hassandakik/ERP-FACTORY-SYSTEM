import { payrollModules } from "./modulePayroll";
import { guaranteeModules } from "./moduleGuarantee";
import { PERMISSION_PAGE_CATALOG } from "@shared/permissionPageCatalog";
import { effectiveDecisionFor } from "@shared/effectivePermissions";
import { readEffectivePermissions } from "../security/effectivePermissionStore";
import type { PoolClient } from "pg";
import type { RemainingBinding } from "hmd-system-connector/remaining";
import { and, eq, isNull } from "drizzle-orm";
import { customers, suppliers } from "@shared/schema";
import { normalizePermissionList } from "../security/namedPermissionService";
import { deleteSupplierTx } from "../../routes/suppliers/supplierService";
import { deleteCustomerTx } from "../../routes/customers/customerService";
import { connectorTransaction } from "./connectorTransaction";
import { admin, digest, erpAdmin, lookup, mutation, one, scoped } from "./moduleSupport";

type Employee = { employeeId: number };
async function employee(db: PoolClient, c: number, { employeeId }: Employee) {
  const row = await one<{ code: string; department: string; active: boolean; employeeType: string; version: string }>(
    db,
    `select code,coalesce(department,'') department,active,employee_type "employeeType",xmin::text version from employees where company_id=$1 and id=$2 and deleted_at is null for update`,
    [c, employeeId]
  );
  const { version, ...data } = row;
  return scoped(c, { employeeId, ...data }, [employeeId, version, data]);
}
const department = mutation("employee_department", erpAdmin, async (db, c, r: Employee & { department: string }) => {
  const e = await employee(db, c, r);
  if (!e.active || e.department === r.department) return null;
  async function unchanged() {
    const row = await one(db, "select to_jsonb(e)-'department' data from employees e where company_id=$1 and id=$2", [
      c,
      r.employeeId,
    ]);
    return { payrollDigest: digest(row), accessDigest: digest([c, e.employeeId, e.code, e.active, e.employeeType]) };
  }
  const protectedFields = await unchanged();
  return {
    table: "employees",
    effect: {
      companyId: c,
      revision: e.revision,
      employeeId: r.employeeId,
      department: r.department,
      sourceKey: "employee-dept:" + c + ":" + r.employeeId + ":" + e.revision,
      ...protectedFields,
    },
    async save() {
      await one(db, "update employees set department=$3 where company_id=$1 and id=$2 and active returning id", [
        c,
        r.employeeId,
        r.department,
      ]);
      if (
        (await employee(db, c, r)).department !== r.department ||
        digest(await unchanged()) !== digest(protectedFields)
      )
        throw Error("Employee changed");
      return r.employeeId;
    },
  };
});
type Party = { partyId: number };
type Kind = "customer" | "supplier";
function party(kind: Kind) {
  return async (db: PoolClient, c: number, { partyId }: Party) => {
    const row = await one<{ code: string; name: string; active: boolean; version: string }>(
      db,
      "select code,legal_name name,active,xmin::text version from " +
        (kind === "customer" ? "customers" : "suppliers") +
        " where company_id=$1 and id=$2 and deleted_at is null for update",
      [c, partyId]
    );
    const { version, ...data } = row;
    return scoped(c, { partyId, ...data, owned: true }, [kind, partyId, version, data]);
  };
}
// All checks are existential. A foreign reference may prevent retirement but
// no linked record, amount, or company identifier is returned to the caller.
function retire(kind: Kind) {
  const key = kind === "customer" ? "customer_retire" : "supplier_retire";
  return mutation(key, erpAdmin, async (db, c, r: Party, actor) => {
    const p = await party(kind)(db, c, r);
    if (!p.active) return null;
    const table = kind === "customer" ? "customers" : "suppliers";
    const eligible = await db.query(
      "select 1 from " +
        table +
        " where company_id=$1 and id=$2 and ledger_account_id is null and coalesce(opening_balance,0)=0 and coalesce(opening_balance_native_amount,0)=0 and coalesce(opening_balance_base_amount,0)=0",
      [c, r.partyId]
    );
    if (!eligible.rowCount) return null;
    const checks = await retirementChecks(db, c, kind, r);
    if (!checks) return null;
    return {
      table,
      effect: {
        companyId: c,
        revision: p.revision,
        sourceKey: key + ":" + c + ":" + r.partyId + ":" + p.revision,
        partyId: r.partyId,
        owned: true,
        before: "active",
        after: "retired",
        balance: "0.00",
        dependentRecords: 0,
        ledgerDigest: digest([p.revision, checks, 0]),
      },
      async save() {
        const tx = connectorTransaction(db);
        const user = await one<{ username: string; role: string }>(
          db,
          "select u.username,r.role from users u join user_company_roles r on r.user_id=u.id where u.id=$1 and r.company_id=$2",
          [actor.employeeId, c]
        );
        const who = { userId: actor.employeeId, ...user };
        if (kind === "customer") {
          const [row] = await tx
            .select()
            .from(customers)
            .where(and(eq(customers.id, r.partyId), eq(customers.companyId, c), isNull(customers.deletedAt)));
          if (!row) throw Error("Customer changed");
          await deleteCustomerTx(tx, row, who);
        } else {
          const [row] = await tx
            .select()
            .from(suppliers)
            .where(and(eq(suppliers.id, r.partyId), eq(suppliers.companyId, c), isNull(suppliers.deletedAt)));
          if (!row) throw Error("Supplier changed");
          await deleteSupplierTx(tx, row, who);
          // This synchronized projection follows the supplier through retirement.
          await one(
            db,
            "select id from supplier_masters where company_id=$1 and erp_supplier_id=$2 and not is_active and deleted_at is not null",
            [c, r.partyId]
          );
        }
        await one(
          db,
          "select id from " + table + " where company_id=$1 and id=$2 and deleted_at is not null and not active",
          [c, r.partyId]
        );
        return r.partyId;
      },
    };
  });
}
const system = admin(["erp", "factory", "factory_v2", "properties", "retail"]);
type Member = { userId: string };
async function member(db: PoolClient, c: number, { userId }: Member) {
  const row = await one<{ role: string; active: boolean; version: string }>(
    db,
    `select r.role,u.active,u.xmin::text version from users u join user_company_roles r on u.id=r.user_id where r.company_id=$1 and u.id=$2 for update`,
    [c, userId]
  );
  const grants = await db.query<{ permission: string }>(
    "select permission from user_security_permissions where company_id=$1 and user_id=$2 order by permission for update",
    [c, userId]
  );
  const permissions = normalizePermissionList(grants.rows.map((x) => x.permission));
  return scoped(c, { userId, active: row.active, role: row.role, permissions }, [userId, row, permissions]);
}
const manage = async (...args: Parameters<typeof system>) =>
  (await system(...args)) &&
  (
    await (args[0] as PoolClient).query(
      "select 1 from user_security_permissions where company_id=$1 and user_id=$2 and permission='security.permissions.manage'",
      [args[2], args[1].employeeId]
    )
  ).rowCount === 1;
const revoke = mutation("permission_revoke", manage, async (db, c, r: Member & { remove: string[] }, actor) => {
  const m = await member(db, c, r);
  const before = m.permissions,
    after = before.filter((x) => !r.remove.includes(x));
  if (
    !m.active ||
    r.userId === actor.employeeId ||
    before.length - after.length !== r.remove.length ||
    before.includes("security.permissions.manage") ||
    ["Admin", "Developer", "Owner", "POS"].includes(m.role)
  )
    return null;
  const protectedRole = await db.query(
    "select 1 from user_company_roles where user_id=$1 and role in ('Admin','Developer','Owner','POS') limit 1",
    [r.userId]
  );
  if (protectedRole.rowCount) return null;
  const epoch = (permissions: string[]) => digest([c, r.userId, m.role, permissions]);
  return {
    table: "user_security_permissions",
    effect: {
      companyId: c,
      revision: m.revision,
      sourceKey: "perm-revoke:" + c + ":" + r.userId + ":" + m.revision,
      userId: r.userId,
      role: m.role,
      before,
      after,
      beforeEpoch: epoch(before),
      afterEpoch: epoch(after),
      protectedMember: false,
      sessionsInvalidated: true,
    },
    async save() {
      const removed = await db.query<{ id: number }>(
        "delete from user_security_permissions where company_id=$1 and user_id=$2 and permission=any($3) returning id",
        [c, r.userId, r.remove]
      );
      // The isolated host includes users.xmin in its authentication epoch.
      await one(db, "update users set active=active where id=$1 and active returning id", [r.userId]);
      await db.query("delete from session where sess->>'userId'=$1 and sess->>'currentCompanyId'=$2", [
        r.userId,
        String(c),
      ]);
      if (
        !removed.rows[0] ||
        removed.rowCount !== r.remove.length ||
        epoch((await member(db, c, r)).permissions) !== epoch(after)
      )
        throw Error("Permission state changed");
      return removed.rows[0].id;
    },
  };
});
export const masterModules: RemainingBinding<unknown>[] = [
  ...payrollModules,
  ...guaranteeModules,
  lookup("company", system, async (db, c) =>
    scoped(
      c,
      await one<{ name: string; companyType: string; active: boolean }>(
        db,
        'select name,company_type "companyType",active from companies where id=$1 and active',
        [c]
      )
    )
  ),
  lookup("page_permissions", manage, async (db, c, { userId, pageId }: { userId: string; pageId: string }) => {
    const page = PERMISSION_PAGE_CATALOG.find((x) => x.id === pageId);
    const user = await member(db, c, { userId });
    if (!page || !user.active) throw Error("Page or member unavailable");
    const matrix = await readEffectivePermissions(c, userId, process.env, {
      client: db,
      executor: connectorTransaction(db),
    });
    if (matrix.userId !== userId || matrix.companyId !== c || matrix.role !== user.role)
      throw Error("Membership changed");
    const actions = page.actions.map((action) => ({
      action,
      allowed: effectiveDecisionFor(matrix, page.resource, action)?.allowed === true,
    }));
    return scoped(c, { userId, pageId, resource: page.resource, actions });
  }),
  lookup("user_permissions", manage, member),
  revoke,
  lookup("employee", erpAdmin, employee),
  department,
  lookup("customer", erpAdmin, party("customer")),
  lookup("supplier", erpAdmin, party("supplier")),
  retire("customer"),
  retire("supplier"),
];

async function retirementChecks(db: PoolClient, companyId: number, kind: Kind, r: Party) {
  const query =
    kind === "customer"
      ? `select 1 from customers as party
where party.id=$1 and party.company_id=$2 and party.deleted_at is null
and not exists (
select 1 from bales where customer_id=$1 union all
select 1 from container_sales where customer_id=$1 union all
select 1 from customer_balances where customer_id=$1 union all
select 1 from customer_destination_price_lists where customer_id=$1 union all
select 1 from customer_dispatch_batches where customer_id=$1 union all
select 1 from customer_logos where customer_id=$1 union all
select 1 from customer_orders where customer_id=$1 union all
select 1 from customer_price_lists where customer_id=$1 union all
select 1 from customer_proformas where customer_id=$1 union all
select 1 from factory_container_plan_allocations where customer_id=$1 union all
select 1 from factory_invoice_loading_sessions where customer_id=$1 union all
select 1 from factory_pos_sales where customer_id=$1 union all
select 1 from retail_pos_sales where customer_id=$1 union all
select 1 from voucher_entries where customer_id=$1 union all
select 1 from factory_ledger_customer_movements where customer_id=$1 union all
select 1 from factory_finalized_sale_returns where customer_id=$1 union all
select 1 from factory_pos_sale_ledger_lines where customer_id=$1
)`
      : `select 1 from suppliers as party
where party.id=$1 and party.company_id=$2 and party.deleted_at is null
and not exists (
select 1 from containers where supplier_id=$1 union all
select 1 from erp_supplier_return_lines where supplier_id=$1 union all
select 1 from purchase_orders where supplier_id=$1 union all
select 1 from sp_containers where supplier_id=$1 union all
select 1 from supplier_containers where supplier_id=$1 union all
select 1 from supplier_profit_po_overrides where supplier_id=$1 union all
select 1 from supplier_proformas where supplier_id=$1 union all
select 1 from supplier_tracking_defaults where supplier_id=$1 union all
select 1 from voucher_entries where supplier_id=$1 union all
select 1 from vouchers where supplier_id=$1 union all
select 1 from container_freight where vendor_supplier_id=$1
)`;
  if ((await db.query(query + " limit 1", [r.partyId, companyId])).rowCount !== 1) return null;
  return query.split(" union all\n");
}
