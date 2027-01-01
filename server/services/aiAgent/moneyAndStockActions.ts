/**
 * Actions that move money or stock, or change prices. Every one waits for the
 * user's approval, and the names and totals on the approval are read from the
 * company's own records rather than taken from the AI model.
 */
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { formatServerMessage } from "@shared/i18n/serverMessages";
import { ledgerAccounts, locations, stockItems } from "@shared/schema";
import { db } from "../../db";
import { moneyString } from "../../lib/money";
import { AgentActionError, type ActionContext, type PreparedAction } from "./agentTypes";
import {
  assertShowsCosts,
  companyItems,
  defineAction,
  isoDay as day,
  positiveAmount,
  positiveId as id,
  type AgentAction,
} from "./actionParts";
import { preparePurchase, purchaseSchema } from "./purchaseImport";

const workerVoucherNumber = () => `AI-${Date.now()}`;

const VOUCHER_LABELS = {
  Payment: "AI_WORKER_POST_PAYMENT",
  Receipt: "AI_WORKER_POST_RECEIPT",
  Journal: "AI_WORKER_POST_JOURNAL",
} as const;

const voucherSchema = z.strictObject({
  voucherType: z.enum(["Payment", "Receipt", "Journal"]),
  date: day.optional(),
  description: z.string().trim().min(1).max(500),
  debitAccountId: id,
  creditAccountId: id,
  amount: positiveAmount,
});

async function prepareVoucher(
  p: z.infer<typeof voucherSchema>,
  { companyId, language }: ActionContext
): Promise<PreparedAction> {
  if (p.debitAccountId === p.creditAccountId) throw new AgentActionError("The two accounts must be different.");
  const accounts = await db
    .select({ id: ledgerAccounts.id, name: ledgerAccounts.name })
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        inArray(ledgerAccounts.id, [p.debitAccountId, p.creditAccountId]),
        isNull(ledgerAccounts.deletedAt)
      )
    );
  const debit = accounts.find((account) => account.id === p.debitAccountId);
  const credit = accounts.find((account) => account.id === p.creditAccountId);
  if (!debit || !credit) throw new AgentActionError("Account not found. Search the ledger accounts first.");
  const amount = moneyString(p.amount);
  const date = p.date ?? (await companyBusinessDate(companyId));
  const entry = (ledgerAccountId: number, debitAmount: string, creditAmount: string) => ({
    ledgerAccountId,
    debitAmount,
    creditAmount,
    narration: p.description,
  });
  return {
    approval: {
      label: formatServerMessage(VOUCHER_LABELS[p.voucherType], language, {
        amount,
        debit: debit.name,
        credit: credit.name,
      }),
      preview: {
        type: p.voucherType,
        date,
        amount,
        debit: debit.name,
        credit: credit.name,
        description: p.description,
      },
    },
    request: {
      method: "POST",
      path: "/api/vouchers/with-entries",
      body: {
        // Fixed when prepared: the ERP posts one request id once, however often it is sent.
        clientRequestId: `ai-agent-${randomUUID()}`,
        voucher: {
          voucherNumber: workerVoucherNumber(),
          voucherType: p.voucherType,
          voucherDate: date,
          description: p.description,
          optional: false,
        },
        entries: [entry(debit.id, amount, "0"), entry(credit.id, "0", amount)],
      },
    },
  };
}

const pricesSchema = z.strictObject({
  prices: z
    .array(z.strictObject({ code: z.string().trim().min(1), newPrice: positiveAmount }))
    .min(1)
    .max(1000),
});

async function preparePrices({ prices }: z.infer<typeof pricesSchema>, { companyId, language }: ActionContext) {
  const found = await companyItems(
    companyId,
    inArray(
      stockItems.code,
      prices.map((price) => price.code)
    )
  );
  const byCode = new Map(found.map((item) => [item.code, item]));
  const missing = prices.filter((price) => !byCode.has(price.code)).map((price) => price.code);
  if (missing.length) throw new AgentActionError(`Item code not found: ${missing.slice(0, 20).join(", ")}`);
  return {
    approval: {
      label: formatServerMessage("AI_WORKER_CHANGE_PRICES", language, { count: prices.length }),
      preview: {
        prices: prices.map((price) => {
          const item = byCode.get(price.code);
          return `${price.code} ${item?.name ?? ""}: ${moneyString(item?.sellingPrice ?? 0)} → ${moneyString(price.newPrice)}`;
        }),
      },
    },
    request: {
      method: "POST",
      path: "/api/stock-items/bulk-update-prices",
      body: {
        prices: prices.map((price) => ({ barcode: price.code, sellingPrice: moneyString(price.newPrice) })),
      },
    },
  } satisfies PreparedAction;
}

const adjustmentSchema = z.strictObject({
  stockItemId: id,
  locationId: id,
  quantity: z.number().refine((value) => value !== 0, "Must not be zero"),
  rate: positiveAmount,
  reason: z.string().trim().min(1).max(500),
  date: day.optional(),
});

async function prepareAdjustment(p: z.infer<typeof adjustmentSchema>, context: ActionContext) {
  assertShowsCosts(context);
  const { companyId, language } = context;
  const [item] = await companyItems(companyId, eq(stockItems.id, p.stockItemId));
  const [location] = await db
    .select({ name: locations.name })
    .from(locations)
    .where(and(eq(locations.companyId, companyId), eq(locations.id, p.locationId)));
  if (!item || !location) throw new AgentActionError("Item or location not found.");
  const type = p.quantity > 0 ? "Production" : "Consumption";
  return {
    approval: {
      label: formatServerMessage(p.quantity > 0 ? "AI_WORKER_ADD_STOCK" : "AI_WORKER_REMOVE_STOCK", language, {
        quantity: Math.abs(p.quantity),
        item: item.name,
        location: location.name,
      }),
      preview: {
        item: item.name,
        location: location.name,
        quantity: p.quantity,
        rate: String(p.rate),
        reason: p.reason,
      },
    },
    request: {
      method: "POST",
      path: "/api/stock-adjustments",
      body: {
        voucher: {
          voucherNumber: workerVoucherNumber(),
          voucherDate: p.date ?? (await companyBusinessDate(companyId)),
          description: p.reason,
          optional: false,
        },
        locationId: p.locationId,
        adjustmentType: type,
        notes: p.reason,
        items: [{ stockItemId: p.stockItemId, quantity: p.quantity, rate: String(p.rate) }],
      },
    },
  } satisfies PreparedAction;
}

export const MONEY_AND_STOCK_ACTIONS: AgentAction[] = [
  defineAction(
    "importPurchaseOrder",
    "{supplierId, poNumber?, containerNumber?, importDate?, matches?: [{line, stockItemId}], items?: [{stockItemId, quantity, rate}]} Import a purchase order. With an attached file its lines are used and `matches` fills in lines with no stock item; without one give `items`",
    purchaseSchema,
    preparePurchase
  ),
  defineAction(
    "postVoucher",
    "{voucherType: Payment|Receipt|Journal, date?, description, debitAccountId, creditAccountId, amount} Post a voucher",
    voucherSchema,
    prepareVoucher
  ),
  defineAction(
    "updatePrices",
    "{prices: [{code, newPrice}]} Change selling prices by item code",
    pricesSchema,
    preparePrices
  ),
  defineAction(
    "adjustStock",
    "{stockItemId, locationId, quantity, rate, reason, date?} Add (positive) or remove (negative) stock. rate is the item's cost per unit",
    adjustmentSchema,
    prepareAdjustment
  ),
];
