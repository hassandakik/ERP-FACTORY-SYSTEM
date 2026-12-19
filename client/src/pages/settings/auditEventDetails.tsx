import type { AuditItem } from "./AuditLogDialogRevisionItemsTable";
import type { AuditChangePair } from "./normalizeAuditChanges";
import { RevisionItemsTable, type AuditEntry } from "./AuditLogDialogRevisionItemsTable";
import { fmtEntryAmount, EntryTable } from "./AuditLogDialogParts";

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
      <EntryTable entries={entryDiff.added} label="Accounts added" />
      <EntryTable entries={entryDiff.removed} label="Accounts removed" />
      {entryDiff.changed.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Accounts changed</p>
          {entryDiff.changed.map(({ account, old, new: next }) => (
            <div key={account} className="rounded-md border p-3 space-y-2 text-xs min-w-0">
              <p className="font-semibold wrap-break-word">{account}</p>
              <div className="grid grid-cols-[60px_1fr] gap-2 min-w-0">
                <span className="text-muted-foreground">Before</span>
                <span className="wrap-break-word">
                  Debit {fmtEntryAmount(old.debit)}, Credit {fmtEntryAmount(old.credit)}
                  {old.narration ? ` — ${old.narration}` : ""}
                </span>
                <span className="text-muted-foreground">After</span>
                <span className="font-medium wrap-break-word">
                  Debit {fmtEntryAmount(next.debit)}, Credit {fmtEntryAmount(next.credit)}
                  {next.narration ? ` — ${next.narration}` : ""}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
      {entryDiff.added.length === 0 && entryDiff.removed.length === 0 && entryDiff.changed.length === 0 && (
        <EntryTable entries={newEntries} label="Current accounting entries" />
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
            <RevisionItemsTable items={oldItems} label="Before items" />
            <RevisionItemsTable items={newItems} label="After items" />
          </>
        ) : (
          <RevisionItemsTable items={newItems.length > 0 ? newItems : oldItems} label="Items" />
        )}
      </div>
    )
  );
}

export function eventTitle(isSecurity: boolean, isDelete: boolean, isCreate: boolean, hasBeforeAfter: boolean) {
  return isSecurity
    ? "Security event details"
    : isDelete
      ? "Deleted record details"
      : isCreate
        ? "Created record details"
        : hasBeforeAfter
          ? "What changed"
          : "Activity details";
}

export function readEntrySnapshots(entriesChange: AuditChangePair) {
  const oldEntries: AuditEntry[] = Array.isArray(entriesChange?.old) ? (entriesChange.old as AuditEntry[]) : [];
  const newEntries: AuditEntry[] = Array.isArray(entriesChange?.new) ? (entriesChange.new as AuditEntry[]) : [];
  return { oldEntries, newEntries };
}
