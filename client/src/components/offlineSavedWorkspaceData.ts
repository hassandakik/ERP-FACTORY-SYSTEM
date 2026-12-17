// Extracted from ./OfflineSavedWorkspace.tsx
import { db, type OfflineColdStartTicket, type OfflineReadGrant, type OfflineReadSnapshot } from "@/lib/db";
import { getOfflineReadGrant } from "@/lib/offline/offlineReadCacheFindColdStartTicket";
import { openColdStartTicket, parseVerifiedIdentityResponses } from "@/lib/offline/saveVerifiedOfflineReadBatchHelpers";
import { openOfflineVaultBody, OFFLINE_VAULT_SCHEME } from "@/lib/offline/secureSnapshotVault";
import { API } from "@/lib/api/endpoints";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";

type SavedRead = SavedStockQueryRead;
/** Session-shaping reads that are saved for verification but never shown as records. */
const IDENTITY_ONLY_READS: readonly string[] = [API.companySettings.current.path, API.user.myErpPages.path];
/** An unlocked, verified company: its decrypted saved reads and when access ends. */
export type OfflineWorkspace = { ticket: OfflineColdStartTicket; name: string; reads: SavedRead[]; expiresAt: number };

/** Prepared companies on this device whose ticket and read grant are still valid. */
export async function availableTickets() {
  const now = Date.now();
  const result: OfflineColdStartTicket[] = [];
  for (const ticket of await db.offlineColdStartTickets.orderBy("verifiedAt").reverse().toArray()) {
    const grant = await getOfflineReadGrant(ticket);
    if (
      ticket.verifiedAt <= now &&
      ticket.expiresAt > now &&
      ticket.expiresAt - ticket.verifiedAt <= 86400000 &&
      grant?.status === "ready" &&
      grant.protection === OFFLINE_VAULT_SCHEME &&
      grant.vaultSalt === ticket.vaultSalt &&
      grant.expiresAt > now
    )
      result.push(ticket);
  }
  return result;
}

type OpenedTicket = NonNullable<Awaited<ReturnType<typeof openColdStartTicket>>>;
type Assignments = OpenedTicket["identity"][typeof API.user.companies.path];

/** True when the sealed identity still names the ticket's active, assigned user and selected company. */
function identityMatchesTicket(identity: OpenedTicket["identity"], ticket: OfflineColdStartTicket) {
  const facts = parseVerifiedIdentityResponses(
    identity[API.auth.me.path],
    identity[API.auth.sessionCompany.path],
    identity[API.user.companies.path],
    ticket.companyId
  );
  return facts.userActive && facts.assigned && facts.userId === ticket.userId && facts.selectedId === ticket.companyId;
}

/** True when the read grant is ready, vault-protected, sealed with this vault and unexpired. */
function grantOpensVault(grant: OfflineReadGrant | null, opened: OpenedTicket): grant is OfflineReadGrant {
  return (
    !!grant &&
    grant.protection === OFFLINE_VAULT_SCHEME &&
    grant.status === "ready" &&
    grant.vaultSalt === opened.vault.salt &&
    grant.expiresAt > Date.now()
  );
}

/** True when a saved row belongs to the ticket's actor and lies inside the grant's validity window. */
function rowInScope(row: OfflineReadSnapshot, ticket: OfflineColdStartTicket, grant: OfflineReadGrant) {
  return (
    row.companyId === ticket.companyId &&
    row.userId === ticket.userId &&
    row.expiresAt > Date.now() &&
    row.expiresAt <= grant.expiresAt &&
    row.cachedAt <= Date.now()
  );
}

/** Decodes a saved `page:v1:` envelope, or null when its representation is malformed. */
function pageRead(plain: string, row: OfflineReadSnapshot): SavedRead | null {
  const envelope = JSON.parse(plain);
  const representation = JSON.parse(envelope.representation);
  if (
    typeof representation[0] !== "string" ||
    typeof representation[1] !== "string" ||
    typeof envelope.body !== "string"
  )
    return null;
  return {
    page: representation[0],
    label: representation[1],
    variants: representation[2],
    body: envelope.body,
    cachedAt: row.cachedAt,
    expiresAt: row.expiresAt,
  };
}

/** True when a raw API row was captured with this grant and is not an identity-only read. */
function rawReadShown(row: OfflineReadSnapshot, grant: OfflineReadGrant) {
  return (
    row.cachedAt === grant.preparedAt && row.expiresAt === grant.expiresAt && !IDENTITY_ONLY_READS.includes(row.url)
  );
}

/** Decrypts one in-scope saved row into a displayable read, or null when it is not shown. */
async function savedRead(row: OfflineReadSnapshot, opened: OpenedTicket, grant: OfflineReadGrant) {
  try {
    const plain = await openOfflineVaultBody(row.body, opened.vault, row);
    if (row.key.startsWith("page:v1:")) return pageRead(plain, row);
    if (rawReadShown(row, grant))
      return { label: row.url, body: plain, cachedAt: row.cachedAt, expiresAt: row.expiresAt };
  } catch {
    /* Invalid or old-key rows are not displayed. */
  }
  return null;
}

/** Decrypts the actor's saved rows that the grant still covers. */
async function savedReads(ticket: OfflineColdStartTicket, opened: OpenedTicket, grant: OfflineReadGrant) {
  const rows = await db.offlineReadSnapshots
    .where("[companyId+userId]")
    .equals([ticket.companyId, ticket.userId])
    .toArray();
  const reads: SavedRead[] = [];
  for (const row of rows) {
    if (!rowInScope(row, ticket, grant)) continue;
    const read = await savedRead(row, opened, grant);
    if (read) reads.push(read);
  }
  return reads;
}

/** True when neither the grant nor the ticket was replaced or expired while the reads were opened. */
async function ticketStillCurrent(ticket: OfflineColdStartTicket, grant: OfflineReadGrant) {
  const latest = await getOfflineReadGrant(ticket);
  const currentTicket = await db.offlineColdStartTickets.get(ticket.key);
  return (
    !!latest &&
    latest.preparedAt === grant.preparedAt &&
    latest.vaultSalt === grant.vaultSalt &&
    currentTicket?.sealed === ticket.sealed &&
    ticket.expiresAt > Date.now()
  );
}

/** The verified company name from the sealed assignments, falling back to its id. */
function companyName(assignments: Assignments, ticket: OfflineColdStartTicket) {
  const membership = Array.isArray(assignments)
    ? assignments.find((x) => x && Number(x.companyId) === ticket.companyId)
    : null;
  return String(membership?.companyName ?? "Company " + ticket.companyId);
}

/** Opens one prepared company with its passphrase, re-checking identity, grant and ticket around the reads. */
export async function openWorkspace(
  ticket: OfflineColdStartTicket,
  passphrase: string
): Promise<OfflineWorkspace | null> {
  const opened = await openColdStartTicket(passphrase, ticket);
  if (!opened || !identityMatchesTicket(opened.identity, ticket)) return null;
  const grant = await getOfflineReadGrant(ticket);
  if (!grantOpensVault(grant, opened)) return null;
  const reads = await savedReads(ticket, opened, grant);
  if (!(await ticketStillCurrent(ticket, grant))) return null;
  return {
    ticket,
    name: companyName(opened.identity[API.user.companies.path], ticket),
    reads,
    expiresAt: Math.min(ticket.expiresAt, grant.expiresAt),
  };
}
