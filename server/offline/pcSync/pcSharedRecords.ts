/**
 * Full offline mode, office main PC: records one person made offline, named by
 * another person's later entry (or by a recorded request).
 *
 * The cloud files most creates per delivery device, and each person on a PC has
 * their own. So every record a PC creates is also filed under the PC's shared
 * record key (`row:<table>` in factory_edge_pc_record_map), and an entry naming
 * a record its own device never made is read through that.
 */
import type { PoolClient } from "pg";
import { recordPhase9PcRecordMapping } from "../../edge/pcRecordMap.mjs";
import { PHASE9_ATTACHMENT_KIND } from "../../edge/attachmentEnvelope.mjs";
import { PHASE9_CREDIT_NOTE_CREATE_KIND } from "../../edge/creditNoteEnvelope.mjs";
import { PHASE9_FACTORY_REQUEST_KIND } from "../../edge/factoryRequestEnvelope.mjs";
import { PHASE9_JOURNAL_KIND } from "../../edge/journalEnvelope.mjs";
import { PHASE9_PAYMENT_KIND } from "../../edge/paymentEnvelope.mjs";
import { PHASE9_STOCK_TRANSFER_KIND } from "../../edge/stockEnvelope.mjs";
import { PHASE9_STOCK_ITEM_CREATE_KIND } from "../../edge/stockItemLifecycleEnvelope.mjs";

type Queryable = Pick<PoolClient, "query">;

/** The table of the record each create makes, when its local reference is that record's own id. */
const CREATED_TABLE: Readonly<Record<string, string>> = Object.freeze({
  [PHASE9_PAYMENT_KIND]: "vouchers",
  [PHASE9_JOURNAL_KIND]: "vouchers",
  [PHASE9_CREDIT_NOTE_CREATE_KIND]: "vouchers",
  [PHASE9_STOCK_ITEM_CREATE_KIND]: "stock_items",
  [PHASE9_STOCK_TRANSFER_KIND]: "stock_transfers",
  [PHASE9_ATTACHMENT_KIND]: "stored_files",
});

/** What a reference to a record made offline names, and how the same record is named by its cloud id. */
const REFERENCES = Object.freeze({
  localVoucherId: { table: "vouchers", cloudField: "voucherId" },
  localTransferId: { table: "stock_transfers", cloudField: "transferId" },
  localFileId: { table: "stored_files", cloudField: "fileId" },
});
type LocalField = keyof typeof REFERENCES;

/** References that belong to no record (pc_local.local_ref_seq) start here. */
const SYNTHETIC_REF_BASE = 1_900_000_000;
const LOCAL_ID_BASE = 1_000_000_000;
const isRecordId = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) >= LOCAL_ID_BASE && Number(value) < SYNTHETIC_REF_BASE;

interface Delivery {
  /** False for a browser's own entries: nothing is shared then. */
  pcRoute: boolean;
  recordSite: string;
  deviceId: string;
}
interface PcEvent {
  kind: string;
  companyId: number;
  localRef: number;
  operationId: string;
  payload: unknown;
}

/** Files the record this entry created for everyone on the PC. */
export async function shareCreatedRecord(
  client: Queryable,
  { pcRoute, recordSite }: Delivery,
  event: PcEvent,
  cloudId: number
): Promise<void> {
  const table = CREATED_TABLE[event.kind];
  if (!pcRoute || !table || !isRecordId(event.localRef)) return;
  await recordPhase9PcRecordMapping(client, {
    siteId: recordSite,
    recordType: `row:${table}`,
    localId: event.localRef,
    cloudId,
    companyId: event.companyId,
    operationId: event.operationId,
  });
}

/** The cloud id another person's entry on this PC gave a local record; null when it was this device's own or is unknown. */
async function sharedId(client: Queryable, delivery: Delivery, companyId: number, table: string, localId: number) {
  const { rows } = await client.query(
    `SELECT m.cloud_id FROM factory_edge_pc_record_map m
      WHERE m.site_id = $1::uuid AND m.company_id = $2 AND m.record_type = $3 AND m.local_id = $4
        AND NOT EXISTS (SELECT 1 FROM factory_edge_applied_events e
                         WHERE e.operation_id = m.operation_id AND e.site_id = $5::uuid)`,
    [delivery.recordSite, companyId, `row:${table}`, localId, delivery.deviceId]
  );
  return rows.length ? Number(rows[0].cloud_id) : null;
}

function localReference(value: Record<string, unknown>): { field: LocalField; localId: number } | null {
  if (value.origin !== "lan") return null;
  for (const field of Object.keys(REFERENCES) as LocalField[]) {
    const localId = value[field];
    if (isRecordId(localId)) return { field, localId };
  }
  return null;
}

/** Reads an entry's payload, naming what `sharedId` knows by its cloud id. */
async function nameIn(
  value: unknown,
  key: string,
  find: (table: string, localId: number) => Promise<number | null>
): Promise<unknown> {
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (const entry of value) out.push(await nameIn(entry, "", find));
    return out;
  }
  if (value && typeof value === "object") return nameInObject(value as Record<string, unknown>, find);
  if (key === "stockItemId" && isRecordId(value)) return (await find("stock_items", value)) ?? value;
  return value;
}

async function nameInObject(
  value: Record<string, unknown>,
  find: (table: string, localId: number) => Promise<number | null>
): Promise<unknown> {
  const named = localReference(value);
  if (named) {
    const { table, cloudField } = REFERENCES[named.field];
    const cloudId = await find(table, named.localId);
    return cloudId === null ? value : { origin: "cloud", [cloudField]: cloudId };
  }
  const out: Record<string, unknown> = {};
  for (const [name, entry] of Object.entries(value)) out[name] = await nameIn(entry, name, find);
  return out;
}

/**
 * The entry with every record another person on the PC made named by its cloud
 * id. A recorded request names its records itself (localRefs).
 */
export async function nameSharedRecords<T extends PcEvent>(
  client: Queryable,
  delivery: Delivery,
  event: T
): Promise<T> {
  if (!delivery.pcRoute || event.kind === PHASE9_FACTORY_REQUEST_KIND) return event;
  const find = (table: string, localId: number) => sharedId(client, delivery, event.companyId, table, localId);
  return { ...event, payload: await nameIn(event.payload, "", find) };
}
