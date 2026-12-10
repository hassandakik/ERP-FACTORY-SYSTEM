import { and, eq, isNull, sql } from "drizzle-orm";
import {
  intercompanyAuditEvents,
  ledgerAccounts,
  purchaseOrders,
  voucherEntries,
  vouchers,
} from "@shared/schema";
import { db } from "../../../db";
import { sumMoney, toMoney } from "../../../lib/money";
import {
  bookedLinkedLocalCharges,
  linkedPoChargeRows,
  liveLinkedLocalCharges,
} from "./linkedOffloadChargeDisplay";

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
};

export async function readLinkedOffloadCharges(
  input: LinkedOffloadChargeInput,
) {
  const {
    receiptId,
    companyId,
    sourceCompanyId,
    tradeId,
    destinationPoId,
    containerId,
    containerNumber,
    bookedLocalTotal,
    localVoucherId,
    totalBales,
  } = input;
  const [po] =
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
              eq(purchaseOrders.currency, "USD"),
            ),
          )
          .limit(1);

  const imports = linkedPoChargeRows(po);
  const importTotal = sumMoney(imports.map((row) => row.amount));
  const [event] =
    localVoucherId === null
      ? []
      : await db
          .select({ payload: intercompanyAuditEvents.payload })
          .from(intercompanyAuditEvents)
          .where(
            and(
              eq(
                intercompanyAuditEvents.eventKey,
                "ic-destination-stock-received:" + receiptId,
              ),
              eq(
                intercompanyAuditEvents.eventType,
                "intercompany-destination-stock-received",
              ),
              eq(intercompanyAuditEvents.sourceCompanyId, sourceCompanyId),
            ),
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

  const live =
    localVoucherId === null
      ? null
      : await readLiveLocalCharges({
          companyId,
          voucherId: localVoucherId,
          booked,
          containerNumber,
        });
  const duties = sumMoney(
    (booked ?? [])
      .filter((row) => row.kind === "duties")
      .map((row) => row.amount),
  );
  const transportFees = sumMoney(
    (booked ?? [])
      .filter((row) => row.kind === "transport")
      .map((row) => row.amount),
  );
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
  return {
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
          additionalCharges: live.total
            .minus(live.duties)
            .minus(live.transportFees)
            .toNumber(),
          totalOffloadCharges: live.total.toNumber(),
          totalAllCharges: total.toNumber(),
          additionalCostPerBale: total
            .dividedBy(totalBales)
            .toDecimalPlaces(2)
            .toNumber(),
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
  };
}

async function readLiveLocalCharges(input: {
  companyId: number;
  voucherId: number;
  booked: ReturnType<typeof bookedLinkedLocalCharges>;
  containerNumber: string;
}) {
  const { companyId, voucherId, booked, containerNumber } = input;
  const [header] = await db
    .select({ total: vouchers.totalAmount })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.id, voucherId),
        eq(vouchers.companyId, companyId),
        eq(vouchers.voucherType, "Journal"),
        eq(vouchers.sourceModule, "INTERCOMPANY_CONTAINER"),
        eq(vouchers.currency, "USD"),
        eq(vouchers.optional, false),
        isNull(vouchers.deletedAt),
        isNull(vouchers.reversalOfVoucherId),
        sql`NOT EXISTS (SELECT 1 FROM vouchers rev WHERE rev.company_id = ${companyId} AND rev.reversal_of_voucher_id = ${voucherId}
      AND rev.deleted_at IS NULL AND NOT rev.optional)`,
      ),
    )
    .limit(1);
  if (!header?.total) return null;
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
      and(
        eq(ledgerAccounts.id, voucherEntries.ledgerAccountId),
        eq(ledgerAccounts.companyId, companyId),
      ),
    )
    .where(
      and(
        eq(voucherEntries.companyId, companyId),
        eq(voucherEntries.voucherId, voucherId),
      ),
    )
    .orderBy(voucherEntries.id)
    .limit(201);
  return lines.length <= 200
    ? liveLinkedLocalCharges(lines, booked, containerNumber, header.total)
    : null;
}
