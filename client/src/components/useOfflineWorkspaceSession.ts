import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { db, type OfflineColdStartTicket } from "@/lib/db";
import { enterOfflineSavedWorkspace } from "@/lib/offline/coldStartState";
import { syntheticPreviewDevicePassphrase } from "@/lib/offline/syntheticPreviewDevice";
import { type Workspace, availableTickets, openWorkspace } from "./offlineWorkspaceAccess";
import { panelsText } from "@/i18n/catalog/panels";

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
      } else setError(panelsText("panels.savedWorkspaceUnavailableOr"));
    } catch {
      setError(panelsText("panels.unableToUnlockThis"));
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
