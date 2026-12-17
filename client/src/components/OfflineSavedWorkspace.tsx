import { useLocation, useSearch } from "wouter";
import { Button } from "@/components/ui/button";
import { syntheticPreviewDevicePassphrase } from "@/lib/offline/syntheticPreviewAutoPreparation";
import { OfflineSavedRecordsViewer } from "./OfflineSavedRecordsViewer";
import { OfflineSavedWorkspaceNav } from "./OfflineSavedWorkspaceNav";
import { OfflineSavedWorkspaceUnlock } from "./OfflineSavedWorkspaceUnlock";
import { resolveOfflinePage } from "./offlineSavedWorkspacePages";
import { useOfflineSavedWorkspace } from "./useOfflineSavedWorkspace";
import { formatDateTime } from "@/lib/format";

/** Isolated read-only viewer: never mounts authenticated ERP providers, never
 * changes the server session and never sends business requests. */
export function OfflineSavedWorkspace() {
  const state = useOfflineSavedWorkspace(syntheticPreviewDevicePassphrase);
  const { workspace, tickets, now } = state;
  const [path] = useLocation();
  const queryString = useSearch();
  const route = resolveOfflinePage(path, queryString);
  return (
    <main className="p-4 space-y-4 max-w-7xl mx-auto">
      <div className="rounded border p-3 bg-amber-100 text-black">
        Offline saved workspace — read only. No transactions can be posted here.
      </div>
      <Button variant="outline" onClick={() => window.location.reload()}>
        Reconnect / reload
      </Button>
      {!workspace ? (
        <OfflineSavedWorkspaceUnlock
          tickets={tickets}
          selected={state.selected}
          passphrase={state.passphrase}
          busy={state.busy}
          error={state.error}
          onSelect={state.setSelected}
          onPassphraseChange={state.setPassphrase}
          onUnlock={() => void state.unlock()}
        />
      ) : (
        <>
          <h1 className="text-xl font-semibold">{workspace.name}</h1>
          <p>Available until {formatDateTime(workspace.expiresAt)}</p>
          <Button variant="outline" onClick={state.lock}>
            Lock / switch company
          </Button>
          {tickets
            .filter((ticket) => ticket.key !== workspace.ticket.key)
            .map((ticket) => (
              <Button key={ticket.key} variant="outline" onClick={() => state.switchTo(ticket.key)}>
                Switch to Company {ticket.companyId}
              </Button>
            ))}
          {route?.nav && <OfflineSavedWorkspaceNav kind={route.kind} />}
          {route ? (
            route.render({ workspace, now, queryString })
          ) : (
            <OfflineSavedRecordsViewer
              workspace={workspace}
              index={state.index}
              search={state.search}
              now={now}
              onIndexChange={state.showRead}
              onSearchChange={state.setSearch}
            />
          )}
        </>
      )}
    </main>
  );
}
