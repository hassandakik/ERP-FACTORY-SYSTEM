import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { db, type OfflineColdStartTicket, type OfflineReadGrant, type OfflineReadSnapshot } from "@/lib/db";
import { getOfflineReadGrant } from "@/lib/offline/offlineReadCacheFindColdStartTicket";
import { openColdStartTicket, parseVerifiedIdentityResponses } from "@/lib/offline/saveVerifiedOfflineReadBatchHelpers";
import { openOfflineVaultBody, OFFLINE_VAULT_SCHEME } from "@/lib/offline/secureSnapshotVault";
import { enterOfflineSavedWorkspace } from "@/lib/offline/coldStartState";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { syntheticPreviewDevicePassphrase } from "@/lib/offline/syntheticPreviewDevice";
import { API } from "@/lib/api/endpoints";

/** Identity reads saved with the workspace; they are not listed as saved pages. */
const IDENTITY_ONLY_READS: readonly string[] = [API.companySettings.current.path, API.user.myErpPages.path];

type SavedRead = SavedStockQueryRead;
type Workspace = { ticket: OfflineColdStartTicket; name: string; reads: SavedRead[]; expiresAt: number };

async function availableTickets() {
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

async function openWorkspace(ticket: OfflineColdStartTicket, passphrase: string): Promise<Workspace | null> {
  const opened = await openColdStartTicket(passphrase, ticket);
  if (!opened) return null;
  const identity = opened.identity;
  const assignments = identity[API.user.companies.path];
  const facts = parseVerifiedIdentityResponses(
    identity[API.auth.me.path],
    identity[API.auth.sessionCompany.path],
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
  const reads = await readWorkspaceSnapshots(ticket, grant, opened.vault);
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

/** Isolated read-only viewer: never mounts authenticated ERP providers, never
 * changes the server session and never sends business requests. */
export function useOfflineWorkspaceSession() {
  useLayoutEffect(enterOfflineSavedWorkspace, []);
  const generation = useRef(0);
  const [tickets, setTickets] = useState<OfflineColdStartTicket[]>([]);
  const [selected, setSelected] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [now, setNow] = useState(Date.now);
  const automaticAttempts = useRef(new Set<string>());
  useWorkspaceLifetime({ generation, setWorkspace, setPassphrase, setTickets, setSelected, setNow });
  const unlock = async () => {
    const ticket = tickets.find((item) => item.key === selected);
    if (!ticket || busy) return;
    const attempt = ++generation.current;
    setBusy(true);
    setError("");
    setWorkspace(null);
    try {
      const result = await openWorkspace(ticket, passphrase);
      if (attempt !== generation.current) return;
      if (result) {
        setWorkspace(result);
        setIndex(0);
        setSearch("");
      } else setError("Saved workspace unavailable or expired.");
    } catch {
      setError("Unable to unlock this saved workspace.");
    } finally {
      setPassphrase("");
      setBusy(false);
    }
  };
  usePreviewUnlock({
    workspace,
    busy,
    selected,
    automaticAttempts,
    tickets,
    generation,
    setBusy,
    setError,
    setWorkspace,
    setIndex,
    setSearch,
  });
  useTicketVerification({ workspace, generation, setWorkspace });
  return {
    generation,
    automaticAttempts,
    selected,
    setSelected,
    workspace,
    setWorkspace,
    passphrase,
    setPassphrase,
    tickets,
    index,
    setIndex,
    search,
    setSearch,
    busy,
    error,
    now,
    unlock,
  };
}

type SessionControls = {
  generation: { current: number };
  automaticAttempts: { current: Set<string> };
  tickets: OfflineColdStartTicket[];
  workspace: Workspace | null;
  selected: string;
  busy: boolean;
  setWorkspace: React.Dispatch<React.SetStateAction<Workspace | null>>;
  setPassphrase: (value: string) => void;
  setTickets: (value: OfflineColdStartTicket[]) => void;
  setSelected: (value: string) => void;
  setNow: (value: number) => void;
  setBusy: (value: boolean) => void;
  setError: (value: string) => void;
  setIndex: (value: number) => void;
  setSearch: (value: string) => void;
};
function useWorkspaceLifetime({
  generation,
  setWorkspace,
  setPassphrase,
  setTickets,
  setSelected,
  setNow,
}: Pick<SessionControls, "generation" | "setWorkspace" | "setPassphrase" | "setTickets" | "setSelected" | "setNow">) {
  useEffect(() => {
    let active = true;
    const clear = () => {
      generation.current++;
      if (active) {
        setWorkspace(null);
        setPassphrase("");
      }
    };
    void availableTickets()
      .then((items) => {
        if (active) {
          setTickets(items);
          const preferred = Number(localStorage.getItem("selectedCompanyId"));
          setSelected(items.find((ticket) => ticket.companyId === preferred)?.key ?? items[0]?.key ?? "");
        }
      })
      .catch(() => undefined);
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      setWorkspace((value) => (value && value.expiresAt > current ? value : null));
    }, 1000);
    const onStorage = (event: StorageEvent) => {
      if (
        event.key === null ||
        event.key === "erp_offline_logout_broadcast" ||
        event.key === "erp:permissions-revalidate"
      )
        clear();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      active = false;
      clear();
      clearInterval(timer);
      window.removeEventListener("storage", onStorage);
    };
  }, [generation, setWorkspace, setPassphrase, setTickets, setSelected, setNow]);
}
function usePreviewUnlock({
  workspace,
  busy,
  selected,
  automaticAttempts,
  tickets,
  generation,
  setBusy,
  setError,
  setWorkspace,
  setIndex,
  setSearch,
}: Omit<SessionControls, "setPassphrase" | "setTickets" | "setSelected" | "setNow">) {
  useEffect(() => {
    if (workspace || busy || !selected || automaticAttempts.current.has(selected)) return;
    const ticket = tickets.find((item) => item.key === selected);
    if (!ticket) return;
    automaticAttempts.current.add(selected);
    const attempt = ++generation.current;
    setBusy(true);
    setError("");
    void syntheticPreviewDevicePassphrase(ticket)
      .then(async (devicePassphrase) => {
        if (!devicePassphrase) return;
        const result = await openWorkspace(ticket, devicePassphrase);
        if (attempt === generation.current && result) {
          setWorkspace(result);
          setIndex(0);
          setSearch("");
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (attempt === generation.current) setBusy(false);
      });
  }, [
    busy,
    selected,
    tickets,
    workspace,
    automaticAttempts,
    generation,
    setBusy,
    setError,
    setWorkspace,
    setIndex,
    setSearch,
  ]);
}
function useTicketVerification({
  workspace,
  generation,
  setWorkspace,
}: Pick<SessionControls, "workspace" | "generation" | "setWorkspace">) {
  useEffect(() => {
    if (!workspace) return;
    let active = true;
    const verify = async () => {
      try {
        const ticket = await db.offlineColdStartTickets.get(workspace.ticket.key);
        if (active && ticket?.sealed !== workspace.ticket.sealed) {
          generation.current++;
          setWorkspace(null);
        }
      } catch {
        if (active) setWorkspace(null);
      }
    };
    void verify();
    const timer = setInterval(() => void verify(), 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [workspace, generation, setWorkspace]);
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
