/**
 * The SP access gate (server/routes/sp/spAccessControl.ts) treats a container
 * cancel as a sensitive action: it demands this exact confirmation phrase, a
 * reason and an idempotency key. The dialog itself is the user's confirmation,
 * so the phrase is sent on their behalf; each attempt gets a fresh key.
 */
export const SP_CONTAINER_CANCEL_CONFIRMATION = "CANCEL SP CONTAINER";

export function buildSpContainerCancelBody(reason: string) {
  const uuid = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : null;
  const idempotencyKey = `sp-container-cancel:${uuid ?? `${Date.now()}:${Math.random().toString(36).slice(2)}`}`;
  return {
    confirmation: SP_CONTAINER_CANCEL_CONFIRMATION,
    reason: reason.trim(),
    idempotencyKey,
    clientRequestId: idempotencyKey,
  };
}
