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

/** Load, edit and save one person's individual access in the signed-in company. */
export function useIndividualAccessState(userId: string | undefined) {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id ?? null;
  const { language } = useApplicationLanguage();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const tr = (key: IndividualAccessTranslationKey) => translateIndividualAccessText(key, language);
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
        // 404: the person has no role in the current company.
        if ((error as { status?: number } | null)?.status === 404) return null;
        throw new Error(tr("loadFailed"), { cause: error });
      }
    },
  });

  const saved = useMemo(
    () => new Map((query.data?.overrides ?? []).map((row) => [row.featureKey, row.enabled])),
    [query.data]
  );
  const [draft, setDraft] = useState<Map<string, boolean>>(new Map());
  const [reason, setReason] = useState("");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [onlyChanged, setOnlyChanged] = useState(false);

  useEffect(() => {
    setDraft(new Map(saved));
  }, [saved]);

  const data = query.data;
  const role = data?.role ?? "";
  const editable = !!data && data.eligible && !data.self;

  const rows: IndividualAccessRow[] = useMemo(() => {
    if (!data?.eligible) return [];
    const notApplied = new Set(data.overrides.filter((row) => !row.applied).map((row) => row.featureKey));
    return userOverrideCatalog(role).map((entry) => {
      const roleAllowed = data.roleAllowed[entry.key] ?? false;
      const value = draft.get(entry.key);
      const allowRefusal = userOverrideRefusal(role, entry.key, true);
      const blocked = value !== undefined && userOverrideRefusal(role, entry.key, value) !== null;
      return {
        entry,
        roleAllowed,
        choice: choiceOf(value),
        nowAllowed: value === undefined || blocked ? roleAllowed : value,
        changed: value !== saved.get(entry.key),
        allowRefusal,
        notApplied: notApplied.has(entry.key),
      };
    });
  }, [data, draft, role, saved]);

  const needle = search.trim().toLowerCase();
  const visibleRows = rows.filter(
    (row) =>
      (typeFilter === "all" || row.entry.type === typeFilter) &&
      (!onlyChanged || row.choice !== "inherit") &&
      (!needle ||
        row.entry.label.toLowerCase().includes(needle) ||
        row.entry.group.toLowerCase().includes(needle) ||
        row.entry.key.includes(needle))
  );

  const changeCount = rows.filter((row) => row.changed).length;
  const activeCount = saved.size;

  const setChoice = (featureKey: string, choice: IndividualChoice) => {
    if (!editable) return;
    if (choice === "allow" && userOverrideRefusal(role, featureKey, true) !== null) return;
    setDraft((previous) => {
      const next = new Map(previous);
      if (choice === "inherit") next.delete(featureKey);
      else next.set(featureKey, choice === "allow");
      return next;
    });
  };

  const save = useMutation({
    mutationFn: async () => {
      const overrides = [...draft].map(([featureKey, enabled]) => ({ featureKey, enabled }));
      const body = reason.trim() ? { overrides, reason: reason.trim() } : { overrides };
      const res = await apiRequest("PUT", endpoint, body);
      return (await res.json()) as IndividualAccessResponse;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKey, updated);
      setReason("");
      toast({ title: tr("savedTitle"), description: tr("savedDescription") });
    },
    onError: (error: Error) => {
      toast({ title: tr("saveFailed"), description: error.message, variant: "destructive" });
    },
  });

  return {
    tr,
    query,
    data,
    role,
    editable,
    rows,
    visibleRows,
    changeCount,
    activeCount,
    search,
    setSearch,
    typeFilter,
    setTypeFilter,
    onlyChanged,
    setOnlyChanged,
    reason,
    setReason,
    setChoice,
    discard: () => setDraft(new Map(saved)),
    clearAll: () => setDraft(new Map()),
    save,
    refusalText: (refusal: UserOverrideRefusal) => tr(REFUSAL_TEXT[refusal]),
  };
}

export type IndividualAccessState = ReturnType<typeof useIndividualAccessState>;
