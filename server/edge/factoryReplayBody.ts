/** One recorded request made again in the cloud, with the PC's ids replaced by the cloud's. */
import type { Express } from "express";
import type { PoolClient } from "pg";
import { injectRequest, type InjectedResponse } from "../offline/factoryReplay/injectRequest";
import { replaySession, replayUrl, type Phase9FactoryRequestEvent } from "./factoryRequestApplyHelpers";
import { runWithPinnedDbClient } from "../lib/pinnedDbClient";
import { printedBaleNumbers, withBaleNumberSource } from "../services/factory/baleNumbers";
import { translateLocalIds } from "../offline/factoryReplay/factoryRowCanonical";
import { translateBody } from "../offline/requestReplay/requestBodyFile";
import { Phase9ApplyRefusal, readPhase9StagedFile } from "./cloudEventStore.mjs";
import type { Phase9FactoryRequestPayload } from "./factoryRequestEnvelope.mjs";

/** The entry's JSON, or the bytes sent before it. */
async function replayBody(
  client: Pick<PoolClient, "query">,
  siteId: string | undefined,
  p: Phase9FactoryRequestPayload,
  map: ReadonlyMap<number, number>
): Promise<{ body: string | Buffer; headers: Record<string, string> }> {
  if (!p.bodyFile) {
    return { body: JSON.stringify(translateLocalIds(JSON.parse(p.bodyJson) as unknown, map)), headers: {} };
  }
  const bytes = siteId ? await readPhase9StagedFile(client, siteId, p.bodyFile.sha256) : null;
  if (!bytes) throw new Phase9ApplyRefusal("PHASE9_ATTACHMENT_FILE_NOT_STAGED");
  if (bytes.length !== p.bodyFile.size) throw new Phase9ApplyRefusal("PHASE9_ATTACHMENT_FILE_SIZE_MISMATCH");
  const body = await translateBody({ bytes, contentType: p.bodyFile.contentType }, map);
  return { body: body.bytes, headers: { "content-type": body.contentType } };
}

interface Replay {
  siteId: string | undefined;
  map: ReadonlyMap<number, number>;
  app: Express;
}

/**
 * Makes the request again through the live route, on the receipt's transaction,
 * as the person who made it and with the label numbers the PC already printed.
 */
export async function replayRequest(
  client: PoolClient,
  event: Phase9FactoryRequestEvent,
  { siteId, map, app }: Replay
): Promise<InjectedResponse> {
  const p = event.payload;
  const { session, csrfToken } = await replaySession(client, event);
  const { body, headers } = await replayBody(client, siteId, p, map);
  const work = () =>
    injectRequest(app, {
      method: p.method,
      url: replayUrl(p.path, p.query, map),
      headers: { ...p.headers, ...headers, "x-csrf-token": csrfToken },
      body,
      session,
    });
  const replay = () => (p.baleNumbers ? withBaleNumberSource(printedBaleNumbers(p.baleNumbers), work) : work());
  return runWithPinnedDbClient(client, replay, { isolateFailures: true });
}
