import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  REPORT_ACCOUNT_KINDS,
  accountIdentityKey,
  type ReportAccountIdentity,
} from "@shared/reportBuilder/dataSources";
import type { AccountPickerRow } from "@shared/reportBuilder/accountGroups";
import type { MappingAdapter, MappingCatalog } from "./mappingModel";
import type { AccountSearchFilterState, SavedAccountGroups } from "./useAccountPicker";

export function AccountSearchFilters({
  catalog,
  filters,
}: {
  catalog: MappingCatalog;
  filters: AccountSearchFilterState;
}) {
  const { company, setCompany, kind, setKind, query, setQuery, inactive, setInactive, clear } = filters;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <label>
        Company
        <select
          className="block w-full rounded border bg-background p-2"
          value={company}
          onChange={(e) => {
            setCompany(e.target.value);
            clear();
          }}
        >
          <option value="">Select company</option>
          {catalog.companies.map((c) => (
            <option key={c.companyId} value={c.companyId}>
              {c.name} · {c.appMode ?? "Mode unspecified"}
            </option>
          ))}
        </select>
      </label>
      <label>
        Account type
        <select
          className="block w-full rounded border bg-background p-2"
          value={kind}
          onChange={(e) => {
            const k = REPORT_ACCOUNT_KINDS.find((k) => k === e.target.value);
            if (k) {
              setKind(k);
              clear();
            }
          }}
        >
          {REPORT_ACCOUNT_KINDS.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <label>
        Search name, code or ID
        <Input
          maxLength={100}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            clear();
          }}
        />
      </label>
      <label className="self-end">
        <input
          type="checkbox"
          checked={inactive}
          onChange={(e) => {
            setInactive(e.target.checked);
            clear();
          }}
        />{" "}
        Include inactive
      </label>
    </div>
  );
}

interface ResultProps {
  rows: readonly AccountPickerRow[];
  members: ReportAccountIdentity[];
  onToggle: (row: AccountPickerRow) => void;
}
export function AccountResultList({ rows, members, onToggle }: ResultProps) {
  return (
    <div className="max-h-60 overflow-auto space-y-1">
      {rows.map((r) => (
        <label key={accountIdentityKey(r)} className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={members.some((m) => accountIdentityKey(m) === accountIdentityKey(r))}
            onChange={() => onToggle(r)}
          />
          {r.name} · {r.code ?? r.accountId}
          {r.active ? "" : " (inactive)"}
        </label>
      ))}
    </div>
  );
}

interface SelectedProps {
  catalog: MappingCatalog;
  members: ReportAccountIdentity[];
  onChange: (members: ReportAccountIdentity[]) => void;
}
export function SelectedAccountList({ catalog, members, onChange }: SelectedProps) {
  return (
    <div className="max-h-40 overflow-auto space-y-1">
      {members.map((m) => (
        <div className="flex items-center justify-between gap-2 text-sm" key={accountIdentityKey(m)}>
          <span>
            {catalog.companies.find((c) => c.companyId === m.companyId)?.name ?? "Unavailable company"} ·{" "}
            {m.accountKind} #{m.accountId}
          </span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => onChange(members.filter((a) => accountIdentityKey(a) !== accountIdentityKey(m)))}
          >
            Remove
          </Button>
        </div>
      ))}
    </div>
  );
}

interface GroupProps {
  adapter: MappingAdapter | undefined;
  saved: SavedAccountGroups;
  memberCount: number;
}
export function SavedGroupControls({ adapter, saved, memberCount }: GroupProps) {
  const { groups, groupNext, groupName, setGroupName, browseGroups, copyGroup, saveGroup } = saved;
  return (
    <>
      {adapter?.listGroups && adapter.readGroup && (
        <div className="space-y-2">
          <Button type="button" variant="outline" onClick={() => browseGroups(null)}>
            Browse saved groups
          </Button>
          {groupNext !== null && (
            <Button type="button" variant="outline" onClick={() => browseGroups(groupNext)}>
              Next groups
            </Button>
          )}
          {groups.map((g) => (
            <div className="flex justify-between gap-2" key={g.id}>
              <span>{g.name}</span>
              <Button type="button" size="sm" variant="outline" onClick={() => copyGroup(g.id)}>
                Replace selection with group
              </Button>
            </div>
          ))}
        </div>
      )}
      {adapter?.createGroup && (
        <div className="flex gap-2">
          <Input
            aria-label="New group name"
            maxLength={200}
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
          />
          <Button type="button" disabled={!groupName.trim() || !memberCount} variant="outline" onClick={saveGroup}>
            Save group
          </Button>
        </div>
      )}
    </>
  );
}

export function PickerStatus({ busy, notice, error }: { busy: boolean; notice: string; error: string }) {
  return (
    <>
      {busy && <p role="status">Loading…</p>}
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </>
  );
}
