import { db } from "../../db";
import { sql, and, eq, asc } from "drizzle-orm";
import {
  assertPhase8Ready,
  resolveRoleAccounts,
  validateFundingAccount,
  validateStockItems,
  validateSupplier,
} from "./spGoldenCoastContainerOffloadValidateFundingAccount";
import { buildGoldenCoastPhase8FundingPosting } from "../accounting/golden-coast-container-offload/goldenCoastContainerOffload";
import { postBalancedVoucherTx } from "../accounting/centralPostingEngine";
import { postingDependencies, type PersistedPostingResult, GoldenCoastPhase8RouteError } from "./spGoldenCoastSupport";
import { spContainers, spContainerLines } from "@shared/schema";
import type {
  GoldenCoastPhase8ContainerInput,
  GoldenCoastPhase8FundingPlan,
} from "../accounting/golden-coast-container-offload/parseGoldenCoastContainerInputTypes";
import type { PostingActor } from "../accounting";

interface CreateSpContainerInput {
  selectedCompany: number;
  containerInput: GoldenCoastPhase8ContainerInput;
  plan: GoldenCoastPhase8FundingPlan;
  actor: PostingActor;
}

export function createSpContainer({ selectedCompany, containerInput, plan, actor }: CreateSpContainerInput) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`golden-coast-phase8:${selectedCompany}`}))`);
    await assertPhase8Ready(tx, selectedCompany);
    const accounts = await resolveRoleAccounts(tx, selectedCompany);
    await validateFundingAccount(tx, selectedCompany, containerInput.fundingAccount);
    await validateStockItems(
      tx,
      selectedCompany,
      containerInput.lines.map((line) => line.stockItemId)
    );
    await validateSupplier(tx, selectedCompany, containerInput.supplierId);

    const postingRequest = buildGoldenCoastPhase8FundingPosting({ container: containerInput, plan, accounts, actor });
    const posted = (await postBalancedVoucherTx(tx, postingRequest, postingDependencies)) as PersistedPostingResult;
    const [existing] = await tx
      .select()
      .from(spContainers)
      .where(
        and(eq(spContainers.companyId, selectedCompany), eq(spContainers.goodsOtwVoucherId, Number(posted.voucher.id)))
      )
      .limit(1);
    if (existing) {
      const lines = await tx
        .select()
        .from(spContainerLines)
        .where(and(eq(spContainerLines.containerId, existing.id), eq(spContainerLines.companyId, selectedCompany)))
        .orderBy(asc(spContainerLines.id));
      return { container: existing, lines, posting: posted, plan, replayed: true };
    }
    if (posted.replayed) {
      throw new GoldenCoastPhase8RouteError(
        "Phase 8 funding replay exists without its container source document",
        "GC_PHASE8_IDEMPOTENCY_CORRUPT",
        409
      );
    }

    const [container] = await tx
      .insert(spContainers)
      .values({
        companyId: selectedCompany,
        supplierId: containerInput.supplierId,
        supplierName: containerInput.supplierName,
        containerNumber: containerInput.containerNumber,
        invoiceNumber: containerInput.invoiceNumber,
        invoiceDate: containerInput.invoiceDate,
        invoiceTotalUsd: plan.goodsCostUsd,
        discountPct: "0",
        freightEstimateUsd: "0",
        status: "open",
        goodsOtwVoucherId: Number(posted.voucher.id),
        notes: containerInput.notes,
      })
      .returning();
    const lines = await tx
      .insert(spContainerLines)
      .values(
        containerInput.lines.map((line) => ({
          containerId: container.id,
          companyId: selectedCompany,
          articleCode: line.articleCode,
          description: line.description,
          qty: line.qty,
          unitRateUsd: line.unitRateUsd,
          stockItemId: line.stockItemId,
        }))
      )
      .returning();
    return { container, lines, posting: posted, plan, replayed: false };
  });
}
