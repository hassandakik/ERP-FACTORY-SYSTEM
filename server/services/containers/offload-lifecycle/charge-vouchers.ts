import type { DbTransaction } from "../../../db";
import { postFactoryVoucherTx } from "../../factory/factory-voucher-posting/factoryVoucherPosting";
import { and, eq, isNull } from "drizzle-orm";
import * as schema from "@shared/schema";

import { findOrCreateImportChargeAccounts } from "./charge-accounts";
import { ContainerOffloadLifecycleError, ContainerOffloadLifecycleInput, amount } from "./types";

/** One payment voucher per additional charge: DR additional container charges / CR the chosen account. */
async function postAdditionalChargeVouchersTx(
  tx: DbTransaction,
  {
    input,
    companyId,
    accounts,
    container,
    voucherDate,
  }: {
    input: ContainerOffloadLifecycleInput;
    companyId: number;
    accounts: Awaited<ReturnType<typeof findOrCreateImportChargeAccounts>>;
    container: typeof schema.containers.$inferSelect;
    voucherDate: string;
  }
) {
  for (const [chargeIndex, charge] of (input.additionalCharges ?? []).entries()) {
    const chargeAmount = amount(charge.amount);
    if (chargeAmount.lessThanOrEqualTo(0)) continue;
    const [creditAccount] = await tx
      .select({ accountType: schema.ledgerAccounts.accountType, name: schema.ledgerAccounts.name })
      .from(schema.ledgerAccounts)
      .where(
        and(
          eq(schema.ledgerAccounts.id, charge.ledgerAccountId),
          eq(schema.ledgerAccounts.companyId, companyId),
          isNull(schema.ledgerAccounts.deletedAt)
        )
      )
      .limit(1);
    if (!creditAccount) {
      throw new ContainerOffloadLifecycleError(
        `Additional charge "${charge.description}" references an unavailable ledger account.`,
        400,
        "CONTAINER_OFFLOAD_ADDITIONAL_ACCOUNT_INVALID"
      );
    }
    if (["Direct Expense", "Indirect Expense"].includes(creditAccount.accountType)) {
      throw new ContainerOffloadLifecycleError(
        `Additional charge "${charge.description}" cannot credit the "${creditAccount.name}" expense account.`,
        400,
        "CONTAINER_OFFLOAD_ADDITIONAL_ACCOUNT_TYPE_INVALID"
      );
    }
    const expenseId = await accounts.expense("ADDITIONAL_CHARGES", "Additional Container Charges");
    // Phase 22 (C): cents of the exact amount (was the float's toFixed).
    const amountText = chargeAmount.toFixed(2);
    await postFactoryVoucherTx(tx, {
      companyId,
      voucherNumber: `CHG-${container.containerNumber}-${container.id}-${chargeIndex}`,
      voucherType: "Payment",
      voucherDate,
      description: `${charge.description} for container ${container.containerNumber}`,
      sourceModule: "ERP",
      source: {
        sourceType: "container-offload-charge",
        sourceId: `${companyId}:${container.id}:${chargeIndex}`,
        phase: "additional",
      },
      lines: [
        {
          ledgerAccountId: expenseId,
          debit: amountText,
          narration: `${charge.description} for container ${container.containerNumber}`,
        },
        {
          ledgerAccountId: charge.ledgerAccountId,
          credit: amountText,
          narration: `${charge.description} for container ${container.containerNumber}`,
        },
      ],
    });
  }
}

/** DR transport expense / CR the chosen account, or Transport Fees Payable when none is usable. */
async function postTransportVoucherTx(
  tx: DbTransaction,
  {
    input,
    accounts,
    companyId,
    container,
    voucherDate,
  }: {
    input: ContainerOffloadLifecycleInput;
    accounts: Awaited<ReturnType<typeof findOrCreateImportChargeAccounts>>;
    companyId: number;
    container: typeof schema.containers.$inferSelect;
    voucherDate: string;
  }
) {
  if (amount(input.transportFees).greaterThan(0)) {
    const expenseId = await accounts.expense("TRANSPORT", "Transport Charges");
    let creditAccountId = input.transportAccountId ?? null;
    if (creditAccountId) {
      const [selected] = await tx
        .select({ accountType: schema.ledgerAccounts.accountType })
        .from(schema.ledgerAccounts)
        .where(
          and(
            eq(schema.ledgerAccounts.id, creditAccountId),
            eq(schema.ledgerAccounts.companyId, companyId),
            isNull(schema.ledgerAccounts.deletedAt)
          )
        )
        .limit(1);
      if (!selected || ["Expense", "Direct Expense", "Indirect Expense"].includes(selected.accountType)) {
        creditAccountId = await accounts.payable("TRANSPORT_PAYABLE", "Transport Fees Payable");
      }
    } else {
      creditAccountId = await accounts.payable("TRANSPORT_PAYABLE", "Transport Fees Payable");
    }
    await postFactoryVoucherTx(tx, {
      companyId,
      voucherNumber: `TRANS-${container.containerNumber}-${container.id}`,
      voucherType: "Payment",
      voucherDate,
      description: `Transport fees for container ${container.containerNumber}`,
      sourceModule: "ERP",
      source: {
        sourceType: "container-offload-charge",
        sourceId: `${companyId}:${container.id}`,
        phase: "transport",
      },
      lines: [
        {
          ledgerAccountId: expenseId,
          debit: input.transportFees,
          narration: `Transport fees for container ${container.containerNumber}`,
        },
        {
          ledgerAccountId: creditAccountId,
          credit: input.transportFees,
          narration: `Transport fees for container ${container.containerNumber}`,
        },
      ],
    });
  }
}

