import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { accountIdentityKey, type ReportAccountIdentity } from "@shared/reportBuilder/dataSources";
import type { AccountPickerRow } from "@shared/reportBuilder/accountGroups";
import { checkedMembers, type MappingAdapter, type MappingCatalog } from "./mappingModel";
import { reportBuilderText } from "@/i18n/catalog/report-builder";

type AccountKind = ReportAccountIdentity["accountKind"];
export interface GuardedRequests {
  busy: boolean;
  error: string;
  notice: string;
  setError: (value: string) => void;
  setNotice: (value: string) => void;
  generation: MutableRefObject<number>;
  run: (work: () => Promise<void>) => Promise<void>;
}
/** Serializes picker requests; a newer generation discards stale responses and errors. */
export function useGuardedRequests(disabled: boolean): GuardedRequests {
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
      if (generation.current === token) setError(reportBuilderText("report-builder.requestFailedOrSelection"));
    } finally {
      locked.current = false;
      if (generation.current === token) setBusy(false);
    }
  }
  return { busy, error, notice, setError, setNotice, generation, run };
}

function outOfScope(r: AccountPickerRow, companyId: number, kind: AccountKind, inactive: boolean): boolean {
  return r.companyId !== companyId || r.accountKind !== kind || (!inactive && !r.active);
}
export function invalidAccountResults(
  items: readonly AccountPickerRow[],
  companyId: number,
  kind: AccountKind,
  inactive: boolean
): boolean {
  return (
    items.length > 100 ||
    new Set(items.map(accountIdentityKey)).size !== items.length ||
    items.some((r) => outOfScope(r, companyId, kind, inactive))
  );
}

export function useAccountSearch(
  catalog: MappingCatalog,
  adapter: MappingAdapter | undefined,
  requests: GuardedRequests
) {
  const [company, setCompany] = useState("");
  const [kind, setKind] = useState<AccountKind>("ledger");
  const [query, setQuery] = useState("");
  const [inactive, setInactive] = useState(false);
  const [rows, setRows] = useState<readonly AccountPickerRow[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const { generation, run } = requests;
  function clear() {
    generation.current++;
    setRows([]);
    setNext(null);
    requests.setError("");
    requests.setNotice("");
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
      if (invalidAccountResults(response.items, Number(company), kind, inactive))
        throw Error(reportBuilderText("report-builder.invalidAccountResult"));
      setRows(response.items);
      setNext(response.next);
    });
  }
  const filters = { company, setCompany, kind, setKind, query, setQuery, inactive, setInactive, clear };
  return { filters, rows, next, search };
}
export type AccountSearchFilterState = ReturnType<typeof useAccountSearch>["filters"];

interface SavedGroupOptions {
  catalog: MappingCatalog;
  adapter: MappingAdapter | undefined;
  members: ReportAccountIdentity[];
  onChange: (members: ReportAccountIdentity[]) => void;
  requests: GuardedRequests;
}
export function useSavedAccountGroups({ catalog, adapter, members, onChange, requests }: SavedGroupOptions) {
  const [groups, setGroups] = useState<readonly { id: string; name: string }[]>([]);
  const [groupNext, setGroupNext] = useState<string | null>(null);
  const [groupName, setGroupName] = useState("");
  const { generation, run } = requests;
  function browseGroups(cursor: string | null) {
    const listGroups = adapter?.listGroups;
    if (!listGroups) return;
    const token = generation.current;
    void run(async () => {
      const response = await listGroups.call(adapter, cursor);
      if (token === generation.current) {
        setGroups(response.items);
        setGroupNext(response.next);
      }
    });
  }
  function copyGroup(id: string) {
    const readGroup = adapter?.readGroup;
    if (!readGroup) return;
    const token = generation.current;
    void run(async () => {
      const group = await readGroup.call(adapter, id);
      if (group.archived) throw Error(reportBuilderText("report-builder.archivedGroup"));
      const copied = checkedMembers(group.members, catalog);
      if (token === generation.current) {
        onChange(copied);
        requests.setNotice(reportBuilderText("report-builder.groupMembersCopiedInto"));
      }
    });
  }
  function saveGroup() {
    const createGroup = adapter?.createGroup;
    if (!createGroup) return;
    const token = generation.current;
    void run(async () => {
      await createGroup.call(adapter, { name: groupName.trim(), members: checkedMembers(members, catalog) });
      if (token === generation.current) {
        setGroupName("");
        requests.setNotice(reportBuilderText("report-builder.groupCreated"));
      }
    });
  }
  return { groups, groupNext, groupName, setGroupName, browseGroups, copyGroup, saveGroup };
}
export type SavedAccountGroups = ReturnType<typeof useSavedAccountGroups>;
