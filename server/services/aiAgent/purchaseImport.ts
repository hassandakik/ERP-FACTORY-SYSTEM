/** Importing a purchase order: from the attached file, or from lines the user typed. */
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { formatServerMessage } from "@shared/i18n/serverMessages";
import { stockItems, suppliers } from "@shared/schema";
import { db } from "../../db";
import { lineAmount, moneyString, sumMoney, toMoney } from "../../lib/money";
import { assertShowsCosts, companyItems, isoDay as day, positiveAmount, positiveId as id } from "./actionParts";
import { AgentActionError, type ActionContext, type PreparedAction } from "./agentTypes";

/** Lines shown on an approval; the full count is always shown. */
const PREVIEW_LINES = 200;

export const purchaseSchema = z.strictObject({
  supplierId: id,
  poNumber: z.string().trim().min(1).max(100).optional(),
  containerNumber: z.string().trim().min(1).max(100).optional(),
  importDate: day.optional(),
  matches: z.array(z.strictObject({ line: id, stockItemId: id })).optional(),
  items: z.array(z.strictObject({ stockItemId: id, quantity: positiveAmount, rate: positiveAmount })).optional(),
});
type PurchaseParams = z.infer<typeof purchaseSchema>;

/** The attached file's lines with the worker's matches, or the lines the user typed. */
function purchaseLines(p: PurchaseParams, attachment: ActionContext["attachment"]) {
  if (!attachment) {
    return (p.items ?? []).map((item) => ({
      stockItemId: item.stockItemId,
      rawName: "",
      qty: String(item.quantity),
      rate: String(item.rate),
    }));
  }
  const matched = new Map((p.matches ?? []).map((match) => [match.line, match.stockItemId]));
  return attachment.lines.map((line, index) => ({
    stockItemId: line.stockItemId ?? matched.get(index + 1) ?? null,
    rawName: line.rawName || line.itemName || "",
    qty: String(line.qty),
    rate: String(line.rate),
  }));
}

function chargesTotal(attachment: ActionContext["attachment"]) {
  const charges = attachment?.charges;
  if (!charges) return toMoney(0);
  const { freight, surcharge, fumigation, documentCharges, otherCharges, discount } = charges;
  return sumMoney([freight, surcharge, fumigation, documentCharges, otherCharges]).minus(toMoney(discount));
}

async function purchaseSupplier(companyId: number, supplierId: number) {
  const [supplier] = await db
    .select({ name: suppliers.legalName })
    .from(suppliers)
    .where(and(eq(suppliers.companyId, companyId), eq(suppliers.id, supplierId), isNull(suppliers.deletedAt)));
  if (!supplier) throw new AgentActionError("Supplier not found. Search for the supplier, or create it first.");
  return supplier;
}

/** The order's own details: what the worker gave, else what the file says. */
function purchaseHeader(p: PurchaseParams, attachment: ActionContext["attachment"], today: string) {
  const poNumber = p.poNumber || attachment?.poNumber;
  const containerNumber = p.containerNumber || attachment?.containerNumber;
  if (!poNumber || !containerNumber) {
    throw new AgentActionError("The PO number and container number are both needed. Ask the user for what is missing.");
  }
  const currency = (attachment?.currency || "USD").toUpperCase();
  if (currency !== "USD") {
    throw new AgentActionError(
      `This order is in ${currency}. Tell the user to import it from the purchase order page.`
    );
  }
  return { poNumber, containerNumber, currency, importDate: p.importDate || attachment?.importDate || today };
}

/** The lines with the names of the company's own items; refused while any line has none. */
async function namedLines(p: PurchaseParams, { companyId, attachment }: ActionContext) {
  const lines = purchaseLines(p, attachment);
  if (!lines.length) throw new AgentActionError("No lines to import. Ask the user to attach the purchase order file.");
  const unmatched = lines.flatMap((line, index) => (line.stockItemId ? [] : [`${index + 1}: ${line.rawName}`]));
  if (unmatched.length) {
    throw new AgentActionError(
      `${unmatched.length} line(s) have no stock item yet. Match or create them: ${unmatched.slice(0, 40).join("; ")}`
    );
  }
  const itemIds = [...new Set(lines.map((line) => Number(line.stockItemId)))];
  const names = new Map(
    (await companyItems(companyId, inArray(stockItems.id, itemIds))).map((item) => [item.id, item.name])
  );
  const foreign = itemIds.filter((itemId) => !names.has(itemId));
  if (foreign.length) throw new AgentActionError(`Stock item not found: ${foreign.slice(0, 20).join(", ")}`);
  return lines.map((line) => ({ ...line, itemName: names.get(Number(line.stockItemId)) }));
}

export async function preparePurchase(p: PurchaseParams, context: ActionContext): Promise<PreparedAction> {
  assertShowsCosts(context);
  const { companyId, attachment, language } = context;
  const header = purchaseHeader(p, attachment, await companyBusinessDate(companyId));
  const supplier = await purchaseSupplier(companyId, p.supplierId);
  const lines = await namedLines(p, context);
  const goods = sumMoney(lines.map((line) => lineAmount(line.qty, line.rate)));
  const charges = chargesTotal(attachment);
  const total = moneyString(goods.plus(charges));
  const { poNumber, currency } = header;
  return {
    approval: {
      label: formatServerMessage("AI_WORKER_IMPORT_PO", language, {
        poNumber,
        supplier: supplier.name,
        count: lines.length,
        currency,
        total,
      }),
      preview: {
        supplier: supplier.name,
        ...header,
        goods: moneyString(goods),
        charges: moneyString(charges),
        total,
        lineCount: lines.length,
        lines: lines.slice(0, PREVIEW_LINES).map((line) => `${line.itemName}: ${line.qty} × ${line.rate}`),
      },
    },
    request: {
      method: "POST",
      path: "/api/chatbot/confirm-po-import",
      body: {
        ...header,
        // The approval names the currency, so approving it confirms it.
        currencyConfirmed: true,
        supplierId: p.supplierId,
        lines,
        charges: attachment?.charges ?? null,
      },
    },
  };
}
