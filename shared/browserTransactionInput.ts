import { z } from "zod";

// Only values the server replay envelope can preserve. Fail before saving if a
// form asks for a different workflow, such as an edit, wallet or paired entry.
const id = z
  .union([z.number().int().positive(), z.string().regex(/^[1-9]\d{0,9}$/)])
  .refine((value) => Number(value) <= 2_147_483_647);
const decimal = (digits: number, places = 6, positive = false) => {
  const pattern = new RegExp("^(?:0|[1-9]\\d{0," + (digits - 1) + "})(?:\\.\\d{1," + places + "})?$");
  return z
    .union([z.number().finite(), z.string()])
    .refine((v) => pattern.test(String(v)) && (!positive || Number(v) > 0));
};
const positiveQty = decimal(12, 6, true);
const lineQty = decimal(12, 3, true);
const amount = decimal(15, 6, true);
const rate = decimal(12, 12, true);
const optionalAmount = z.union([decimal(15), z.literal("")]).nullish();
const day = z.iso.date();
const account = z.enum(["ledger", "bank", "supplier", "customer", "factorySupplier", "employee", "fixedAsset"]);
const notes = z.string().max(2000).nullish();
const blankOnly = z.literal("").nullish();
const currency = z
  .string()
  .regex(/^[A-Z]{3}$/)
  .optional();
const moneyFields = { currency, exchangeRate: rate.nullish() };

function validExchange(value: { currency?: string; exchangeRate?: string | number | null }) {
  return (value.currency ?? "USD") === "USD" ? value.exchangeRate == null : value.exchangeRate != null;
}

const payment = z
  .strictObject({
    voucherType: z.enum(["Payment", "Receipt"]),
    voucherDate: day,
    effectiveDate: day.nullish(),
    paymentAccountType: account,
    paymentAccountId: id,
    paymentAccountName: z.string().optional(),
    // These narrations are not preserved by the server payment envelope.
    paymentAccountNarration: blankOnly,
    entries: z
      .array(
        z.strictObject({
          accountType: account,
          accountId: id,
          accountName: z.string().optional(),
          amount,
          narration: blankOnly,
        })
      )
      .min(1)
      .max(200),
    notes,
    optional: z.boolean().optional(),
    ...moneyFields,
  })
  .refine(validExchange);

// Standard USD journals only. Exact integer cents avoid rounding a
// supposedly balanced journal into an unbalanced ledger posting.
const journal = z
  .strictObject({
    voucherDate: day,
    effectiveDate: day.nullish(),
    notes,
    optional: z.literal(false).optional(),
    currency: z.literal("USD").optional(),
    exchangeRate: z.union([z.literal(1), z.literal("1")]).nullish(),
    entries: z
      .array(
        z.strictObject({
          type: z.enum(["DR", "CR"]),
          accountType: z.literal("ledger"),
          accountId: id,
          accountName: z.string().optional(),
          amount: decimal(15, 2, true),
          narration: z.string().max(1000).nullish(),
        })
      )
      .min(2)
      .max(200),
  })
  .refine((value) => {
    try {
      let debit = 0n,
        credit = 0n;
      for (const line of value.entries) {
        const [whole, fraction = ""] = String(line.amount).split(".");
        if (!/^\d+$/.test(whole) || !/^\d{0,2}$/.test(fraction)) return false;
        const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
        if (cents <= 0n) return false;
        if (line.type === "DR") debit += cents;
        else credit += cents;
      }
      return debit > 0n && debit === credit;
    } catch {
      return false;
    }
  });

