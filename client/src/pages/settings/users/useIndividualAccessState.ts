import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import {
  translateIndividualAccessText,
  type IndividualAccessTranslationKey,
} from "@/i18n/individualAccessTranslations";
import { userOverrideCatalog, userOverrideRefusal, type UserOverrideRefusal } from "@shared/userAccessOverrides";
import type { PermissionEntry, PermissionType } from "@shared/permissionConfig";

export type IndividualChoice = "inherit" | "allow" | "deny";

export interface IndividualAccessResponse {
  userId: string;
  companyId: number;
  role: string;
  eligible: boolean;
  ineligibleReason: "system_role" | "pos_role" | "unknown_role" | null;
  customType?: string;
  self: boolean;
  overrides: Array<{ featureKey: string; enabled: boolean; applied: boolean; reason: string | null }>;
  roleAllowed: Record<string, boolean>;
  effectiveAllowed: Record<string, boolean>;
}

export interface IndividualAccessRow {
  entry: PermissionEntry;
  roleAllowed: boolean;
  choice: IndividualChoice;
  nowAllowed: boolean;
  changed: boolean;
  allowRefusal: UserOverrideRefusal | null;
  notApplied: boolean;
}

export type TypeFilter = "all" | Exclude<PermissionType, "pos">;

const REFUSAL_TEXT: Record<UserOverrideRefusal, IndividualAccessTranslationKey> = {
  unknown_key: "loadFailed",
  never_granted: "neverGranted",
  read_only_role_action: "readOnlyAction",
  tester_settings: "testerSettings",
};

function choiceOf(enabled: boolean | undefined): IndividualChoice {
  return enabled === undefined ? "inherit" : enabled ? "allow" : "deny";
}

type Translate = (key: IndividualAccessTranslationKey) => string;

/** What the role gives, the staged choice and what applies with it, for every catalog key. */
function buildRows(
  data: IndividualAccessResponse | null | undefined,
  draft: ReadonlyMap<string, boolean>,
  saved: ReadonlyMap<string, boolean>
): IndividualAccessRow[] {
  if (!data?.eligible) return [];
  const role = data.role;
  const notApplied = new Set(data.overrides.filter((row) => !row.applied).map((row) => row.featureKey));
  return userOverrideCatalog(role).map((entry) => {
    const roleAllowed = data.roleAllowed[entry.key] ?? false;
    const value = draft.get(entry.key);
    const blocked = value !== undefined && userOverrideRefusal(role, entry.key, value) !== null;
    return {
      entry,
      roleAllowed,
      choice: choiceOf(value),
      nowAllowed: value === undefined || blocked ? roleAllowed : value,
      changed: value !== saved.get(entry.key),
      allowRefusal: userOverrideRefusal(role, entry.key, true),
      notApplied: notApplied.has(entry.key),
    };
  });
}

function matchesSearch(row: IndividualAccessRow, needle: string): boolean {
  return (
    !needle ||
    row.entry.label.toLowerCase().includes(needle) ||
    row.entry.group.toLowerCase().includes(needle) ||
    row.entry.key.includes(needle)
  );
}

/** The person's access in the signed-in company; null when they have no role there (404). */
function useIndividualAccessQuery(userId: string | undefined, tr: Translate) {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id ?? null;
  const endpoint = `/api/user-feature-overrides/${userId ?? ""}`;
  const queryKey = companyQueryKey(endpoint, companyId);
  const query = useQuery<IndividualAccessResponse | null>({
    queryKey,
    enabled: !!userId && !!companyId,
    retry: false,
    queryFn: async () => {
      try {
        const res = await apiRequest("GET", endpoint);
        return (await res.json()) as IndividualAccessResponse;
      } catch (error) {
        if ((error as { status?: number } | null)?.status === 404) return null;
        throw new Error(tr("loadFailed"), { cause: error });
      }
    },
  });
  return { query, endpoint, queryKey };
}

/** Save the complete staged list (and reason); the response replaces the cached access. */
function useIndividualAccessSave(input: {
  endpoint: string;
  queryKey: readonly unknown[];
  draft: ReadonlyMap<string, boolean>;
  reason: string;
  onSaved: () => void;
  tr: Translate;
}) {
  const { endpoint, queryKey, draft, reason, onSaved, tr } = input;
  const { toast } = useToast();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const overrides = [...draft].map(([featureKey, enabled]) => ({ featureKey, enabled }));
      const body = reason.trim() ? { overrides, reason: reason.trim() } : { overrides };
      const res = await apiRequest("PUT", endpoint, body);
      return (await res.json()) as IndividualAccessResponse;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKey, updated);
      onSaved();
      toast({ title: tr("savedTitle"), description: tr("savedDescription") });
    },
    onError: (error: Error) => {
      toast({ title: tr("saveFailed"), description: error.message, variant: "destructive" });
    },
  });
}

/** Load, edit and save one person's individual access in the signed-in company. */
export function useIndividualAccessState(userId: string | undefined) {
  const { language } = useApplicationLanguage();
  const tr: Translate = (key) => translateIndividualAccessText(key, language);
  const { query, endpoint, queryKey } = useIndividualAccessQuery(userId, tr);
  const data = query.data;
  const saved = useMemo(() => new Map((data?.overrides ?? []).map((row) => [row.featureKey, row.enabled])), [data]);
  const [draft, setDraft] = useState<Map<string, boolean>>(new Map());
  const [reason, setReason] = useState("");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [onlyChanged, setOnlyChanged] = useState(false);
  useEffect(() => setDraft(new Map(saved)), [saved]);

  const role = data?.role ?? "";
  const editable = !!data && data.eligible && !data.self && !data.customType;
  const rows = useMemo(() => buildRows(data, draft, saved), [data, draft, saved]);
  const needle = search.trim().toLowerCase();
  const visibleRows = rows.filter(
    (row) =>
      (typeFilter === "all" || row.entry.type === typeFilter) &&
      (!onlyChanged || row.choice !== "inherit") &&
      matchesSearch(row, needle)
  );
  const setChoice = (featureKey: string, choice: IndividualChoice) => {
    if (!editable || (choice === "allow" && userOverrideRefusal(role, featureKey, true) !== null)) return;
    setDraft((previous) => {
      const next = new Map(previous);
      if (choice === "inherit") next.delete(featureKey);
      else next.set(featureKey, choice === "allow");
      return next;
    });
  };
  const save = useIndividualAccessSave({ endpoint, queryKey, draft, reason, onSaved: () => setReason(""), tr });

  return {
    tr,
    query,
    data,
    role,
    editable,
    rows,
    visibleRows,
    save,
    setChoice,
    search,
    setSearch,
    typeFilter,
    setTypeFilter,
    onlyChanged,
    setOnlyChanged,
    reason,
    setReason,
    changeCount: rows.filter((row) => row.changed).length,
    activeCount: saved.size,
    discard: () => setDraft(new Map(saved)),
    clearAll: () => setDraft(new Map()),
    refusalText: (refusal: UserOverrideRefusal) => tr(REFUSAL_TEXT[refusal]),
  };
}

export type IndividualAccessState = ReturnType<typeof useIndividualAccessState>;
