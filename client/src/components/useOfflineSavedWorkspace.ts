import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";
import { db, type OfflineColdStartTicket } from "@/lib/db";
import { enterOfflineSavedWorkspace } from "@/lib/offline/coldStartState";
import { availableTickets, openWorkspace, type Workspace } from "./offlineSavedWorkspaceData";

/** Looks up the passphrase a synthetic phone preview sealed to this device, if any. */
export type DevicePassphraseLookup = (ticket: OfflineColdStartTicket) => Promise<string | null>;

type SetWorkspace = Dispatch<SetStateAction<Workspace | null>>;

/**
 * Loads the prepared companies, ticks the viewer clock, and closes the workspace when it expires or
 * another tab signs out or revalidates permissions.
 */
function useTicketsAndClock(
  generation: MutableRefObject<number>,
  setWorkspace: SetWorkspace,
  setPassphrase: (value: string) => void
) {
  const [tickets, setTickets] = useState<OfflineColdStartTicket[]>([]);
  const [selected, setSelected] = useState("");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    // Bumping the attempt counter on unmount abandons any unlock still in flight.
    const attempts = generation;
    let active = true;
    const clear = () => {
      attempts.current++;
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
      attempts.current++;
      clearInterval(timer);
      window.removeEventListener("storage", onStorage);
    };
  }, [generation, setPassphrase, setWorkspace]);
  return { tickets, selected, setSelected, now };
}

/** Closes the workspace when its cold-start ticket is replaced or removed. */
function useTicketWatch(
  ticket: OfflineColdStartTicket | undefined,
  generation: MutableRefObject<number>,
  setWorkspace: SetWorkspace
) {
  useEffect(() => {
    if (!ticket) return;
    let active = true;
    const verify = async () => {
      try {
        const current = await db.offlineColdStartTickets.get(ticket.key);
        if (active && current?.sealed !== ticket.sealed) {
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
  }, [ticket, generation, setWorkspace]);
}

/**
 * Opens a synthetic phone preview's company once, with the passphrase sealed to this device, so the
 * preview needs no typed passphrase.
 */
function useAutomaticUnlock({
  workspace,
  busy,
  selected,
  tickets,
  generation,
  automaticAttempts,
  setBusy,
  setError,
  show,
  devicePassphrase,
}: {
  workspace: Workspace | null;
  busy: boolean;
  selected: string;
  tickets: OfflineColdStartTicket[];
  generation: MutableRefObject<number>;
  automaticAttempts: MutableRefObject<Set<string>>;
  setBusy: (busy: boolean) => void;
  setError: (error: string) => void;
  show: (workspace: Workspace) => void;
  devicePassphrase: DevicePassphraseLookup;
}) {
  useEffect(() => {
    if (workspace || busy || !selected || automaticAttempts.current.has(selected)) return;
    const ticket = tickets.find((item) => item.key === selected);
    if (!ticket) return;
    automaticAttempts.current.add(selected);
    const attempt = ++generation.current;
    setBusy(true);
    setError("");
    void devicePassphrase(ticket)
      .then(async (passphrase) => {
        if (!passphrase) return;
        const result = await openWorkspace(ticket, passphrase);
        if (attempt === generation.current && result) show(result);
      })
      .catch(() => undefined)
      .finally(() => {
        if (attempt === generation.current) setBusy(false);
      });
  }, [busy, selected, tickets, workspace, generation, automaticAttempts, setBusy, setError, show, devicePassphrase]);
}

/** Opens the selected company with the typed passphrase; a newer attempt or a lock makes this one stale. */
async function unlockWithPassphrase({
  tickets,
  selected,
  busy,
  passphrase,
  generation,
  setBusy,
  setError,
  setWorkspace,
  setPassphrase,
  show,
}: {
  tickets: OfflineColdStartTicket[];
  selected: string;
  busy: boolean;
  passphrase: string;
  generation: MutableRefObject<number>;
  setBusy: (busy: boolean) => void;
  setError: (error: string) => void;
  setWorkspace: SetWorkspace;
  setPassphrase: (value: string) => void;
  show: (workspace: Workspace) => void;
}) {
  const ticket = tickets.find((item) => item.key === selected);
  if (!ticket || busy) return;
  const attempt = ++generation.current;
  setBusy(true);
  setError("");
  setWorkspace(null);
  try {
    const result = await openWorkspace(ticket, passphrase);
    if (attempt !== generation.current) return;
    if (result) show(result);
    else setError("Saved workspace unavailable or expired.");
  } catch {
    setError("Unable to unlock this saved workspace.");
  } finally {
    setPassphrase("");
    setBusy(false);
  }
}

/** State of the isolated saved-data viewer: prepared companies, the unlocked workspace and its records view. */
export function useOfflineSavedWorkspace(devicePassphrase: DevicePassphraseLookup) {
  useLayoutEffect(enterOfflineSavedWorkspace, []);
  const generation = useRef(0);
  const [passphrase, setPassphrase] = useState("");
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const automaticAttempts = useRef(new Set<string>());
  const { tickets, selected, setSelected, now } = useTicketsAndClock(generation, setWorkspace, setPassphrase);
  const show = useCallback((result: Workspace) => {
    setWorkspace(result);
    setIndex(0);
    setSearch("");
  }, []);
  const unlock = () =>
    unlockWithPassphrase({
      tickets,
      selected,
      busy,
      passphrase,
      generation,
      setBusy,
      setError,
      setWorkspace,
      setPassphrase,
      show,
    });
  useAutomaticUnlock({
    workspace,
    busy,
    selected,
    tickets,
    generation,
    automaticAttempts,
    setBusy,
    setError,
    show,
    devicePassphrase,
  });
  useTicketWatch(workspace?.ticket, generation, setWorkspace);
  const lock = () => {
    generation.current++;
    setWorkspace(null);
    setSearch("");
  };
  const switchTo = (key: string) => {
    automaticAttempts.current.delete(key);
    setSelected(key);
    lock();
  };
  const showRead = (next: number) => {
    setIndex(next);
    setSearch("");
  };
  return {
    tickets,
    selected,
    setSelected,
    passphrase,
    setPassphrase,
    workspace,
    index,
    showRead,
    busy,
    error,
    search,
    setSearch,
    now,
    unlock,
    lock,
    switchTo,
  };
}
