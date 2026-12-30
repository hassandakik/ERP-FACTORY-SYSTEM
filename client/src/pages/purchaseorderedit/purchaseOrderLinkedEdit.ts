// The checked request body for saving a purchase order that is linked to an
// intercompany container trade. Extracted from ./usePurchaseOrderEditData.ts;
// every check runs in the same order and throws the same message as before.
import { linkedLineAmount } from "@shared/linkedPurchaseOrderAmounts";
import type { LineItem, LinkedPoEditContext, PurchaseOrder } from "./types";
import { purchaseordereditText } from "@/i18n/catalog/purchaseorderedit";

export type PurchaseOrderUpdate = {
  poNumber: string;
  currency: string;
  status: string;
  items: LineItem[];
  freight: string;
  surcharge: string;
  fumigation: string;
  documentCharges: string;
  discount: string;
  otherCharges: string;
  freightPaidBy?: string;
  freightOwnAccountId?: number | null;
  freightParentAccountId?: number | null;
};

/** The operator's adjustment evidence and freight creditor choice for a linked PO. */
export type LinkedEditForm = {
  adjustmentReason: string;
  adjustmentReference: string;
  adjustmentConfirmed: boolean;
  freightCreditorSelection: string;
  freightCreditorConfirmed: boolean;
};

const chargeFields = ["freight", "surcharge", "fumigation", "documentCharges", "discount", "otherCharges"];
const sameAmount = (a: unknown, b: unknown) => Number(a ?? 0) === Number(b ?? 0);

const headerChanged = (data: PurchaseOrderUpdate, po: PurchaseOrder) =>
  data.poNumber !== po.poNumber || data.currency !== po.currency || data.status !== po.status;

const chargesChanged = (data: PurchaseOrderUpdate, po: PurchaseOrder) =>
  chargeFields.some((k) => !sameAmount(data[k as keyof typeof data], po[k as keyof PurchaseOrder]));

const originalPayerChanged = (data: PurchaseOrderUpdate, po: PurchaseOrder) =>
  (data.freightPaidBy ?? "supplier") !== (po.freightPaidBy ?? "supplier") ||
  (data.freightOwnAccountId ?? null) !== (po.freightOwnAccountId ?? null) ||
  (data.freightParentAccountId ?? null) !== (po.freightParentAccountId ?? null);

function assertProtectedIdentity(data: PurchaseOrderUpdate, po: PurchaseOrder, allowCharges: boolean) {
  if (headerChanged(data, po) || (!allowCharges && chargesChanged(data, po)) || originalPayerChanged(data, po))
    throw new Error(purchaseordereditText("purchaseorderedit.linkedPoNumberStatus"));
}

function assertFreightMigrated(
  data: PurchaseOrderUpdate,
  po: PurchaseOrder,
  linked: LinkedPoEditContext,
  historical: boolean
) {
  if (
    historical &&
    (!linked.freightContext || (!linked.freightContext.freightEditable && !sameAmount(data.freight, po.freight)))
  )
    throw new Error(purchaseordereditText("purchaseorderedit.migrateTheOriginalFreight"));
}

type LineContext = {
  original: Map<number | undefined, LineItem>;
  links: Map<number, number>;
  historical: boolean;
};

/** Whether the line now names a different product; a changed line must name a verified stock item. */
function lineProductChanged(item: LineItem, old: LineItem, historical: boolean): boolean {
  const changed = item.stockItemId !== old.stockItemId || (historical && item.itemName !== old.itemName);
  if (changed && !item.stockItemId)
    throw new Error(
      historical
        ? purchaseordereditText("purchaseorderedit.selectAVerifiedHistorical")
        : purchaseordereditText("purchaseorderedit.selectAVerifiedReplacement")
    );
  return changed;
}

