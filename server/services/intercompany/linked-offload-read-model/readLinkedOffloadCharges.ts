import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  intercompanyAuditEvents,
  intercompanyReceiptLocalChargeVouchers,
  ledgerAccounts,
  purchaseOrders,
  voucherEntries,
  vouchers,
} from "@shared/schema";
import { db } from "../../../db";
import { sumMoney, toMoney } from "../../../lib/money";
import { bookedLinkedLocalCharges, linkedPoChargeRows, liveLinkedLocalCharges } from "./linkedOffloadChargeDisplay";

type LinkedOffloadChargeInput = {
  receiptId: number;
  companyId: number;
  sourceCompanyId: number;
  tradeId: number;
  destinationPoId: number | null;
  containerId: number;
  containerNumber: string;
  bookedLocalTotal: string;
  localVoucherId: number | null;
  totalBales: string;
  amendedPurchase?: { goodsCredit: string; documentCharges: string };
};

async function readEffectivePurchase(input: LinkedOffloadChargeInput) {
  const { destinationPoId, companyId, containerId } = input;
  const [rawPo] =
    destinationPoId === null
      ? []
      : await db
          .select({
            freight: purchaseOrders.freight,
            surcharge: purchaseOrders.surcharge,
            fumigation: purchaseOrders.fumigation,
            documentCharges: purchaseOrders.documentCharges,
            discount: purchaseOrders.discount,
            otherCharges: purchaseOrders.otherCharges,
            goods: purchaseOrders.itemsTotal,
          })
          .from(purchaseOrders)
          .where(
            and(
              eq(purchaseOrders.id, destinationPoId),
              eq(purchaseOrders.companyId, companyId),
              eq(purchaseOrders.containerId, containerId),
              eq(purchaseOrders.currency, "USD")
            )
          )
          .limit(1);

  return rawPo && input.amendedPurchase
    ? {
        ...rawPo,
        goods: toMoney(rawPo.goods).minus(input.amendedPurchase.goodsCredit).toFixed(2),
        documentCharges: input.amendedPurchase.documentCharges,
      }
    : rawPo;
}

export async function readLinkedOffloadCharges(input: LinkedOffloadChargeInput) {
  const {
    receiptId,
    companyId,
    sourceCompanyId,
    tradeId,
    containerId,
    containerNumber,
    bookedLocalTotal,
    localVoucherId,
    totalBales,
  } = input;
  const po = await readEffectivePurchase(input);
  const imports = linkedPoChargeRows(po);
  const importTotal = sumMoney(imports.map((row) => row.amount));
  const [event] =
    localVoucherId === null
      ? []
      : await db
          .select({
            payload: sql<unknown>`coalesce((select edit.payload from intercompany_audit_events edit
          where edit.event_type='linked-transport-edit' and edit.source_reference=${String(receiptId)}
            and edit.source_company_id=${sourceCompanyId}
            and edit.payload->>'destinationCompanyId'=${String(companyId)}
          order by edit.id desc limit 1),${intercompanyAuditEvents.payload})`,
          })
          .from(intercompanyAuditEvents)
          .where(
            and(
              eq(intercompanyAuditEvents.eventKey, "ic-destination-stock-received:" + receiptId),
              eq(intercompanyAuditEvents.eventType, "intercompany-destination-stock-received"),
              eq(intercompanyAuditEvents.sourceCompanyId, sourceCompanyId)
            )
          )
          .limit(1);
  const data = event?.payload as
    | {
        tradeId?: number;
        destinationCompanyId?: number;
        canonicalContainerId?: number;
        localChargeVoucherId?: number;
        localCharges?: unknown;
      }
    | undefined;
  const booked =
    data?.tradeId === tradeId &&
    data.destinationCompanyId === companyId &&
    data.canonicalContainerId === containerId &&
    data.localChargeVoucherId === localVoucherId
      ? bookedLinkedLocalCharges(data.localCharges, bookedLocalTotal)
      : null;
  const live = await loadLive(localVoucherId, companyId, tradeId, booked, containerNumber);
  const duties = sumMoney((booked ?? []).filter((row) => row.kind === "duties").map((row) => row.amount));
  const transportFees = sumMoney((booked ?? []).filter((row) => row.kind === "transport").map((row) => row.amount));
  const fallback = booked
    ? booked
        .filter((row) => row.kind === "additional")
        .map((row, i) => ({
          id: receiptId * 100 + i,
          chargeType: row.description,
          amount: row.amount,
        }))
    : toMoney(bookedLocalTotal).isZero()
      ? []
      : [
          {
            id: receiptId,
            chargeType: "Local charges at receipt",
            amount: bookedLocalTotal,
          },
        ];
  const total = (live?.total ?? toMoney(bookedLocalTotal)).plus(importTotal);
  const buildLinkedOffloadChargesResult = () => ({
    duties: duties.toFixed(2),
    transportFees: transportFees.toFixed(2),
    totalCharges: bookedLocalTotal,
    containerChargesTotal: importTotal.toFixed(2),
    additionalCostPerBale: total.dividedBy(totalBales).toFixed(2),
    additionalCharges: [...imports, ...(live ? [] : fallback)],
    liveLandedValue:
      po?.goods != null && (live || toMoney(bookedLocalTotal).isZero())
        ? toMoney(po.goods).plus(total).toFixed(2)
        : null,
    liveCharges: live
      ? {
          duties: live.duties.toNumber(),
          officeCharges: 0,
          transportFees: live.transportFees.toNumber(),
          transferCharges: 0,
          additionalCharges: live.total.minus(live.duties).minus(live.transportFees).toNumber(),
          totalOffloadCharges: live.total.toNumber(),
          totalAllCharges: total.toNumber(),
          additionalCostPerBale: total.dividedBy(totalBales).toDecimalPlaces(2).toNumber(),
          hasVouchers: true,
          localRows: live.local.filter((row) => row.kind === "additional"),
        }
      : undefined,
    poCharges: {
      freight: toMoney(po?.freight).toNumber(),
      surcharge: toMoney(po?.surcharge).toNumber(),
      fumigation: toMoney(po?.fumigation).toNumber(),
      documentCharges: toMoney(po?.documentCharges).toNumber(),
      discount: toMoney(po?.discount).toNumber(),
      otherCharges: toMoney(po?.otherCharges).toNumber(),
      total: importTotal.toNumber(),
    },
  });
  return buildLinkedOffloadChargesResult();
}

