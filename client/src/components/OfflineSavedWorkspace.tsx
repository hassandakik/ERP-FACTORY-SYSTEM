import { useOfflineWorkspaceSession } from "./useOfflineWorkspaceSession";
import { OfflineSavedRecords } from "./OfflineSavedRecords";
import { useLocation, useSearch } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { savedRoute } from "./savedWorkspaceRoute";
import { SavedWorkspaceLinks } from "./SavedWorkspaceLinks";
import { renderSavedDirectory } from "./renderSavedDirectory";
import { renderSavedFinancial } from "./renderSavedFinancial";
import { renderSavedActivity } from "./renderSavedActivity";
import { renderSavedInventory } from "./renderSavedInventory";
export function OfflineSavedWorkspace() {
  const {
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
  } = useOfflineWorkspaceSession();
  const [path] = useLocation();
  const queryString = useSearch();
  const route = savedRoute(path, queryString);
  return (
    <main className="p-4 space-y-4 max-w-7xl mx-auto">
      <div className="rounded border p-3 bg-muted text-foreground">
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
                Company {ticket.companyId} · {new Date(ticket.verifiedAt).toLocaleString()}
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
          <p>Available until {new Date(workspace.expiresAt).toLocaleString()}</p>
          <Button
            variant="outline"
            onClick={() => {
              generation.current++;
              setWorkspace(null);
              setSearch("");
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
                  setSearch("");
                }}
              >
                Switch to Company {ticket.companyId}
              </Button>
            ))}
          <SavedWorkspaceLinks route={route} />
          {renderSavedDirectory({ route, workspace, now }) ??
            renderSavedFinancial({ route, workspace, now }) ??
            renderSavedActivity({ route, workspace, now }) ??
            renderSavedInventory({ route, workspace, now }) ?? (
              <OfflineSavedRecords
                companyId={workspace.ticket.companyId}
                reads={workspace.reads}
                index={index}
                setIndex={setIndex}
                search={search}
                setSearch={setSearch}
                now={now}
              />
            )}
        </>
      )}
    </main>
  );
}
