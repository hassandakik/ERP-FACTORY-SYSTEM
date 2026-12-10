// Extracted from ./rentalExpenseAttributionService.ts
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { fxDay } from "../accounting/monetary-fx/monetaryFxRates";
import { writeAuditEvent } from "../audit";
import type { RentalOriginModule } from "../accounting/unifiedAccountingFoundation";

export class RentalAccountingError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 409
  ) {
    super(message);
    this.name = "RentalAccountingError";
  }
}

export type ExpenseCategory =
  "maintenance" | "repairs" | "utilities" | "insurance" | "property_tax" | "other_property_cost";

export const validId = (n: number, label: string) => {
  if (!Number.isSafeInteger(n) || n <= 0) throw new RentalAccountingError("RENTAL_INVALID_ID", `Invalid ${label}`, 400);
  return n;
};

interface ContractRow extends Record<string, unknown> {
  id: number;
  unit_id: number;
  module: RentalOriginModule;
}

interface LinkRow extends Record<string, unknown> {
  id: number;
  company_id: number;
  module: RentalOriginModule;
  contract_id: number;
  unit_id: number;
  voucher_id: number;
  category: ExpenseCategory;
  allocated_usd: string;
  note: string | null;
  tagged_at: string;
  voided_at: string | null;
  voucher_number: string | null;
  source_status?: "active" | "retired" | "optional" | "reversed";
}

export async function verifyContract(
  tx: DbTransaction,
  input: {
    companyId: number;
    module: RentalOriginModule;
    contractId: number;
  }
): Promise<ContractRow> {
  validId(input.companyId, "companyId");
  validId(input.contractId, "contractId");
  await assertTransactionCompanyScope(tx, input.companyId);
  const rows = resultRows<ContractRow>(
    await tx.execute(sql`
 SELECT id,unit_id,module FROM property_contracts
 WHERE id=${input.contractId} AND company_id=${input.companyId} AND module=${input.module}
 LIMIT 1
 `)
  );
  if (!rows.length)
    throw new RentalAccountingError(
      "RENTAL_CONTRACT_NOT_FOUND",
      "This contract is not owned by your selected company and rental module",
      404
    );
  return rows[0];
}

export async function listRentalExpenseLinksTx(
  tx: DbTransaction,
  input: {
    companyId: number;
    module: RentalOriginModule;
    contractId: number;
    asOfDate: string;
  }
) {
  await verifyContract(tx, input);
  const date = fxDay(input.asOfDate);
  return resultRows<LinkRow>(
    await tx.execute(sql`
  SELECT l.id,l.company_id,l.module,l.contract_id,l.unit_id,l.voucher_id,l.category,
   l.allocated_usd::text,l.note,l.tagged_at::text,l.voided_at::text,
   v.voucher_number,
   CASE WHEN v.deleted_at IS NOT NULL AND v.deleted_at::date<=${date}::date THEN 'retired'
        WHEN COALESCE(v.optional,false)=true THEN 'optional'
        WHEN EXISTS (
          SELECT 1 FROM vouchers reversal
          WHERE reversal.company_id=v.company_id AND reversal.reversal_of_voucher_id=v.id
           AND reversal.deleted_at IS NULL AND reversal.optional=false
           AND COALESCE(reversal.effective_date,reversal.voucher_date)<=${date}::date
        ) THEN 'reversed'
        ELSE 'active' END AS source_status
  FROM accounting_rental_expense_links l
  JOIN vouchers v ON v.id=l.voucher_id AND v.company_id=l.company_id
  WHERE l.company_id=${input.companyId} AND l.module=${input.module}
    AND l.contract_id=${input.contractId}
    AND l.tagged_at::date<=${date}::date
    AND (l.voided_at IS NULL OR l.voided_at::date>${date}::date)
    AND COALESCE(v.effective_date,v.voucher_date)<=${date}::date
  ORDER BY l.id DESC LIMIT 500
 `)
  );
}

export async function voidRentalExpenseLinkTx(
  tx: DbTransaction,
  input: {
    companyId: number;
    linkId: number;
    reason: string;
    actor: { userId: string; username: string };
  }
) {
  validId(input.companyId, "companyId");
  validId(input.linkId, "linkId");
  const reason = input.reason.trim();
  if (!reason || reason.length > 1000)
    throw new RentalAccountingError("RENTAL_VOID_REASON", "Enter a reason (1 to 1,000 characters)", 400);
  await assertTransactionCompanyScope(tx, input.companyId);
  const row = resultRows<LinkRow>(
    await tx.execute(sql`
 SELECT id,company_id,module,contract_id,unit_id,voucher_id,category,
   allocated_usd::text,note,tagged_at::text,voided_at::text,NULL::text AS voucher_number
 FROM accounting_rental_expense_links WHERE id=${input.linkId}
  AND company_id=${input.companyId} FOR UPDATE
 `)
  )[0];
  if (!row) throw new RentalAccountingError("RENTAL_LINK_NOT_FOUND", "Expense link not found", 404);
  if (row.voided_at) throw new RentalAccountingError("RENTAL_LINK_ALREADY_VOID", "Expense link already cancelled");
  const date = await companyBusinessDate(input.companyId, tx);
  await tx.execute(sql`SELECT erp_assert_accounting_date_open(${input.companyId},${date}::date)`);
  await tx.execute(sql`
 UPDATE accounting_rental_expense_links
 SET voided_at=NOW(),voided_by=${input.actor.userId},void_reason=${reason}
 WHERE company_id=${input.companyId} AND id=${input.linkId} AND voided_at IS NULL
 `);
  await writeAuditEvent(
    {
      companyId: input.companyId,
      userId: input.actor.userId,
      username: input.actor.username,
      action: "void",
      tableName: "accounting_rental_expense_links",
      recordId: input.linkId,
      recordIdentifier: `property-expense-link:${input.linkId}`,
      changes: { voided: { old: false, new: true }, reason: { new: reason } },
    },
    tx
  );
  return { linkId: input.linkId, voided: true };
}
