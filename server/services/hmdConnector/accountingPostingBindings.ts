import type { AccountingBinding, AccountingPlan } from "../../../../hmd-system-connector/src/accounting/index.mjs";
import type { Actor, Json } from "../../../../hmd-system-connector/src/security/index.mjs";
import {
  applyPosting,
  authorizeAccountingMutation,
  planPostingDetailed,
  type CashRequest,
  type ConnectorActor,
  type JournalRequest,
  type PostingEffect,
  type PostingKey,
  type PostingRequest,
} from "./accountingMutationSupport";

function postingBinding(input: { erpCommit: string }, key: PostingKey): AccountingBinding<unknown> {
  return Object.freeze({
    key,
    reviewId: `erp-accounting-${key.replaceAll("_", "-")}-${input.erpCommit.slice(0, 12)}`,
    authorize: (context: unknown, actor: Actor, companyId: number) =>
      authorizeAccountingMutation(context, actor as ConnectorActor, companyId),
    async plan(context: unknown, actor: Actor, companyId: number, request: Json) {
      const planned = await planPostingDetailed(
        context,
        actor as ConnectorActor,
        companyId,
        key,
        request as JournalRequest | CashRequest
      );
      return planned.status === "ready" ? { status: planned.status, effect: planned.effect } : planned;
    },
    applyTx(context: unknown, actor: Actor, companyId: number, plan: AccountingPlan, idempotencyKey: string) {
      return applyPosting(
        context,
        actor as ConnectorActor,
        companyId,
        key,
        plan as unknown as { request: PostingRequest; effect: PostingEffect },
        idempotencyKey
      );
    },
  });
}

export function createHmdAccountingPostingBindings(input: {
  erpCommit: string;
}): readonly AccountingBinding<unknown>[] {
  if (!/^[a-f0-9]{40}$/.test(input.erpCommit)) throw new Error("Invalid HMD ERP revision");
  return (["journal_post", "receipt_post", "payment_post"] as const).map((key) => postingBinding(input, key));
}
