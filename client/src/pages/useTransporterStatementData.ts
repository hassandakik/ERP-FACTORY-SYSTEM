// Extracted from ./TransporterStatementModel.tsx
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { ClientErrorLike } from "@/lib/clientError";
import { useState, useMemo, type SetStateAction } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { authenticatedUserQueryOptions } from "@/contracts/sessionQueryContracts";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useCompany } from "@/contexts/CompanyContext";
import { assertCompanyReadSnapshot, captureCompanyReadSnapshot, companyReadAbortError } from "@/lib/companyCacheScope";
import { useDateFormat } from "@/contexts/DateFormatContext";
import type { StatementResponse, Transporter } from "./transporterstatement/types";
import { monthAgo, today } from "./transporterstatement/utils";
import { isExistingRecordReadOnlyRole } from "@shared/createOnlyRolePolicy";

export function useTransporterStatementData() {
  const { toast } = useToast();
  const { data: viewer } = useQuery(authenticatedUserQueryOptions());
  const role = viewer?.currentRole ?? viewer?.role;
  const isTester = hasRolePermission(role, "restricted.erp_tester");
  const isViewer = isExistingRecordReadOnlyRole(role);
  const queryClient = useQueryClient();
  const { formatDisplayDate: formatDate } = useDateFormat();

  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const accountScope = JSON.stringify([viewer?.id, role, companyId]);
  const [selection, setSelection] = useState({ scope: accountScope, id: "" });
  const selectedAccountId = selection.scope === accountScope ? selection.id : "";
  function setSelectedAccountId(value: SetStateAction<string>) {
    setSelection((prev) => ({
      scope: accountScope,
      id: typeof value === "function" ? value(prev.scope === accountScope ? prev.id : "") : value,
    }));
  }
  const [dateFrom, setDateFrom] = useState(monthAgo());
  const [dateTo, setDateTo] = useState(today());

  // Load Loans accounts
  const { data: transporters = [], isLoading: loadingTransporters } = useQuery<Transporter[]>({
    queryKey: ["/api/transporter-statement/transporters", accountScope],
    enabled: !!viewer && companyId !== undefined,
  });

  // Load statement
  const {
    data: statement,
    isLoading: loadingStatement,
    isFetching,
    isError: statementError,
    error: statementErrorObj,
  } = useQuery<StatementResponse>({
    queryKey: ["/api/transporter-statement", selectedAccountId, "statement", dateFrom, dateTo, accountScope],
    queryFn: async ({ signal }) => {
      const scope = captureCompanyReadSnapshot();
      if (scope.companyId !== companyId) throw companyReadAbortError();
      assertCompanyReadSnapshot(scope);
      const params = new URLSearchParams();
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      const r = await fetch(`/api/transporter-statement/${selectedAccountId}/statement?${params}`, {
        credentials: "include",
        signal,
      });
      if (!r.ok) {
        const body = await r.json().catch(() => ({}));
        throw new Error(body?.message ?? `Server error ${r.status}`);
      }
      const body: StatementResponse = await r.json();
      assertCompanyReadSnapshot(scope);
      if (String(body.account?.id) !== selectedAccountId || !Array.isArray(body.rows))
        throw new Error("The server did not return the selected statement.");
      return body;
    },
    enabled: !!viewer && companyId !== undefined && !!selectedAccountId,
  });

  // Settings mutation callback
  function handleSettingsSaved() {
    queryClient.invalidateQueries({
      queryKey: ["/api/transporter-statement", selectedAccountId, "statement"],
    });
  }

  // Due date mutation
  const dueDateMutation = useMutation({
    mutationFn: ({ entryId, dueDate }: { entryId: number; dueDate: string | null }) =>
      apiRequest("PUT", `/api/transporter-entry-due-dates/${entryId}`, { dueDate }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["/api/transporter-statement", selectedAccountId, "statement"],
      });
    },
    onError: (err: ClientErrorLike) => {
      toast({ title: "Failed to save due date", description: err?.message, variant: "destructive" });
    },
  });

  function handleDueDateSave(entryId: number, dueDate: string | null) {
    if (isViewer) return;
    dueDateMutation.mutate({ entryId, dueDate });
  }

  const [waSending, setWaSending] = useState(false);
  const [pdfExporting, setPdfExporting] = useState(false);

  // Summary stats — must be declared before buildCapture (used in its dep array)
  const stats = useMemo(() => {
    if (!statement) return null;
    let totalDebit = 0;
    let totalCredit = 0;
    let totalPaid = 0;
    let overdueCount = 0;
    const now = today();
    for (const r of statement.rows ?? []) {
      totalDebit += parseFloat(r.debit || "0");
      totalCredit += parseFloat(r.credit || "0");
      totalPaid += parseFloat(r.paidAmount || "0");
      if (r.dateToBePaid && r.dateToBePaid < now && r.status && r.status !== "paid") {
        overdueCount++;
      }
    }
    return { totalDebit, totalCredit, totalPaid, overdueCount };
  }, [statement]);
  return {
    toast,
    isTester,
    isViewer,
    queryClient,
    formatDate,
    selectedAccountId,
    statementFilterScope: JSON.stringify([accountScope, selectedAccountId, dateFrom, dateTo]),
    setSelectedAccountId,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    transporters,
    loadingTransporters,
    statement,
    loadingStatement,
    isFetching,
    statementError,
    statementErrorObj,
    handleSettingsSaved,
    handleDueDateSave,
    waSending,
    setWaSending,
    pdfExporting,
    setPdfExporting,
    stats,
  };
}
