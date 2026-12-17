/** Opens prepared offline companies: lists the sealed cold-start tickets and decrypts one company's saved reads. */
import { db, type OfflineColdStartTicket } from "@/lib/db";
import { getOfflineReadGrant } from "@/lib/offline/offlineReadCacheFindColdStartTicket";
import { openColdStartTicket, parseVerifiedIdentityResponses } from "@/lib/offline/saveVerifiedOfflineReadBatchHelpers";
import { openOfflineVaultBody, OFFLINE_VAULT_SCHEME } from "@/lib/offline/secureSnapshotVault";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";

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

export async function openWorkspace(ticket: OfflineColdStartTicket, passphrase: string): Promise<Workspace | null> {
  const opened = await openColdStartTicket(passphrase, ticket);
  if (!opened) return null;
  const identity = opened.identity;
  const assignments = identity["/api/user/companies"];
  const facts = parseVerifiedIdentityResponses(
    identity["/api/auth/me"],
    identity["/api/auth/session-company"],
    assignments,
    ticket.companyId
  );
  if (!facts.userActive || !facts.assigned || facts.userId !== ticket.userId || facts.selectedId !== ticket.companyId)
    return null;
  const grant = await getOfflineReadGrant(ticket);
  if (
    !grant ||
    grant.protection !== OFFLINE_VAULT_SCHEME ||
    grant.status !== "ready" ||
    grant.vaultSalt !== opened.vault.salt ||
    grant.expiresAt <= Date.now()
  )
    return null;
  const rows = await db.offlineReadSnapshots
    .where("[companyId+userId]")
    .equals([ticket.companyId, ticket.userId])
    .toArray();
  const reads: SavedRead[] = [];
  for (const row of rows) {
    if (
      row.companyId !== ticket.companyId ||
      row.userId !== ticket.userId ||
      row.expiresAt <= Date.now() ||
      row.expiresAt > grant.expiresAt ||
      row.cachedAt > Date.now()
    )
      continue;
    try {
      const plain = await openOfflineVaultBody(row.body, opened.vault, row);
      if (row.key.startsWith("page:v1:")) {
        const envelope = JSON.parse(plain);
        const representation = JSON.parse(envelope.representation);
        if (
          typeof representation[0] !== "string" ||
          typeof representation[1] !== "string" ||
          typeof envelope.body !== "string"
        )
          continue;
        reads.push({
          page: representation[0],
          label: representation[1],
          variants: representation[2],
          body: envelope.body,
          cachedAt: row.cachedAt,
          expiresAt: row.expiresAt,
        });
      } else if (
        row.cachedAt === grant.preparedAt &&
        row.expiresAt === grant.expiresAt &&
        !["/api/company-settings", "/api/my-erp-pages"].includes(row.url)
      ) {
        reads.push({ label: row.url, body: plain, cachedAt: row.cachedAt, expiresAt: row.expiresAt });
      }
    } catch {
      /* Invalid or old-key rows are not displayed. */
    }
  }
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
