import { businessDayOf } from "../../lib/dateUtils";
import { toMoney } from "../../lib/money";
import type Decimal from "decimal.js";
import { factoryMixBatches, factoryBales } from "@shared/schema";
import { validateSupplierUsageReportRequest } from "./validateSupplierUsageReportRequest";

type Usage = Extract<Awaited<ReturnType<typeof validateSupplierUsageReportRequest>>, { allMixSources: unknown }>;
type Bale = typeof factoryBales.$inferSelect;
export function groupMaterials({ allMixSources, allContainers }: Usage) {
  const mixBatchIdsByContainer = new Map<number, Set<number>>();
  for (const src of allMixSources) {
    if (src.containerId) {
      const batchIds = mixBatchIdsByContainer.get(src.containerId);
      if (batchIds) batchIds.add(src.mixBatchId);
      else mixBatchIdsByContainer.set(src.containerId, new Set([src.mixBatchId]));
    }
  }

  const supplierGroups = new Map<number, (typeof allContainers)[number][]>();

  for (const container of allContainers) {
    const sid = container.supplierId || 0;
    const group = supplierGroups.get(sid);
    if (group) group.push(container);
    else supplierGroups.set(sid, [container]);
  }
  return { mixBatchIdsByContainer, supplierGroups };
}
export function receivedStock(sRawStock: Usage["relevantRawStock"], { startDate, endDate, timezone }: Usage) {
  const openingReceived: Decimal[] = [];
  const openingUsed: Decimal[] = [];
  const periodPurchased: Decimal[] = [];
  const costsPerKg: Decimal[] = [];

  for (const rs of sRawStock) {
    const rsDate = receivedDate(rs, startDate, timezone);

    const receivedKg = toMoney(rs.receivedKg);
    const usedKg = toMoney(rs.usedKg);
    const usdCostPerKg = toMoney(rs.costPerKgUsd);
    const cpk = usdCostPerKg.isZero() ? toMoney(rs.costPerKg) : usdCostPerKg;

    if (rsDate < startDate) {
      openingReceived.push(receivedKg);
      openingUsed.push(usedKg);
    } else if (rsDate >= startDate && rsDate <= endDate) {
      periodPurchased.push(receivedKg);
    }

    if (cpk.gt(0)) costsPerKg.push(cpk);
  }
  return { openingReceived, openingUsed, periodPurchased, costsPerKg };
}
export function consumedStock(
  { allMixSources, startDate, endDate, timezone }: Usage,
  sContainerIds: number[],
  mixBatchMap: Map<number, typeof factoryMixBatches.$inferSelect>
) {
  const sMixSources = allMixSources.filter((ms) => ms.containerId !== null && sContainerIds.includes(ms.containerId));

  const periodUsed: string[] = [];
  for (const ms of sMixSources) {
    const mb = mixBatchMap.get(ms.mixBatchId);
    if (mb) {
      const mbDate = mb.createdAt ? businessDayOf(mb.createdAt, timezone) : "";
      if (mbDate >= startDate && mbDate <= endDate) {
        periodUsed.push(ms.weightKg || "0");
      }
    }
  }
  return periodUsed;
}
export function producedBales(
  { startDate, endDate, timezone }: Usage,
  sContainerIds: number[],
  mixBatchIdsByContainer: Map<number, Set<number>>,
  allBales: Bale[]
) {
  const sMixBatchIds = new Set<number>();
  for (const cid of sContainerIds) {
    const mbIds = mixBatchIdsByContainer.get(cid);
    if (mbIds) {
      mbIds.forEach((id: number) => sMixBatchIds.add(id));
    }
  }

  const sBales = allBales.filter((b) => b.mixBatchId && sMixBatchIds.has(b.mixBatchId));

  const periodBales = sBales.filter((b) => {
    const bDate = baleDate(b, timezone);
    return bDate >= startDate && bDate <= endDate;
  });
  return periodBales;
}
export function baleDate(b: Bale, timezone: Usage["timezone"]) {
  const bDate = b.finalizedAt
    ? businessDayOf(b.finalizedAt, timezone)
    : b.createdAt
      ? businessDayOf(b.createdAt, timezone)
      : "";
  return bDate;
}

function receivedDate(rs: Usage["relevantRawStock"][number], startDate: string, timezone: Usage["timezone"]) {
  const rsDate = rs.offloadedAt
    ? businessDayOf(rs.offloadedAt, timezone)
    : rs.createdAt
      ? businessDayOf(rs.createdAt, timezone)
      : startDate;
  return rsDate;
}