async function loadLive(
  localVoucherId: number | null,
  companyId: number,
  tradeId: number,
  booked: { kind: "duties" | "transport" | "additional"; amount: string; description: string }[] | null,
  containerNumber: string
) {
  return localVoucherId === null
    ? null
    : await readLiveLocalCharges({
        companyId,
        tradeId,
        voucherId: localVoucherId,
        booked,
        containerNumber,
      });
}

async function readLiveLocalCharges(input: {
  companyId: number;
  tradeId: number;
  voucherId: number;
  booked: ReturnType<typeof bookedLinkedLocalCharges>;
  containerNumber: string;
}) {
  const { companyId, tradeId, voucherId, booked, containerNumber } = input;
  // One Payment per charge; receipts posted before that keep a single Journal.
  const split = await db
    .select({ voucherId: intercompanyReceiptLocalChargeVouchers.voucherId })
    .from(intercompanyReceiptLocalChargeVouchers)
    .where(
      and(
        eq(intercompanyReceiptLocalChargeVouchers.tradeId, tradeId),
        eq(intercompanyReceiptLocalChargeVouchers.destinationCompanyId, companyId),
        eq(
          intercompanyReceiptLocalChargeVouchers.receiptGeneration,
          sql<string>`(SELECT c.receipt_generation FROM public.intercompany_receipt_local_charge_vouchers c WHERE c.voucher_id=${voucherId})`
        )
      )
    )
    .orderBy(intercompanyReceiptLocalChargeVouchers.position);
  const ids = split.length ? split.map((row) => row.voucherId) : [voucherId];
  const headers = await db
    .select({ id: vouchers.id, total: vouchers.totalAmount })
    .from(vouchers)
    .where(
      and(
        inArray(vouchers.id, ids),
        eq(vouchers.companyId, companyId),
        eq(vouchers.voucherType, split.length ? "Payment" : "Journal"),
        eq(vouchers.sourceModule, "INTERCOMPANY_CONTAINER"),
        eq(vouchers.currency, "USD"),
        eq(vouchers.optional, false),
        isNull(vouchers.deletedAt),
        isNull(vouchers.reversalOfVoucherId),
        sql`NOT EXISTS (SELECT 1 FROM vouchers rev WHERE rev.company_id = ${companyId} AND rev.reversal_of_voucher_id = ${vouchers.id}
      AND rev.deleted_at IS NULL AND NOT rev.optional)`
      )
    );
  if (headers.length !== ids.length || headers.some((header) => !header.total)) return null;
  const lines = await db
    .select({
      id: voucherEntries.id,
      code: ledgerAccounts.code,
      narration: voucherEntries.narration,
      debit: voucherEntries.debitAmount,
      credit: voucherEntries.creditAmount,
    })
    .from(voucherEntries)
    .leftJoin(
      ledgerAccounts,
      and(eq(ledgerAccounts.id, voucherEntries.ledgerAccountId), eq(ledgerAccounts.companyId, companyId))
    )
    .where(and(eq(voucherEntries.companyId, companyId), inArray(voucherEntries.voucherId, ids)))
    .orderBy(voucherEntries.id)
    .limit(201);
  return lines.length <= 200
    ? liveLinkedLocalCharges(
        lines,
        booked,
        containerNumber,
        sumMoney(headers.map((header) => header.total ?? "0")).toFixed(2)
      )
    : null;
}
