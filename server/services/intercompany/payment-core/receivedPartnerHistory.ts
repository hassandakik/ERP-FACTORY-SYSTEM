/** A legacy PO status can remain Open after a verified physical receipt. Only
 * immutable, separately owned partner history is exempt from the OTW hold;
 * missing or contradictory evidence must still block supplier retention. */
type PartnerPo = {
  id: number;
  companyId: number;
  supplierId: number;
  containerId: number;
};
type PartnerContainer = {
  id: number;
  companyId: number;
  supplierId: number;
  status: string;
  deleted: boolean;
  offloadDate: string | Date | null;
};
type PartnerReceipt = {
  containerId: number;
  optional: boolean | null;
  offloadedAt: string | Date | null;
};

function calendarDay(value: string | Date | null): string | null {
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : null;
  }
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(?:$|T| )/.test(value)) return null;
  const day = value.slice(0, 10);
  const date = new Date(day + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day ? day : null;
}

export function unresolvedRetainedPartnerPoIds(input: {
  sourceSupplierId: number;
  partnerCompanyId: number;
  asOf: string;
  outstandingContainerIds: ReadonlySet<number>;
  pos: readonly PartnerPo[];
  physical: readonly PartnerContainer[];
  receipts: readonly PartnerReceipt[];
}): number[] {
  const asOf = calendarDay(input.asOf);
  return input.pos.filter((po) => {
    if (po.supplierId !== input.sourceSupplierId) return false;
    if (!asOf || po.companyId !== input.partnerCompanyId || input.outstandingContainerIds.has(po.containerId)) return true;
    const physical = input.physical.filter((c) => c.id === po.containerId);
    const receipts = input.receipts.filter((r) => r.containerId === po.containerId);
    if (physical.length !== 1 || receipts.length !== 1 || input.pos.filter((p) => p.containerId === po.containerId).length !== 1) return true;
    const [container] = physical;
    const [receipt] = receipts;
    const offloadDay = calendarDay(container.offloadDate);
    const receiptDay = calendarDay(receipt.offloadedAt);
    return container.companyId !== input.partnerCompanyId || container.supplierId !== po.supplierId ||
      container.deleted || container.status !== "OFFLOADED" || receipt.optional !== false ||
      !offloadDay || !receiptDay || offloadDay > asOf || receiptDay > offloadDay;
  }).map((po) => po.id).sort((a, b) => a - b);
}
