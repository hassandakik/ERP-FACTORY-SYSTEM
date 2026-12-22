// Extracted from ./offload.ts
import { postFactoryVoucherTx } from "../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { eq, and, isNull } from "drizzle-orm";
import { inventoryMoney, toInventoryDecimal } from "../../lib/inventoryMath";
import * as schema from "@shared/schema";
import { receiveOffloadedStockAndDuties } from "./receiveOffloadedStockAndDuties";
import type { DbTransaction } from "../../db";
import type { prepareContainerOffload } from "./prepareContainerOffload";

export async function recordOffloadStockAndCharges({
  off1,
  container,
  inventoryCostCorrections,
  tx,
  locationId,
  offloadDate,
  duties,
  containerId,
  dutiesAccountId,
  officeChargesAccountId,
  officeChargesCashAccountId,
  officeCharges,
  transportFees,
  transportAccountId,
}: OffloadPostingInput) {
  const off2 = await receiveOffloadedStockAndDuties({
    off1,
    inventoryCostCorrections,
    tx,
    locationId,
    offloadDate,
    duties,
    containerId,
    dutiesAccountId,
  });
  const { location, voucherDate, findOrCreateExpenseAccount, importChargesParentId } = off2;
  if (officeChargesAccountId && officeChargesCashAccountId && toInventoryDecimal(officeCharges).isPositive()) {
    const [officeChargesAccount] = await tx
      .select({ accountType: schema.ledgerAccounts.accountType, name: schema.ledgerAccounts.name })
      .from(schema.ledgerAccounts)
      .where(and(eq(schema.ledgerAccounts.id, officeChargesAccountId), isNull(schema.ledgerAccounts.deletedAt)))
      .limit(1);
    const validateOfficeChargesAccountInvalid = () => {
      if (!officeChargesAccount || invalidTypes.includes(officeChargesAccount.accountType)) {
      throw new Error(
        `Office charges account "${officeChargesAccount?.name || `ID ${officeChargesAccountId}`}" has type "${officeChargesAccount?.accountType ?? "deleted/not found"}" which is invalid. It must be an Asset-type account.`
      );
    }
    };
    validateOfficeChargesAccountInvalid();
    const amount = inventoryMoney(officeCharges);
    await postFactoryVoucherTx(tx, {
      companyId: location.companyId,
      voucherNumber: `OFFICE-${container.containerNumber}-${containerId}`,
      voucherType: "Payment",
      voucherDate,
      description: `Office charges for container ${container.containerNumber}`,
      sourceModule: "ERP",
      source: {
        sourceType: "container-offload",
        sourceId: String(location.companyId) + ":" + String(containerId),
        phase: "office",
      },
      lines: [
        {
          ledgerAccountId: officeChargesAccountId,
          debit: amount,
          narration: `Office charges for container ${container.containerNumber}`,
        },
        {
          ledgerAccountId: officeChargesCashAccountId,
          credit: amount,
          narration: `Office charges for container ${container.containerNumber}`,
        },
      ],
    });
  }

  if (toInventoryDecimal(transportFees).isPositive()) {
    const transportExpenseAccountId = await findOrCreateExpenseAccount(
      "TRANSPORT",
      "Transport Charges",
      importChargesParentId
    );
    const expenseTypes = ["Expense", "Direct Expense", "Indirect Expense"];
    const getTransportPayableAccount = async () => {
      let accounts = await tx
        .select()
        .from(schema.ledgerAccounts)
        .where(
          and(
            eq(schema.ledgerAccounts.companyId, location.companyId),
            eq(schema.ledgerAccounts.code, "TRANSPORT_PAYABLE"),
            isNull(schema.ledgerAccounts.deletedAt)
          )
        )
        .limit(1);
      if (!accounts.length) {
        const [newAccount] = await tx
          .insert(schema.ledgerAccounts)
          .values({
            companyId: location.companyId,
            code: "TRANSPORT_PAYABLE",
            name: "Transport Fees Payable",
            accountType: "Liability",
            subType: "Current Liability",
            openingBalance: "0",
            openingBalanceSide: "Cr",
          })
          .returning();
        accounts = [newAccount];
      }
      return accounts[0].id;
    };

    let creditAccountId = transportAccountId;
    if (transportAccountId) {
      const [selectedAccount] = await tx
        .select()
        .from(schema.ledgerAccounts)
        .where(and(eq(schema.ledgerAccounts.id, transportAccountId), isNull(schema.ledgerAccounts.deletedAt)))
        .limit(1);
      if (!selectedAccount || expenseTypes.includes(selectedAccount.accountType)) {
        creditAccountId = await getTransportPayableAccount();
      }
    } else {
      creditAccountId = await getTransportPayableAccount();
    }
    if (!creditAccountId) creditAccountId = await getTransportPayableAccount();

    const amount = inventoryMoney(transportFees);
    await postFactoryVoucherTx(tx, {
      companyId: location.companyId,
      voucherNumber: `TRANS-${container.containerNumber}-${containerId}`,
      voucherType: "Payment",
      voucherDate,
      description: `Transport fees for container ${container.containerNumber}`,
      sourceModule: "ERP",
      source: {
        sourceType: "container-offload",
        sourceId: String(location.companyId) + ":" + String(containerId),
        phase: "transport",
      },
      lines: [
        {
          ledgerAccountId: transportExpenseAccountId,
          debit: amount,
          narration: `Transport fees for container ${container.containerNumber}`,
        },
        {
          ledgerAccountId: creditAccountId,
          credit: amount,
          narration: `Transport fees for container ${container.containerNumber}`,
        },
      ],
    });
  }
  return { location, voucherDate, findOrCreateExpenseAccount, importChargesParentId };
}

type OffloadPostingInput = Pick<Awaited<ReturnType<typeof prepareContainerOffload>>, "off1" | "container"> & {
  inventoryCostCorrections: Array<{ stockItemId: number; correctRate: number }>;
  tx: DbTransaction;
  locationId: number;
  offloadDate: string | undefined;
  duties: string;
  containerId: number;
  dutiesAccountId: number | null | undefined;
  officeChargesAccountId: number | null | undefined;
  officeChargesCashAccountId: number | null | undefined;
  officeCharges: string;
  transportFees: string;
  transportAccountId: number | null | undefined;
};

const invalidTypes = [
  "Expense",
  "Direct Expense",
  "Indirect Expense",
  "Income",
  "Liability",
  "Current Liability",
  "Profit",
  "Government Taxes",
  "COGS",
];