// First-time receiving of an already prepared ordinary ERP container.
// The cloud checks the fingerprint against locked purchase data before posting.
const cloudId = z.number().int().positive().max(999_999_999);
const receiving = z
  .strictObject({
    containerId: cloudId,
    locationId: cloudId,
    offloadDate: day,
    receivingFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    duties: decimal(12, 2),
    dutiesAccountId: cloudId.nullish(),
    transportFees: decimal(12, 2),
    transportAccountId: cloudId.nullish(),
    additionalCharges: z
      .array(
        z.strictObject({
          description: z
            .string()
            .max(500)
            .refine((value) => value.trim().length > 0),
          amount: decimal(12, 2, true),
          ledgerAccountId: cloudId,
        })
      )
      .max(100),
  })
  .refine(
    (value) =>
      (Number(value.duties) === 0 ? value.dutiesAccountId == null : value.dutiesAccountId != null) &&
      (Number(value.transportFees) === 0 ? value.transportAccountId == null : value.transportAccountId != null)
  );

/** True when any UTF-16 code unit is a C0 control (U+0000-U+001F) or DEL (U+007F). */
function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}
const factoryReference = z
  .string()
  .min(1)
  .max(100)
  .refine((value) => value.trim() === value && !hasControlCharacter(value));
const factoryScan = z.discriminatedUnion("scanType", [
  z.strictObject({
    scanType: z.literal("daily"),
    companyId: cloudId,
    businessDate: day,
    baleId: cloudId,
    referenceNumber: factoryReference,
  }),
  z.strictObject({
    scanType: z.literal("dispatch"),
    companyId: cloudId,
    businessDate: day,
    batchId: cloudId,
    rideId: cloudId,
    referenceNumber: factoryReference,
    dispatchFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  }),
]);
export type BrowserFactoryScanInput = z.infer<typeof factoryScan>;
export function parseBrowserFactoryScan(input: unknown): BrowserFactoryScanInput {
  return factoryScan.parse(input);
}

const adjustment = z.strictObject({
  type: z.enum(["add", "subtract"]),
  stockItemId: id,
  locationId: id,
  quantity: positiveQty,
});

const transfer = z
  .strictObject({
    sourceLocationId: id.nullish(),
    destinationLocationId: id,
    effectiveDate: day.optional(),
    transferDate: day.optional(),
    optional: z.boolean().optional(),
    allowNegativeInventory: z.boolean().optional(),
    notes,
    items: z
      .array(
        z.strictObject({
          stockItemId: id,
          sourceLocationId: id.nullish(),
          quantity: lineQty,
          rate: optionalAmount,
        })
      )
      .min(1)
      .max(1000),
  })
  .refine(
    (value) =>
      (!value.effectiveDate || !value.transferDate || value.effectiveDate === value.transferDate) &&
      value.items.every((line) => {
        const source = line.sourceLocationId ?? value.sourceLocationId;
        return source != null && Number(source) !== Number(value.destinationLocationId);
      })
  );

const requiredText = (max: number) =>
  z
    .string()
    .max(max)
    .refine((text) => text.trim().length > 0);
const stockItem = z.strictObject({
  companyId: id.optional(),
  stockGroupId: id,
  categoryId: id.nullish(),
  gradeId: id.nullish(),
  code: requiredText(50),
  name: requiredText(500),
  uom: requiredText(50),
  sellingPrice: optionalAmount,
  openingQty: optionalAmount,
  openingRate: optionalAmount,
  openingValue: optionalAmount,
  reorderLevel: optionalAmount,
  active: z.boolean().optional(),
});

// Creating a party offline must not introduce an opening accounting balance
// or attach an existing ledger's history to a new record.
const zeroOpening = z
  .union([z.number().finite(), z.string().regex(/^(?:0(?:\.0{1,2})?|)$/)])
  .refine((value) => Number(value) === 0)
  .nullish();
const partyName = z
  .string()
  .min(1)
  .max(500)
  .refine((value) => value.trim().length > 0);
