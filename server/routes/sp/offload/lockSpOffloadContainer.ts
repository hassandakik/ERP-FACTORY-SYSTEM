// Extracted from ./spOffloadRoutes.ts
import { eq, and } from "drizzle-orm";
import { spContainers, spContainerLines } from "@shared/schema";
import { spContainerInvoiceChargeLines } from "@shared/spContainerInvoiceCharges";
import type { DbTransaction } from "../../../db";
import type { readSpOffloadRequest } from "./readSpOffloadRequest";
import type { SpOffloadChargeLine } from "../../../services/sp/offload/spOffloadTypes";

export class SpOffloadRouteError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string
  ) {
    super(message);
    this.name = "SpOffloadRouteError";
  }
}

export async function lockSpOffloadContainer(
  {
    parsedContainerId,
    companyId,
    requestedCharges,
  }: Pick<
    Extract<Awaited<ReturnType<typeof readSpOffloadRequest>>, { done: false }>,
    "parsedContainerId" | "companyId" | "requestedCharges"
  >,
  tx: DbTransaction
) {
  // Serialize every lifecycle mutation on the container row. The pre-transaction
  // status check used here previously allowed two simultaneous requests to both
  // observe "open" and double-post vouchers, stock and prepaid usage.
  const [container] = await tx
    .select()
    .from(spContainers)
    .where(and(eq(spContainers.id, parsedContainerId), eq(spContainers.companyId, companyId)))
    .limit(1)
    .for("update");

  if (!container) {
    throw new SpOffloadRouteError("Container not found", 404, "SP_OFFLOAD_NOT_FOUND");
  }
  if (container.status !== "open") {
    throw new SpOffloadRouteError("Container is already offloaded", 409, "SP_OFFLOAD_ALREADY_DONE");
  }

  // Read the posting inputs only after the lifecycle lock is held, so an edit
  // that commits first is included and an edit that arrives later must wait.
  const containerLines = await tx
    .select()
    .from(spContainerLines)
    .where(and(eq(spContainerLines.containerId, container.id), eq(spContainerLines.companyId, companyId)));

  if (containerLines.length === 0) {
    throw new SpOffloadRouteError("Container has no lines", 400, "SP_OFFLOAD_EMPTY");
  }

  // Freight, surcharge, fumigation and document charges stated on the container
  // invoice (PO Import Excel or typed in) are landed cost of this offload,
  // credited to SP Cost Clearing like the base goods cost: base + invoice
  // charges = the invoice total that Goods OTW was posted for.
  const containerInvoiceCharges: SpOffloadChargeLine[] = spContainerInvoiceChargeLines(container).map((line) => ({
    chargeType: line.chargeType,
    description: line.description,
    amountUsd: line.amountUsd,
  }));
  const charges: SpOffloadChargeLine[] = [...containerInvoiceCharges, ...requestedCharges];
  return { container, containerLines, charges };
}
