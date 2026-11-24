import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  REPORT_ACCOUNT_KINDS,
  accountIdentityKey,
  type ReportAccountIdentity,
} from "@shared/reportBuilder/dataSources";
import type { AccountPickerRow } from "@shared/reportBuilder/accountGroups";
import { checkedMembers, toggleMember, type MappingAdapter, type MappingCatalog } from "./mappingModel";
interface Props {
  catalog: MappingCatalog;
  adapter?: MappingAdapter;
  members: ReportAccountIdentity[];
  onChange: (members: ReportAccountIdentity[]) => void;
  disabled: boolean;
}
export function AccountMappingPicker({ catalog, adapter, members, onChange, disabled }: Props) {
  const [company, setCompany] = useState("");
  const [kind, setKind] = useState<ReportAccountIdentity["accountKind"]>("ledger");
  const [query, setQuery] = useState("");
  const [inactive, setInactive] = useState(false);
  const [rows, setRows] = useState<readonly AccountPickerRow[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [groups, setGroups] = useState<readonly { id: string; name: string }[]>([]);
  const [groupNext, setGroupNext] = useState<string | null>(null);
  const [groupName, setGroupName] = useState("");
  const [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const generation = useRef(0),
    locked = useRef(false);
  useEffect(
    () => () => {
      generation.current++;
    },
    []
  );
  function clear() {
    generation.current++;
    setRows([]);
    setNext(null);
    setError("");
    setNotice("");
  }
  async function run(work: () => Promise<void>) {
    if (locked.current || disabled) return;
    locked.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    const token = generation.current;
    try {
      await work();
    } catch {
      if (generation.current === token) setError("Request failed or selection unavailable. No change applied.");
    } finally {
      locked.current = false;
      if (generation.current === token) setBusy(false);
    }
  }
  function search(cursor: string | null) {
    if (!adapter || !catalog.companies.some((c) => c.companyId === Number(company))) return;
    const token = generation.current;
    void run(async () => {
      setRows([]);
      setNext(null);
      const response = await adapter.searchAccounts({
        companyId: Number(company),
        accountKind: kind,
        query: query.trim(),
        includeInactive: inactive,
        cursor,
      });
      if (token !== generation.current) return;
      if (
        response.items.length > 100 ||
        new Set(response.items.map(accountIdentityKey)).size !== response.items.length ||
        response.items.some(
          (r) => r.companyId !== Number(company) || r.accountKind !== kind || (!inactive && !r.active)
        )
      )
        throw Error("Invalid account result");
      setRows(response.items);
      setNext(response.next);
    });
  }
  function browseGroups(cursor: string | null) {
    if (!adapter?.listGroups) return;
    const token = generation.current;
    void run(async () => {
      const response = await adapter.listGroups!(cursor);
      if (token === generation.current) {
        setGroups(response.items);
        setGroupNext(response.next);
      }
    });
  }
  function copyGroup(id: string) {
    if (!adapter?.readGroup) return;
    const token = generation.current;
    void run(async () => {
      const group = await adapter.readGroup!(id);
      if (group.archived) throw Error("Archived group");
      const copied = checkedMembers(group.members, catalog);
      if (token === generation.current) {
        onChange(copied);
        setNotice("Group members copied into selection.");
      }
    });
  }
  function saveGroup() {
    if (!adapter?.createGroup) return;
    const token = generation.current;
    void run(async () => {
      await adapter.createGroup!({ name: groupName.trim(), members: checkedMembers(members, catalog) });
      if (token === generation.current) {
        setGroupName("");
        setNotice("Group created.");
      }
    });
  }
  return (
    <fieldset disabled={disabled || busy} className="space-y-3 rounded border p-3">
      <legend className="px-1 font-medium">Account selection · {members.length}</legend>
      {!adapter && <p className="text-sm text-muted-foreground">Authorized account search is not connected.</p>}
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
      <Button type="button" disabled={!adapter || !company} onClick={() => search(null)}>
        Search accounts
      </Button>
      {next !== null && (
        <Button type="button" variant="outline" onClick={() => search(next)}>
          Next results
        </Button>
      )}
      <div className="max-h-60 overflow-auto space-y-1">
        {rows.map((r) => (
          <label key={accountIdentityKey(r)} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={members.some((m) => accountIdentityKey(m) === accountIdentityKey(r))}
              onChange={() => {
                try {
                  onChange(toggleMember(members, r, catalog));
                  setError("");
                } catch {
                  setError("Account selection limit or scope exceeded.");
                }
              }}
            />
            {r.name} · {r.code ?? r.accountId}
            {r.active ? "" : " (inactive)"}
          </label>
        ))}
      </div>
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
          <Button type="button" disabled={!groupName.trim() || !members.length} variant="outline" onClick={saveGroup}>
            Save group
          </Button>
        </div>
      )}
      {busy && <p role="status">Loading…</p>}
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}