function linkedEditLine(item: LineItem, { original, links, historical }: LineContext) {
  const old = original.get(item.id),
    link = item.id === undefined ? undefined : links.get(item.id);
  if (!old || !link) throw new Error(purchaseordereditText("purchaseorderedit.everyOriginalLinkedLine"));
  const changed = lineProductChanged(item, old, historical);
  if (linkedLineAmount(item.quantity, item.rate) === null)
    throw new Error(purchaseordereditText("purchaseorderedit.enterPositiveQuantitiesWith"));
  // Historical corrections record the selected article name; open imported
  // POs keep the original description and only replace the product.
  return {
    lineLinkId: link,
    quantity: item.quantity,
    rate: item.rate,
    itemName: changed && historical ? item.itemName : old.itemName,
    ...(changed && item.stockItemId ? { replacementStockItemId: item.stockItemId } : {}),
  };
}

function linkedEditLines(
  data: PurchaseOrderUpdate,
  po: PurchaseOrder,
  linked: LinkedPoEditContext,
  historical: boolean
) {
  const original = new Map(po.items.map((item) => [item.id, item]));
  const links = new Map(linked.rows.map((row) => [row.localLineId, row.lineLinkId]));
  if (
    data.items.length !== linked.rows.length ||
    new Set(data.items.map((item) => item.id)).size !== linked.rows.length
  )
    throw new Error(purchaseordereditText("purchaseorderedit.everyOriginalLinkedLine"));
  return data.items.map((item) => linkedEditLine(item, { original, links, historical }));
}

function linkedEditCharges(data: PurchaseOrderUpdate) {
  return Object.fromEntries(
    chargeFields.map((field) => {
      const raw = String(data[field as keyof typeof data] ?? "").trim() || "0";
      if (!/^\d+(?:\.\d{1,2})?$/.test(raw))
        throw new Error(purchaseordereditText("purchaseorderedit.enterNonnegativeUsdCharges"));
      return [field, raw];
    })
  );
}

function assertEligibleFreightCreditor(linked: LinkedPoEditContext, form: LinkedEditForm) {
  const { freightCreditorSelection } = form;
  if (
    !form.freightCreditorConfirmed ||
    !linked.freightContext?.freightEditable ||
    (freightCreditorSelection !== "supplier" &&
      !linked.freightContext.creditorChoices?.some((a) => String(a.id) === freightCreditorSelection))
  )
    throw new Error(purchaseordereditText("purchaseorderedit.chooseAnEligibleProperties"));
}

function freightPayerChangeFor(linked: LinkedPoEditContext, historical: boolean, form: LinkedEditForm) {
  const { freightCreditorSelection } = form;
  const currentCreditor =
    linked.freightContext?.payer === "supplier" ? "supplier" : String(linked.freightContext?.successorAccountId ?? "");
  const changingFreight = historical && freightCreditorSelection !== "" && freightCreditorSelection !== currentCreditor;
  if (changingFreight) assertEligibleFreightCreditor(linked, form);
  return changingFreight
    ? {
        creditor:
          freightCreditorSelection === "supplier"
            ? { payer: "supplier", accountId: null }
            : { payer: "parent", accountId: Number(freightCreditorSelection) },
        confirmedUnpaidFreight: true,
      }
    : undefined;
}

function assertAdjustmentEvidence(form: LinkedEditForm) {
  if (
    !form.adjustmentConfirmed ||
    form.adjustmentReference.trim().length < 5 ||
    form.adjustmentReason.trim().length < 8
  )
    throw new Error(purchaseordereditText("purchaseorderedit.confirmTheRealSupplier"));
}

/** Only the existing source-side carrier can receive the narrowly authorized amount increase. */
function isAdditionalCarrierFreight(data: PurchaseOrderUpdate, po: PurchaseOrder, linked: LinkedPoEditContext) {
  const before = Number(po.freight ?? 0),
    after = Number(data.freight ?? 0);
  return (
    linked.additionalCarrierFreightAllowed === true &&
    linked.freightContext?.payer === "parent" &&
    linked.freightContext.freightEditable &&
    before > 0 &&
    after > before &&
    chargeFields
      .filter((key) => key !== "freight")
      .every((key) => sameAmount(data[key as keyof PurchaseOrderUpdate], po[key as keyof PurchaseOrder]))
  );
}