/** DR the chosen asset account / CR cash; an account of an expense, income or liability type is refused. */
async function postOfficeChargesVoucherTx(
  tx: DbTransaction,
  {
    input,
    companyId,
    container,
    voucherDate,
  }: {
    input: ContainerOffloadLifecycleInput;
    companyId: number;
    container: typeof schema.containers.$inferSelect;
    voucherDate: string;
  }
) {
  if (input.officeChargesAccountId && input.officeChargesCashAccountId && amount(input.officeCharges).greaterThan(0)) {
    const [officeAccount] = await tx
      .select({ accountType: schema.ledgerAccounts.accountType, name: schema.ledgerAccounts.name })
      .from(schema.ledgerAccounts)
      .where(
        and(
          eq(schema.ledgerAccounts.id, input.officeChargesAccountId),
          eq(schema.ledgerAccounts.companyId, companyId),
          isNull(schema.ledgerAccounts.deletedAt)
        )
      )
      .limit(1);
    const invalidTypes = new Set([
      "Expense",
      "Direct Expense",
      "Indirect Expense",
      "Income",
      "Liability",
      "Current Liability",
      "Profit",
      "Government Taxes",
      "COGS",
    ]);
    if (!officeAccount || invalidTypes.has(officeAccount.accountType)) {
      throw new ContainerOffloadLifecycleError(
        `Office charges account "${officeAccount?.name ?? `ID ${input.officeChargesAccountId}`}" must be an Asset-type account.`,
        400,
        "CONTAINER_OFFLOAD_OFFICE_ACCOUNT_INVALID"
      );
    }
    await postFactoryVoucherTx(tx, {
      companyId,
      voucherNumber: `OFFICE-${container.containerNumber}-${container.id}`,
      voucherType: "Payment",
      voucherDate,
      description: `Office charges for container ${container.containerNumber}`,
      sourceModule: "ERP",
      source: { sourceType: "container-offload-charge", sourceId: `${companyId}:${container.id}`, phase: "office" },
      lines: [
        {
          ledgerAccountId: input.officeChargesAccountId,
          debit: input.officeCharges,
          narration: `Office charges for container ${container.containerNumber}`,
        },
        {
          ledgerAccountId: input.officeChargesCashAccountId,
          credit: input.officeCharges,
          narration: `Office charges for container ${container.containerNumber}`,
        },
      ],
    });
  }
}

export async function postChargeVouchers(
  tx: DbTransaction,
  container: typeof schema.containers.$inferSelect,
  companyId: number,
  input: ContainerOffloadLifecycleInput
): Promise<void> {
  const accounts = await findOrCreateImportChargeAccounts(tx, companyId);
  const voucherDate = input.offloadDate;

  if (input.dutiesAccountId && amount(input.duties).greaterThan(0)) {
    const expenseId = await accounts.expense("DUTIES", "Duties");
    await postFactoryVoucherTx(tx, {
      companyId,
      voucherNumber: `DUTY-${container.containerNumber}-${container.id}`,
      voucherType: "Payment",
      voucherDate,
      description: `Duties for container ${container.containerNumber}`,
      sourceModule: "ERP",
      source: { sourceType: "container-offload-charge", sourceId: `${companyId}:${container.id}`, phase: "duties" },
      lines: [
        {
          ledgerAccountId: expenseId,
          debit: input.duties,
          narration: `Duties for container ${container.containerNumber}`,
        },
        {
          ledgerAccountId: input.dutiesAccountId,
          credit: input.duties,
          narration: `Duties for container ${container.containerNumber}`,
        },
      ],
    });
  }

  await postOfficeChargesVoucherTx(tx, { input, companyId, container, voucherDate });

  await postTransportVoucherTx(tx, { input, accounts, companyId, container, voucherDate });

  if (amount(input.transferCharges).greaterThan(0)) {
    const expenseId = await accounts.expense("TRANSFER_CHARGES", "Transfer Charges");
    const payableId = await accounts.payable("TRANSFER_PAYABLE", "Transfer Charges Payable");
    await postFactoryVoucherTx(tx, {
      companyId,
      voucherNumber: `XFER-${container.containerNumber}-${container.id}`,
      voucherType: "Payment",
      voucherDate,
      description: `Transfer charges for container ${container.containerNumber}`,
      sourceModule: "ERP",
      source: { sourceType: "container-offload-charge", sourceId: `${companyId}:${container.id}`, phase: "transfer" },
      lines: [
        {
          ledgerAccountId: expenseId,
          debit: input.transferCharges,
          narration: `Transfer charges for container ${container.containerNumber}`,
        },
        {
          ledgerAccountId: payableId,
          credit: input.transferCharges,
          narration: `Transfer charges for container ${container.containerNumber}`,
        },
      ],
    });
  }

  await postAdditionalChargeVouchersTx(tx, { input, companyId, accounts, container, voucherDate });
}
