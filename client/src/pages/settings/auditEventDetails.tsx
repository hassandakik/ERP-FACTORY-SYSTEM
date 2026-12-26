import type { AuditItem } from "./AuditLogDialogRevisionItemsTable";
import type { AuditChangePair } from "./normalizeAuditChanges";
import { RevisionItemsTable, type AuditEntry } from "./AuditLogDialogRevisionItemsTable";
import { fmtEntryAmount, EntryTable } from "./AuditLogDialogParts";
import { settingsEditLogText, SettingsEditLogMessage } from "@/i18n/catalog/settings-edit-log";

export function renderEntries(
  hasBeforeAfter: boolean,
  entryDiff: {
    added: AuditEntry[];
    removed: AuditEntry[];
    changed: { account: string; old: AuditEntry; new: AuditEntry }[];
  },
  newEntries: AuditEntry[],
  isDelete: boolean,
  oldEntries: AuditEntry[]
) {
  return hasBeforeAfter ? (
    <>
      <EntryTable entries={entryDiff.added} label={settingsEditLogText("settings-edit-log.accountsAdded")} />
      <EntryTable entries={entryDiff.removed} label={settingsEditLogText("settings-edit-log.accountsRemoved")} />
      {entryDiff.changed.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">
            <SettingsEditLogMessage k="settings-edit-log.accountsChanged" />
          </p>
          {entryDiff.changed.map(({ account, old, new: next }) => (
            <div key={account} className="rounded-md border p-3 space-y-2 text-xs min-w-0">
              <p className="font-semibold wrap-break-word">{account}</p>
              <div className="grid grid-cols-[60px_1fr] gap-2 min-w-0">
                <span className="text-muted-foreground">
                  <SettingsEditLogMessage k="settings-edit-log.before" />
                </span>
                <span className="wrap-break-word">
                  <SettingsEditLogMessage
                    k="settings-edit-log.debitCredit"
                    params={{
                      fmtEntryAmount: fmtEntryAmount(old.debit),
                      fmtEntryAmount2: fmtEntryAmount(old.credit),
                      value: old.narration ? ` — ${old.narration}` : "",
                    }}
                  />
                </span>
                <span className="text-muted-foreground">
                  <SettingsEditLogMessage k="settings-edit-log.after" />
                </span>
                <span className="font-medium wrap-break-word">
                  <SettingsEditLogMessage
                    k="settings-edit-log.debitCredit"
                    params={{
                      fmtEntryAmount: fmtEntryAmount(next.debit),
                      fmtEntryAmount2: fmtEntryAmount(next.credit),
                      value: next.narration ? ` — ${next.narration}` : "",
                    }}
                  />
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
      {entryDiff.added.length === 0 && entryDiff.removed.length === 0 && entryDiff.changed.length === 0 && (
        <EntryTable entries={newEntries} label={settingsEditLogText("settings-edit-log.currentAccountingEntries")} />
      )}
    </>
  ) : (
    <EntryTable entries={isDelete ? oldEntries : newEntries} />
  );
}

export function renderItemChanges(
  hasItems: boolean,
  itemSnapshotsChanged: boolean,
  oldItems: AuditItem[],
  newItems: AuditItem[]
) {
  return (
    hasItems && (
      <div className="space-y-2 pt-1">
        {itemSnapshotsChanged ? (
          <>
            <RevisionItemsTable items={oldItems} label={settingsEditLogText("settings-edit-log.beforeItems")} />
            <RevisionItemsTable items={newItems} label={settingsEditLogText("settings-edit-log.afterItems")} />
          </>
        ) : (
          <RevisionItemsTable
            items={newItems.length > 0 ? newItems : oldItems}
            label={settingsEditLogText("settings-edit-log.items")}
          />
        )}
      </div>
    )
  );
}

export function eventTitle(isSecurity: boolean, isDelete: boolean, isCreate: boolean, hasBeforeAfter: boolean) {
  return isSecurity
    ? settingsEditLogText("settings-edit-log.securityEventDetails")
    : isDelete
      ? settingsEditLogText("settings-edit-log.deletedRecordDetails")
      : isCreate
        ? settingsEditLogText("settings-edit-log.createdRecordDetails")
        : hasBeforeAfter
          ? settingsEditLogText("settings-edit-log.whatChanged")
          : settingsEditLogText("settings-edit-log.activityDetails");
}

export function readEntrySnapshots(entriesChange: AuditChangePair) {
  const oldEntries: AuditEntry[] = Array.isArray(entriesChange?.old) ? (entriesChange.old as AuditEntry[]) : [];
  const newEntries: AuditEntry[] = Array.isArray(entriesChange?.new) ? (entriesChange.new as AuditEntry[]) : [];
  return { oldEntries, newEntries };
}
