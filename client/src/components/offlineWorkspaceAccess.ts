import { db, type OfflineColdStartTicket, type OfflineReadGrant, type OfflineReadSnapshot } from "@/lib/db";
import { getOfflineReadGrant } from "@/lib/offline/offlineReadCacheFindColdStartTicket";
import { openColdStartTicket, parseVerifiedIdentityResponses } from "@/lib/offline/saveVerifiedOfflineReadBatchHelpers";
import { openOfflineVaultBody, OFFLINE_VAULT_SCHEME } from "@/lib/offline/secureSnapshotVault";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { API } from "@/lib/api/endpoints";

/** Identity reads saved with the workspace; they are not listed as saved pages. */
const IDENTITY_ONLY_READS: readonly string[] = [API.companySettings.current.path, API.user.myErpPages.path];

type SavedRead = SavedStockQueryRead;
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

export async function openWorkspace(ticket: OfflineColdStartTicket, passphrase: string): Promise<Workspace | null> {
  const opened = await openColdStartTicket(passphrase, ticket);
  if (!opened) return null;
  const identity = opened.identity;
  const assignments = identity[API.user.companies.path];
  if (!workspaceActorMatches(ticket, identity)) return null;
  const grant = await getOfflineReadGrant(ticket);
  if (
    !grant ||
    grant.protection !== OFFLINE_VAULT_SCHEME ||
    grant.status !== "ready" ||
    grant.vaultSalt !== opened.vault.salt ||
    grant.expiresAt <= Date.now()
  )
    return null;
  const reads = await readWorkspaceSnapshots(ticket, grant, opened.vault);
  if (!(await grantStillCurrent(ticket, grant))) return null;
  const membership = workspaceMembership(assignments, ticket.companyId);
  return {
    ticket,
    name: String(membership?.companyName ?? "Company " + ticket.companyId),
    reads,
    expiresAt: Math.min(ticket.expiresAt, grant.expiresAt),
  };
}

async function readWorkspaceSnapshots(
  ticket: OfflineColdStartTicket,
  grant: OfflineReadGrant,
  vault: NonNullable<Awaited<ReturnType<typeof openColdStartTicket>>>["vault"]
) {
  const rows = await db.offlineReadSnapshots
    .where("[companyId+userId]")
    .equals([ticket.companyId, ticket.userId])
    .toArray();
  const reads: SavedRead[] = [];
  for (const row of rows) {
    if (!isWorkspaceSnapshotCurrent(row, ticket, grant)) continue;
    try {
      const plain = await openOfflineVaultBody(row.body, vault, row);
      if (row.key.startsWith("page:v1:")) {
        const page = parseWorkspacePage(row, plain);
        if (page) reads.push(page);
      } else if (
        row.cachedAt === grant.preparedAt &&
        row.expiresAt === grant.expiresAt &&
        !IDENTITY_ONLY_READS.includes(row.url)
      ) {
        reads.push({ label: row.url, body: plain, cachedAt: row.cachedAt, expiresAt: row.expiresAt });
      }
    } catch {
      /* Invalid or old-key rows are not displayed. */
    }
  }
  return reads;
}

function isWorkspaceSnapshotCurrent(row: OfflineReadSnapshot, ticket: OfflineColdStartTicket, grant: OfflineReadGrant) {
  return !(
    row.companyId !== ticket.companyId ||
    row.userId !== ticket.userId ||
    row.expiresAt <= Date.now() ||
    row.expiresAt > grant.expiresAt ||
    row.cachedAt > Date.now()
  );
}

function parseWorkspacePage(row: OfflineReadSnapshot, plain: string): SavedRead | null {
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

async function grantStillCurrent(ticket: OfflineColdStartTicket, grant: OfflineReadGrant) {
  const latest = await getOfflineReadGrant(ticket);
  const currentTicket = await db.offlineColdStartTickets.get(ticket.key);
  if (
    !latest ||
    latest.preparedAt !== grant.preparedAt ||
    latest.vaultSalt !== grant.vaultSalt ||
    currentTicket?.sealed !== ticket.sealed ||
    ticket.expiresAt <= Date.now()
  )
    return null;
  return true;
}

function workspaceMembership(assignments: unknown, companyId: number) {
  return Array.isArray(assignments) ? assignments.find((x) => x && Number(x.companyId) === companyId) : null;
}

function workspaceActorMatches(ticket: OfflineColdStartTicket, identity: Record<string, unknown>) {
  const facts = parseVerifiedIdentityResponses(
    identity[API.auth.me.path],
    identity[API.auth.sessionCompany.path],
    identity[API.user.companies.path],
    ticket.companyId
  );
  return facts.userActive && facts.assigned && facts.userId === ticket.userId && facts.selectedId === ticket.companyId;
}
