import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { db, type OfflineColdStartTicket } from "@/lib/db";
import { enterOfflineSavedWorkspace } from "@/lib/offline/coldStartState";
import { syntheticPreviewDevicePassphrase } from "@/lib/offline/syntheticPreviewAutoPreparation";
import { voidAsync } from "@/lib/voidAsync";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { availableTickets, openWorkspace, type OfflineWorkspace } from "./offlineSavedWorkspaceData";
import { resolveOfflineSavedRoute } from "./offlineSavedWorkspaceRoutes";
import { OfflineSavedPage, OfflineSavedPageNav } from "./OfflineSavedWorkspacePages";
import { OfflineSavedRawReads } from "./OfflineSavedRawReads";
import { formatDateTime } from "@/lib/format";

/** Isolated read-only viewer: never mounts authenticated ERP providers, never
 * changes the server session and never sends business requests. */
export function OfflineSavedWorkspace() {
  useLayoutEffect(enterOfflineSavedWorkspace, []);
  const generation = useRef(0);
  const [tickets, setTickets] = useState<OfflineColdStartTicket[]>([]);
  const [selected, setSelected] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [workspace, setWorkspace] = useState<OfflineWorkspace | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now);
  const automaticAttempts = useRef(new Set<string>());
  useEffect(() => {
    let active = true;
    // The counter ref itself is bumped on cleanup so in-flight unlocks see they are stale.
    const unlockGeneration = generation;
    const clear = () => {
      unlockGeneration.current++;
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
      unlockGeneration.current++;
      clearInterval(timer);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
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
      if (result) setWorkspace(result);
      else setError("Saved workspace unavailable or expired.");
    } catch {
      setError("Unable to unlock this saved workspace.");
    } finally {
      setPassphrase("");
      setBusy(false);
    }
  };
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
        if (attempt === generation.current && result) setWorkspace(result);
      })
      .catch(() => undefined)
      .finally(() => {
        if (attempt === generation.current) setBusy(false);
      });
  }, [busy, selected, tickets, workspace]);
  const openTicket = workspace?.ticket;
  useEffect(() => {
    if (!openTicket) return;
    let active = true;
    const verify = async () => {
      try {
        const ticket = await db.offlineColdStartTickets.get(openTicket.key);
        if (active && ticket?.sealed !== openTicket.sealed) {
          generation.current++;
          setWorkspace(null);
        }
      } catch {
        if (active) setWorkspace(null);
      }
    };
    void verify();
    const timer = setInterval(voidAsync(verify), 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [openTicket]);
  const [path] = useLocation();
  const queryString = useSearch();
  const route = resolveOfflineSavedRoute(path, queryString);
  return (
    <main className="p-4 space-y-4 max-w-7xl mx-auto">
      <div className="rounded border p-3 bg-warning-soft text-warning-soft-foreground">
        Offline saved workspace — read only. No transactions can be posted here.
      </div>
      <Button variant="outline" onClick={() => window.location.reload()}>
        Reconnect / reload
      </Button>
      {!workspace ? (
        <form
          className="space-y-3 max-w-md"
          onSubmit={(e) => {
            e.preventDefault();
            void unlock();
          }}
        >
          <h1 className="text-xl font-semibold">Open a prepared company</h1>
          <select
            className="w-full border rounded p-2 bg-background"
            value={selected}
            disabled={busy}
            onChange={(e) => setSelected(e.target.value)}
          >
            {tickets.map((ticket) => (
              <option key={ticket.key} value={ticket.key}>
                Company {ticket.companyId} · {formatDateTime(ticket.verifiedAt)}
              </option>
            ))}
          </select>
          <Input
            type="password"
            autoComplete="off"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder="Offline passphrase"
          />
          <Button disabled={busy || !selected || !passphrase} type="submit">
            {busy ? "Unlocking…" : "Open saved data"}
          </Button>
          {error && <p role="alert">{error}</p>}
        </form>
      ) : (
        <>
          <h1 className="text-xl font-semibold">{workspace.name}</h1>
          <p>Available until {formatDateTime(workspace.expiresAt)}</p>
          <Button
            variant="outline"
            onClick={() => {
              generation.current++;
              setWorkspace(null);
            }}
          >
            Lock / switch company
          </Button>
          {tickets
            .filter((ticket) => ticket.key !== workspace.ticket.key)
            .map((ticket) => (
              <Button
                key={ticket.key}
                variant="outline"
                onClick={() => {
                  generation.current++;
                  automaticAttempts.current.delete(ticket.key);
                  setSelected(ticket.key);
                  setWorkspace(null);
                }}
              >
                Switch to Company {ticket.companyId}
              </Button>
            ))}
          {route.navigable && <OfflineSavedPageNav route={route} />}
          <OfflineSavedPage
            route={route}
            workspace={workspace}
            now={now}
            queryString={queryString}
            fallback={<OfflineSavedRawReads key={workspace.ticket.key} reads={workspace.reads} now={now} />}
          />
        </>
      )}
    </main>
  );
}
