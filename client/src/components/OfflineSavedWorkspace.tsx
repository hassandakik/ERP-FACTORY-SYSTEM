import { useOfflineWorkspaceSession } from "./useOfflineWorkspaceSession";
import { OfflineSavedRecords } from "./OfflineSavedRecords";
import { useLocation, useSearch } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/format";
import { SavedWorkspaceRoutes } from "./SavedWorkspaceRoutes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";
import { offlineWorkspaceText } from "@/i18n/catalog/offline-workspace";

const PASSPHRASE_FIELD = {
  type: "password",
  autoComplete: "off",
  get "aria-label"() {
    return offlineWorkspaceText("offline-workspace.offlinePassphrase");
  },
  get placeholder() {
    return offlineWorkspaceText("offline-workspace.offlinePassphrase");
  },
};

export function OfflineSavedWorkspace() {
  const { t, tNode } = useModuleTranslation(panelsCatalog);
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
  return (
    <main className="p-4 space-y-4 max-w-7xl mx-auto">
      <div className="rounded border p-3 bg-muted text-foreground">{t("panels.offlineSaved")}</div>
      <Button variant="outline" onClick={() => window.location.reload()}>
        {t("panels.reconnectReload")}
      </Button>
      {!workspace ? (
        <form
          className="space-y-3 max-w-md"
          onSubmit={(e) => {
            e.preventDefault();
            void unlock();
          }}
        >
          <h1 className="text-xl font-semibold">{t("panels.openPreparedCompany")}</h1>
          <select
            aria-label={t("panels.preparedCompany")}
            className="w-full border rounded p-2 bg-background"
            value={selected}
            disabled={busy}
            onChange={(e) => setSelected(e.target.value)}
          >
            {tickets.map((ticket) => (
              <option key={ticket.key} value={ticket.key}>
                {t("panels.company", {
                  companyId: ticket.companyId,
                  verifiedAt: formatDateTime(ticket.verifiedAt),
                })}
              </option>
            ))}
          </select>
          <Input {...PASSPHRASE_FIELD} value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
          <Button disabled={!selected || !passphrase} isLoading={busy && t("panels.unlocking")} type="submit">
            {t("panels.openSavedData")}
          </Button>
          {error && <p role="alert">{error}</p>}
        </form>
      ) : (
        <>
          <h1 className="text-xl font-semibold">{workspace.name}</h1>
          <p>{tNode("panels.availableUntil", { expiresAt: formatDateTime(workspace.expiresAt) })}</p>
          <LockSwitchCompanyButton generation={generation} setWorkspace={setWorkspace} setSearch={setSearch} />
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
                {tNode("panels.switchCompany", { companyId: ticket.companyId })}
              </Button>
            ))}
          <SavedWorkspaceRoutes
            context={{ path, queryString, workspace, now }}
            fallback={
              <OfflineSavedRecords
                companyId={workspace.ticket.companyId}
                reads={workspace.reads}
                index={index}
                setIndex={setIndex}
                search={search}
                setSearch={setSearch}
                now={now}
              />
            }
          />
        </>
      )}
    </main>
  );
}

function LockSwitchCompanyButton({
  generation,
  setWorkspace,
  setSearch,
}: {
  generation: ReturnType<typeof useOfflineWorkspaceSession>["generation"];
  setWorkspace: ReturnType<typeof useOfflineWorkspaceSession>["setWorkspace"];
  setSearch: ReturnType<typeof useOfflineWorkspaceSession>["setSearch"];
}) {
  const { t } = useModuleTranslation(panelsCatalog);
  return (
    <Button
      variant="outline"
      onClick={() => {
        generation.current++;
        setWorkspace(null);
        setSearch("");
      }}
    >
      {t("panels.lockSwitchCompany")}
    </Button>
  );
}
