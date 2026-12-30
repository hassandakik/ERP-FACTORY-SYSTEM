/**
 * Full offline mode (Phase D4): cloud apply handler for
 * `credit-note.create.v1`, a Credit or Debit Note created offline on a PC. The
 * note is created once, through the live route's service (createCreditNoteTx:
 * gapless number, cash and inventory lines, stock movements, revaluation,
 * variance, audit) on the receipt's transaction. A refusal by that service
 * (e.g. a location of another company, a rate the Kwacha policy refuses) is
 * held for an Admin or Developer and can only be rejected.
 */
import type { PoolClient } from "pg";
import { getErrorMessage } from "../lib/httpHandlers";
import { createCreditNoteTx } from "../services/inventory/credit-note-create/creditNoteCreate";
import { Phase9EventConflict } from "./cloudEventStore.mjs";
import type { Phase9CreditNoteCreatePayload } from "./creditNoteEnvelope.mjs";
import { clientTransaction } from "../lib/clientTransaction";
import { authorizeBackOfficeActor as authorize } from "./writingActor";

type Queryable = Pick<PoolClient, "query">;

export interface Phase9CreditNoteEvent {
  sequence: string;
  operationId: string;
  companyId: number;
  actorUserId: string;
  kind: string;
  localRef: number;
  payload: Phase9CreditNoteCreatePayload;
  payloadSha256: string;
}

interface Result {
  outcome: "cloud-applied" | "already-present";
  cloudRef: number;
  businessDate: string;
}

async function apply(client: Queryable, event: Phase9CreditNoteEvent): Promise<Result> {
  const p = event.payload;
  const tx = clientTransaction(client as PoolClient);
  let createdId: number;
  try {
    const created = await createCreditNoteTx(tx, event.companyId, p.note, {
      userId: event.actorUserId,
      username: p.actorUsername,
    });
    createdId = created.id;
  } catch (error) {
    const sqlState = (error as { code?: unknown } | null)?.code;
    if (typeof sqlState === "string" && /^[0-9A-Z]{5}$/.test(sqlState)) throw error;
    if (!(error instanceof Error)) throw error;
    throw new Phase9EventConflict("PHASE9_CREDIT_NOTE_REFUSED", { message: getErrorMessage(error) });
  }
  return { outcome: "cloud-applied", cloudRef: createdId, businessDate: p.note.voucherDate };
}

/** Read back: the note's voucher exists, of its type, in this company. */
async function verify(client: Queryable, event: Phase9CreditNoteEvent, result: Result): Promise<boolean> {
  const found = await client.query(
    "SELECT 1 FROM vouchers WHERE id = $1 AND company_id = $2 AND voucher_type = $3 AND deleted_at IS NULL",
    [result.cloudRef, event.companyId, event.payload.note.noteType]
  );
  return found.rows.length === 1;
}

export const phase9CreditNoteApplyHandler = Object.freeze({ authorize, apply, verify });