/** Validates a linked PO save and returns the linked-trade request body (without its request key). */
export function buildLinkedEditPayload(
  data: PurchaseOrderUpdate,
  po: PurchaseOrder,
  linked: LinkedPoEditContext,
  form: LinkedEditForm
) {
  const { adjustmentReason, adjustmentReference } = form;
  const historical = linked.originKind === "historical-po";
  const added = data.items.filter((item) => item.id === undefined);
  if (added.length) return buildAdditionPayload(data, po, linked, form, added);
  assertProtectedIdentity(data, po, true);
  assertFreightMigrated(data, po, linked, historical);
  const lines = linkedEditLines(data, po, linked, historical);
  if (linked.originKind === "historical-po") assertAdjustmentEvidence(form);
  const charges = linkedEditCharges(data);
  const freightPayerChange = freightPayerChangeFor(linked, historical, form);
  return {
    expectedVersion: linked.version,
    reason: historical ? adjustmentReason.trim() : "Save open linked purchase order changes",
    lines,
    ...(!historical && chargesChanged(data, po) ? { supplierCharges: charges } : {}),
    ...(historical
      ? {
          charges,
          supplierAdjustmentReference: adjustmentReference.trim(),
          documentEvidence: adjustmentReason.trim(),
          confirmedNewSupplierAdjustment: true,
          ...(freightPayerChange ? { freightPayerChange } : {}),
          ...(!freightPayerChange && isAdditionalCarrierFreight(data, po, linked)
            ? { additionalCarrierFreight: true as const }
            : {}),
        }
      : {}),
  };
}

/** The added row is an explicit supplier invoice correction, never a fabricated original row. */
function buildAdditionPayload(
  data: PurchaseOrderUpdate,
  po: PurchaseOrder,
  linked: LinkedPoEditContext,
  form: LinkedEditForm,
  added: LineItem[]
) {
  const item = verifiedAdditionItem(added, linked);
  const originalData = {
    ...data,
    items: data.items.filter((row) => row.id !== undefined),
    documentCharges: po.documentCharges,
  };
  assertProtectedIdentity(originalData, po, false);
  assertAdjustmentEvidence(form);
  const lines = linkedEditLines(originalData, po, linked, false);
  assertOriginalRowsUnchanged(lines, po, linked);
  return {
    expectedVersion: linked.version,
    reason: form.adjustmentReason.trim(),
    lines,
    addition: {
      stockItemId: item.stockItemId,
      quantity: item.quantity,
      rate: item.rate,
      documentCharges: data.documentCharges || "0",
      documentReference: form.adjustmentReference.trim(),
      confirmedSupplierCorrection: true as const,
    },
  };
}

function verifiedAdditionItem(added: LineItem[], linked: LinkedPoEditContext) {
  const item = added[0];
  if (
    added.length !== 1 ||
    !linked.additionAllowed ||
    !linked.editable ||
    linked.originKind !== "excel" ||
    !item.stockItemId ||
    linkedLineAmount(item.quantity, item.rate) === null
  )
    throw new Error(purchaseordereditText("purchaseorderedit.selectAVerifiedReplacement"));
  return { ...item, stockItemId: item.stockItemId };
}
function assertOriginalRowsUnchanged(
  lines: ReturnType<typeof linkedEditLines>,
  po: PurchaseOrder,
  linked: LinkedPoEditContext
) {
  for (const line of lines) {
    const row = linked.rows.find((r) => r.lineLinkId === line.lineLinkId);
    const original = po.items.find((r) => r.id === row?.localLineId);
    if (
      !original ||
      line.replacementStockItemId ||
      !sameAmount(line.quantity, original.quantity) ||
      !sameAmount(line.rate, original.rate)
    )
      throw new Error(purchaseordereditText("purchaseorderedit.everyOriginalLinkedLine"));
  }
}
