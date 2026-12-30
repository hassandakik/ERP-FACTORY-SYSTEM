// Full offline mode: the bytes that belong to an entry (a file uploaded
// offline, or an import's spreadsheet) go to the cloud before the entry itself.

import { createHash } from "node:crypto";
import { PcSyncAgentError } from "./syncAgent.mjs";

const ATTACHMENT_KIND = "attachment.file.v1";

/** The bytes an entry needs in the cloud first, or null when it needs none. */
async function bytesOf(local, op) {
  const { envelope } = op;
  if (envelope?.kind === ATTACHMENT_KIND) {
    const { rows } = await local.query("SELECT file_data FROM stored_files WHERE id = $1", [envelope.localFileId]);
    const data = rows[0]?.file_data;
    return {
      content: typeof data === "string" ? Buffer.from(data, "base64") : null,
      sha256: envelope.sha256,
      size: envelope.fileSize,
    };
  }
  if (!envelope?.bodyFile) return null;
  const { rows } = await local.query("SELECT content FROM pc_local.request_files WHERE operation_id = $1::uuid", [
    op.operation_id,
  ]);
  return { content: rows[0]?.content ?? null, sha256: envelope.bodyFile.sha256, size: envelope.bodyFile.size };
}

/**
 * Sends an entry's bytes. Returns null once the cloud has them (or none are
 * needed), or the code to refuse the entry with when they are gone or no longer
 * match its record.
 */
export async function sendEntryBytes(local, cloud, deviceId, op) {
  const file = await bytesOf(local, op);
  if (!file) return null;
  if (!file.content) return "PC_SYNC_FILE_MISSING";
  const digest = createHash("sha256").update(file.content).digest("hex");
  if (file.content.length !== file.size || digest !== file.sha256) return "PC_SYNC_FILE_CHANGED";
  const res = await cloud.postBytes("/api/offline/pc-sync/files", file.content, {
    "x-pc-sync-device-id": deviceId,
    "x-file-sha256": file.sha256,
  });
  if (res.status === 200) return null;
  if (res.status === 401) throw new PcSyncAgentError("PC_SYNC_LOGIN_EXPIRED", { status: 401 });
  if (res.status === 413 || res.status === 422) return res.body?.code ?? "OFFLINE_PC_SYNC_FILE_INVALID";
  throw new PcSyncAgentError(res.body?.code || "PC_SYNC_DELIVERY_FAILED", { status: res.status });
}

/** The kept bytes of entries that are finished are no longer needed. */
export async function dropDeliveredBytes(local) {
  await local.query(
    `DELETE FROM pc_local.request_files f USING pc_local.outbox o
      WHERE o.operation_id = f.operation_id AND o.status IN ('applied', 'refused')`
  );
}