const partyText = (max: number) => z.string().max(max).nullish();
const customerCreate = z.strictObject({
  companyId: cloudId.optional(),
  legalName: partyName,
  phone: partyText(100),
  openingBalance: zeroOpening,
  openingBalanceSide: z.enum(["Dr", "Cr", ""]).optional(),
  active: z.boolean().optional(),
  ledgerAccountId: z.null().optional(),
  deletedAt: z.null().optional(),
  statementNote: partyText(2000),
  paymentTermsDays: z.number().int().min(1).max(3650).nullish(),
});
const supplierCreate = z.strictObject({
  companyId: cloudId.optional(),
  legalName: partyName,
  phone: partyText(100),
  email: z.union([z.email().max(255), z.literal("")]).nullish(),
  address: partyText(1000),
  taxId: partyText(100),
  paymentTerms: partyText(255),
  openingBalance: zeroOpening,
  active: z.boolean().optional(),
  code: z.literal("").nullish(),
  stockGroupId: z.null().optional(),
});

// Browser-only Properties warehouse rent receipts. No shared lease, future
// schedule, foreign exchange, guarantee or arbitrary accounting instructions.
export const BROWSER_RENT_RECEIPT_KIND = "properties.rent-receipt.v1";
const rentReceipt = z.strictObject({
  companyId: cloudId,
  contractId: cloudId,
  unitId: cloudId,
  cashAccountId: cloudId,
  paymentDate: day,
  currency: z.literal("USD"),
  amount: z
    .string()
    .regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/)
    .refine((value) => Number(value) > 0),
  notes: z.string().max(1000),
  contractFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  clientRequestId: z.uuid(),
});
export type BrowserRentalReceiptInput = z.infer<typeof rentReceipt>;
export function parseBrowserRentalReceipt(input: unknown): BrowserRentalReceiptInput {
  return rentReceipt.parse(input);
}

const sale = z
  .strictObject({
    clientSaleId: z.uuid().optional(),
    locationId: id,
    paymentAccountId: id.optional(),
    cashAccountId: id.optional(),
    paymentAccountType: z.enum(["cash", "bank", "credit"]).optional(),
    paymentMethod: z.enum(["cash", "bank"]).optional(),
    isCreditSale: z.boolean().optional(),
    voucherDate: day.optional(),
    ...moneyFields,
    notes: z.string().max(500).nullish(),
    items: z
      .array(
        z.strictObject({
          stockItemId: id,
          quantity: lineQty,
          rate: positiveQty,
          originalCurrencyRate: positiveQty.nullish(),
          stockItemName: z.string().optional(),
          stockItemCode: z.string().optional(),
          configuredPrice: z.number().finite().nullish(),
        })
      )
      .min(1)
      .max(200),
  })
  .refine(validExchange)
  .refine((input) => {
    if ((input.paymentAccountId == null) === (input.cashAccountId == null)) return false;
    if (input.paymentAccountType && input.paymentMethod && input.paymentAccountType !== input.paymentMethod)
      return false;
    const type = input.paymentAccountType ?? input.paymentMethod ?? (input.isCreditSale ? "credit" : "cash");
    return (type === "credit") === Boolean(input.isCreditSale) && (type === "cash" || input.paymentAccountId != null);
  });

const schemas = new Map<string, z.ZodType>([
  ["voucher.payment-receipt.v1", payment],
  ["voucher.journal.v1", journal],
  ["customer.create.v1", customerCreate],
  ["supplier.create.v1", supplierCreate],
  [BROWSER_RENT_RECEIPT_KIND, rentReceipt],
  ["receiving.container-offload.v1", receiving],
  ["factory.request.v1", factoryScan],
  ["stock.quick-adjust.v1", adjustment],
  ["stock.transfer.v1", transfer],
  ["stock.item-create.v1", stockItem],
  ["pos.sale.v1", sale],
]);

export function assertBrowserTransactionInput(kind: string, input: Record<string, unknown>, companyId: number): void {
  if (
    !Number.isSafeInteger(companyId) ||
    companyId < 1 ||
    ("companyId" in input && Number(input.companyId) !== companyId)
  ) {
    throw new Error("OFFLINE_SCOPE_MISMATCH");
  }
  if (!schemas.get(kind)?.safeParse(input).success) throw new Error("OFFLINE_BROWSER_INPUT_INVALID");
}
