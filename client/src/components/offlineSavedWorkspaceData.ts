/** Opens prepared offline companies: lists the sealed cold-start tickets and decrypts one company's saved reads. */
import { db, type OfflineColdStartTicket, type OfflineReadSnapshot } from "@/lib/db";
import { getOfflineReadGrant } from "@/lib/offline/offlineReadCacheFindColdStartTicket";
import { openColdStartTicket, parseVerifiedIdentityResponses } from "@/lib/offline/saveVerifiedOfflineReadBatchHelpers";
import { openOfflineVaultBody, OFFLINE_VAULT_SCHEME } from "@/lib/offline/secureSnapshotVault";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { offlineApi } from "@/lib/api/offlineEndpoints";

export type SavedRead = SavedStockQueryRead;
export type Workspace = { ticket: OfflineColdStartTicket; name: string; reads: SavedRead[]; expiresAt: number };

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
type ReadGrant = NonNullable<Awaited<ReturnType<typeof getOfflineReadGrant>>>;
type SnapshotRow = OfflineReadSnapshot;

/** The sealed identity still names this ticket's active, assigned user and company. */
function identityMatches(identity: OpenedTicket["identity"], ticket: OfflineColdStartTicket): boolean {
  const facts = parseVerifiedIdentityResponses(
    identity[offlineApi.authMe],
    identity[offlineApi.sessionCompany],
    identity[offlineApi.userCompanies],
    ticket.companyId
  );
  return facts.userActive && facts.assigned && facts.userId === ticket.userId && facts.selectedId === ticket.companyId;
}

function grantReady(grant: ReadGrant | null | undefined, opened: OpenedTicket): grant is ReadGrant {
  return (
    !!grant &&
    grant.protection === OFFLINE_VAULT_SCHEME &&
    grant.status === "ready" &&
    grant.vaultSalt === opened.vault.salt &&
    grant.expiresAt > Date.now()
  );
}

function rowInScope(row: SnapshotRow, ticket: OfflineColdStartTicket, grant: ReadGrant): boolean {
  return (
    row.companyId === ticket.companyId &&
    row.userId === ticket.userId &&
    row.expiresAt > Date.now() &&
    row.expiresAt <= grant.expiresAt &&
    row.cachedAt <= Date.now()
  );
}

/** A saved screen read ("page:v1:" rows), or null when its envelope is not one. */
function pageRead(plain: string, row: SnapshotRow): SavedRead | null {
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

/** A prepared directory read from this grant's preparation; settings and page access are not shown. */
function preparedRead(plain: string, row: SnapshotRow, grant: ReadGrant): SavedRead | null {
  const shown =
    row.cachedAt === grant.preparedAt &&
    row.expiresAt === grant.expiresAt &&
    row.url !== offlineApi.companySettings &&
    row.url !== offlineApi.myErpPages;
  return shown ? { label: row.url, body: plain, cachedAt: row.cachedAt, expiresAt: row.expiresAt } : null;
}

async function openRead(row: SnapshotRow, opened: OpenedTicket, grant: ReadGrant): Promise<SavedRead | null> {
  try {
    const plain = await openOfflineVaultBody(row.body, opened.vault, row);
    return row.key.startsWith("page:v1:") ? pageRead(plain, row) : preparedRead(plain, row, grant);
  } catch {
    /* Invalid or old-key rows are not displayed. */
    return null;
  }
}

/** Nothing about the grant or the sealed ticket changed while the reads were opened. */
async function stillCurrent(ticket: OfflineColdStartTicket, grant: ReadGrant): Promise<boolean> {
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

export async function openWorkspace(ticket: OfflineColdStartTicket, passphrase: string): Promise<Workspace | null> {
  const opened = await openColdStartTicket(passphrase, ticket);
  if (!opened || !identityMatches(opened.identity, ticket)) return null;
  const grant = await getOfflineReadGrant(ticket);
  if (!grantReady(grant, opened)) return null;
  const rows = await db.offlineReadSnapshots
    .where("[companyId+userId]")
    .equals([ticket.companyId, ticket.userId])
    .toArray();
  const reads: SavedRead[] = [];
  for (const row of rows) {
    if (!rowInScope(row, ticket, grant)) continue;
    const read = await openRead(row, opened, grant);
    if (read) reads.push(read);
  }
  if (!(await stillCurrent(ticket, grant))) return null;
  const assignments = opened.identity[offlineApi.userCompanies];
  const membership = Array.isArray(assignments)
    ? assignments.find((x) => x && Number(x.companyId) === ticket.companyId)
    : null;
  return {
    ticket,
    name: String(membership?.companyName ?? "Company " + ticket.companyId),
    reads,
    expiresAt: Math.min(ticket.expiresAt, grant.expiresAt),
  };
}
