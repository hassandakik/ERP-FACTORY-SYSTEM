import { retryVoucherRead } from "./retryVoucherRead";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { addMonths, endOfMonth, parseISO } from "date-fns";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { coverageEnd } from "@shared/splitCoverage";
import type { AuthMe } from "@shared/apiTypes";
import type { SplitVoucherInput } from "@shared/splitVoucherSchedule";
import { buildSplitEditorInput, type Workspace, type SplitEditorOptions } from "./splitVoucherPlanInput";
import { API } from "@/lib/api/endpoints";
import { splitVoucherPaths } from "@/lib/api/splitVoucherPaths";
import { toIsoLocalDate } from "@/lib/format/dates";
import { apiRequest } from "@/lib/queryClient";
import { useSaveAction } from "@/hooks/use-save-action";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";
import { useToast } from "@/hooks/use-toast";
import type { SplitEditorSource } from "./splitVoucherEditorSource";

export function defaultSplitEnd(start: string, months: number) {
  return toIsoLocalDate(endOfMonth(addMonths(parseISO(start), months - 1)));
}

function useSplitScheduleState(date: string) {
  const [enabled, setEnabled] = useState(false);
  const [history, setHistory] = useState(false);
  const [mode, setMode] = useState<SplitVoucherInput["mode"]>("prepaid");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [months, setMonths] = useState(12);
  const [prepaid, setPrepaid] = useState("");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const startDate = start || date;
  const coverageMonths = mode === "prepaid" && !end ? months : undefined;
  const endDate = end || (coverageMonths ? coverageEnd(startDate, coverageMonths) : defaultSplitEnd(startDate, months));
  function reset() {
    setEnabled(false);
    setStart("");
    setEnd("");
    setMonths(12);
    setPrepaid("");
    setRequestId(crypto.randomUUID());
  }
  return {
    enabled,
    setEnabled,
    history,
    setHistory,
    mode,
    setMode: (value: SplitVoucherInput["mode"]) => {
      setMode(value);
      setEnd("");
    },
    coverageMonths,
    startDate,
    setStart: (value: string) => {
      setStart(value);
      setEnd("");
    },
    endDate,
    setEnd,
    months,
    setMonths: (value: number) => {
      setMonths(value);
      setEnd("");
    },
    prepaid,
    setPrepaid,
    requestId,
    reset,
  };
}

export function useSplitVoucherForm(options: SplitEditorOptions) {
  const { companyId, voucherType, editId, source, available, supported, onSaved } = options;
  const { t } = useModuleTranslation(vouchersCatalog);
  const { toast } = useToast();
  const state = useSplitScheduleState(source.date);
  const { allowed, queryKey, workspace } = useSplitWorkspace(companyId, available, state.enabled || state.history);
  const preview = buildSplitEditorInput(options, state, workspace.data, source);
  const canSave = allowed && !editId && supported && !!preview.readyInput && !workspace.isError;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const { save, cancel } = useSplitVoucherActions(companyId, queryKey, () => {
    if (!mounted.current) return;
    state.reset();
    onSaved();
  });
  function submit(current: SplitEditorSource) {
    const checked = buildSplitEditorInput(options, state, workspace.data, current);
    if (!canSave || !checked.readyInput || save.isPending) {
      toast({ title: t("vouchers.saveFailed"), description: t("vouchers.splitEditorInvalid"), variant: "destructive" });
      return;
    }
    save.mutate(checked.readyInput);
  }
  return {
    ...state,
    ...preview,
    workspace,
    allowed,
    canSave,
    save,
    cancel,
    submit,
    editId,
    voucherType,
    supported,
    source,
  };
}

function useSplitWorkspace(companyId: number, available: boolean, open: boolean) {
  const { data: user } = useQuery<AuthMe>({ queryKey: [API.auth.me.path] });
  const role = user?.currentRole ?? user?.role;
  const allowed = available && companyId > 0 && hasRolePermission(role, "system.admin");
  const queryKey = [splitVoucherPaths.plans, companyId];
  const workspace = useQuery<Workspace>({
    queryKey,
    queryFn: async () => (await apiRequest("GET", splitVoucherPaths.ofCompany(companyId))).json(),
    retry: retryVoucherRead,
    enabled: allowed && open,
  });
  return { allowed, queryKey, workspace };
}

function useSplitVoucherActions(companyId: number, queryKey: readonly unknown[], onSaved: () => void) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const save = useSaveAction({
    mutationFn: async (data: SplitVoucherInput) => (await apiRequest("POST", splitVoucherPaths.plans, data)).json(),
    invalidate: [
      queryKey,
      [API.vouchers.root.path],
      [API.daybook.root.path],
      [API.factory.daybook.path],
      [API.accounts.all.path],
      [API.stats.netProfit.path],
      [API.ledgerAccounts.list.path],
      [API.bankAccounts.list.path],
    ],
    waitForRefresh: true,
    success: t("vouchers.splitSaved"),
    errorTitle: t("vouchers.saveFailed"),
    onSaved,
  });
  const cancel = useSaveAction({
    mutationFn: async (id: number) => (await apiRequest("POST", splitVoucherPaths.cancel, { companyId, id })).json(),
    invalidate: [queryKey],
    waitForRefresh: true,
    success: t("vouchers.cancelled"),
    errorTitle: t("vouchers.saveFailed"),
  });
  return { save, cancel };
}
export type SplitVoucherFormModel = ReturnType<typeof useSplitVoucherForm>;
