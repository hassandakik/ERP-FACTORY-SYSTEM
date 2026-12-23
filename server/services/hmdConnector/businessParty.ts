import { and, eq, isNull } from "drizzle-orm";
import { customers, ledgerAccounts } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { masterActor } from "./businessDelegation";
import { connectorTransaction } from "./connectorTransaction";
import { createCustomerTx, updateCustomerTx } from "../../routes/customers/customerService";
import { updateSupplierTx } from "../../routes/suppliers/supplierServiceHelpers";
import { parseUpdateSupplierInput } from "../../routes/suppliers/supplierValidation";

const phone = { type: "string", minLength: 3, maxLength: 40 } as const;
export const partySchemas = {
  create: closedObject({ legalName: { type: "string", minLength: 1, maxLength: 150 }, phone }),
  edit: closedObject({ partyId: { type: "integer", minimum: 1, maximum: 2147483647 }, phone }),
};
function conflict(): never {
  throw new SecurityFault("approval_conflict");
}
export async function partyPlan(
  db: PoolClient,
  userId: string,
  companyId: number,
  { resource, action }: { resource: string; action: "create" | "edit" },
  input: Json
) {
  const tx = connectorTransaction(db),
    actor = await masterActor(tx, companyId, userId, {
      resource,
      action,
      body: action === "edit" ? { phone: (input as { phone: string }).phone } : input,
    });
  const supplier = resource === "erp.suppliers.edit";
  const { partyId, legalName, phone } = input as { partyId: number; legalName: string; phone: string };
  if (!/^[+0-9() .-]+$/.test(phone) || !/[0-9]/.test(phone)) conflict();
  if (action === "create") {
    const invalidCustomerName = () => supplier || !legalName.trim() || legalName !== legalName.trim();
    if (invalidCustomerName()) conflict();
    await db.query("select pg_advisory_xact_lock(hashtext('phase9-customer-create'), $1::integer)", [companyId]);
    const duplicate = await tx
      .select({ id: customers.id })
      .from(customers)
      .where(and(eq(customers.companyId, companyId), eq(customers.legalName, legalName), isNull(customers.deletedAt)))
      .limit(1);
    if (duplicate.length) conflict();
    return {
      revision: legalName,
      summary: { legalName, phone, opening: "0", linkedLedger: true },
      async apply() {
        const row = await createCustomerTx(tx, companyId, { legalName, phone }, actor);
        if (!row.ledgerAccountId || row.phone !== phone || row.companyId !== companyId || row.legalName !== legalName)
          conflict();
        const [account] = await tx
          .select()
          .from(ledgerAccounts)
          .where(and(eq(ledgerAccounts.id, row.ledgerAccountId), eq(ledgerAccounts.companyId, companyId)));
        if (!account || !account.active || account.code !== "CUST-" + row.code || Number(account.openingBalance) !== 0)
          conflict();
        return "customer-create-" + companyId + "-" + row.id;
      },
    };
  }
  const table = supplier ? companyScopedSuppliers : customers;
  const scope = and(
    eq(table.id, partyId),
    eq(table.companyId, companyId),
    isNull(table.deletedAt),
    eq(table.active, true)
  );
  const [before] = await tx
    .select({ id: table.id, code: table.code, legalName: table.legalName, phone: table.phone })
    .from(table)
    .where(scope)
    .for("update");
  if (!before || before.phone === phone) conflict();
  return {
    revision: JSON.stringify(before),
    summary: { ...before, newPhone: phone },
    async apply() {
      if (supplier) await updateSupplierTx(tx, partyId, companyId, parseUpdateSupplierInput({ phone }), actor);
      else await updateCustomerTx(tx, partyId, companyId, { phone }, actor);
      const [saved] = await tx.select({ phone: table.phone, code: table.code }).from(table).where(scope);
      if (!saved || saved.phone !== phone || saved.code !== before.code) conflict();
      return (supplier ? "supplier" : "customer") + "-edit-" + companyId + "-" + partyId;
    },
  };
}
