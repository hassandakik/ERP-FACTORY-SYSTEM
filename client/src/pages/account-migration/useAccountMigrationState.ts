// Extracted from ./AccountMigration.tsx to keep that module under the source-size cap.
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import type { Company, LedgerAccount } from "@shared/schema";
import type { ExecuteResult, PendingMigration, PreviewResult } from "./AccountMultiSelect";
import { accountMigrationText as text } from "@/i18n/catalog/account-migration";
import { doneToast, errorToast } from "@/lib/errorToast";
import { isHandledGlobally, saveErrorToast } from "@/lib/saveErrorToast";
import { useSaveAction } from "@/hooks/use-save-action";

export function useAccountMigrationState() {
  const { toast } = useToast();

  const [srcCompanyId, setSrcCompanyId] = useState<string>("");
  const [destCompanyId, setDestCompanyId] = useState<string>("");
  const [selectedAccountIds, setSelectedAccountIds] = useState<number[]>([]);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [freightHandoverMode, setFreightHandoverMode] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [undoTarget, setUndoTarget] = useState<PendingMigration | null>(null);

  const {
    data: companies = [],
    isLoading: loadingCompanies,
    isError: companiesError,
    refetch: refetchCompanies,
  } = useQuery<Company[]>({
    queryKey: ["/api/admin/account-migration/companies"],
    queryFn: async () => {
      const res = await fetch("/api/admin/account-migration/companies", {
        credentials: "include",
        cache: "no-store",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || text("account-migration.failedToLoadCompanies", { status: res.status }));
      }
      const body = await res.json();
      return Array.isArray(body) ? body : Array.isArray(body?.companies) ? body.companies : [];
    },
    staleTime: 0,
  });

  const {
    data: srcAccounts = [],
    isLoading: loadingSrcAccounts,
    isError: srcAccountsError,
    error: srcAccountsQueryError,
    refetch: refetchSrcAccounts,
  } = useQuery<LedgerAccount[]>({
    queryKey: ["/api/admin/account-migration/accounts", srcCompanyId],
    queryFn: async () => {
      const res = await fetch(`/api/admin/account-migration/accounts/${encodeURIComponent(srcCompanyId)}`, {
        credentials: "include",
        cache: "no-store",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || text("account-migration.failedToLoadAccounts", { status: res.status }));
      }
      const body = await res.json();
      return Array.isArray(body) ? body : Array.isArray(body?.accounts) ? body.accounts : [];
    },
    enabled: !!srcCompanyId,
  });

  const {
    data: pendingMigrationsResponse,
    isLoading: loadingPending,
    isError: pendingError,
    refetch: refetchPendingMigrations,
  } = useQuery<PendingMigration[]>({
    queryKey: ["/api/admin/account-migration/pending"],
    queryFn: async () => {
      const res = await fetch("/api/admin/account-migration/pending", {
        credentials: "include",
        cache: "no-store",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || text("account-migration.failedToLoadActive", { status: res.status }));
      }
      // Keep only well-formed rows: a malformed payload must not crash the page.
      const data: unknown = await res.json();
      return Array.isArray(data) ? data.filter(isPendingMigration) : [];
    },
    staleTime: 0,
  });

  const pendingMigrations: PendingMigration[] = Array.isArray(pendingMigrationsResponse)
    ? pendingMigrationsResponse
    : [];

  const previewMutation = useSaveAction({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/admin/account-migration/preview", {
        accountIds: selectedAccountIds,
        srcCompanyId: parseInt(srcCompanyId),
        destCompanyId: parseInt(destCompanyId),
        ...(freightHandoverMode ? { mode: "properties-freight-handover" } : {}),
      });
      return res.json() as Promise<PreviewResult>;
    },
    onSaved: (data) => matchesSelection(data, srcCompanyId, destCompanyId, selectedAccountIds) && setPreview(data),
    errorTitle: text("account-migration.previewFailed"),
  });

  const executeMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/admin/account-migration/execute", {
        accountIds: selectedAccountIds,
        srcCompanyId: parseInt(srcCompanyId),
        destCompanyId: parseInt(destCompanyId),
        ...(preview?.freightHandover ? { expectedFreightHandoverDigest: preview.freightHandover.digest } : {}),
      });
      return res.json() as Promise<ExecuteResult>;
    },
    onSuccess: (data) => {
      void refetchPendingMigrations();
      setConfirmOpen(false);
      setPreview(null);
      setSelectedAccountIds([]);
      setSrcCompanyId("");
      setDestCompanyId("");
      setFreightHandoverMode(false);
      toast(doneToast(text("account-migration.migrationComplete"), migrationSummary(data)));
    },
    onError: (err: Error) => {
      if (isHandledGlobally(err)) return;
      setConfirmOpen(false);
      toast(errorToast(text("account-migration.migrationFailed"), err.message));
    },
  });

  const undoMutation = useMutation({
    mutationFn: async () => {
      if (!undoTarget) throw new Error(text("account-migration.selectAMigrationTo"));
      const res = await apiRequest("POST", "/api/admin/account-migration/undo", {
        accounts: undoTarget.accounts.map((a) => ({
          accountId: a.accountId,
          originalCode: a.originalCode,
        })),
        movedVoucherIds: undoTarget.movedVoucherIds,
        srcCompanyId: undoTarget.srcCompanyId,
        destCompanyId: undoTarget.destCompanyId,
      });
      return res.json();
    },
    onSuccess: () => {
      const returnedCount = undoTarget?.accounts.length ?? 0;
      setUndoTarget(null);
      void refetchPendingMigrations();
      toast(
        doneToast(
          text("account-migration.accountMovedBack"),
          text("account-migration.accountsReturnedToThe", { count: returnedCount, returnedCount })
        )
      );
    },
    onError: saveErrorToast(toast, { title: text("account-migration.moveBackFailed") }),
  });

  const srcCompany = companies.find((c) => String(c.id) === srcCompanyId);
  const destCompany = companies.find((c) => String(c.id) === destCompanyId);
  const canPreview =
    !!srcCompanyId && !!destCompanyId && selectedAccountIds.length > 0 && srcCompanyId !== destCompanyId;
  return {
    freightHandoverMode,
    setFreightHandoverMode,
    canPreview,
    companies,
    companiesError,
    confirmOpen,
    destCompany,
    destCompanyId,
    executeMutation,
    loadingCompanies,
    loadingPending,
    loadingSrcAccounts,
    pendingError,
    pendingMigrations,
    preview,
    previewMutation,
    refetchCompanies,
    refetchPendingMigrations,
    refetchSrcAccounts,
    selectedAccountIds,
    setConfirmOpen,
    setDestCompanyId,
    setPreview,
    setSelectedAccountIds,
    setSrcCompanyId,
    setUndoTarget,
    srcAccounts,
    srcAccountsError,
    srcAccountsQueryError,
    srcCompany,
    srcCompanyId,
    undoMutation,
    undoTarget,
  };
}

/** A preview that arrives after the choice was changed describes something else, and must not be the one confirmed. */
function matchesSelection(preview: PreviewResult, srcId: string, destId: string, accountIds: number[]) {
  const previewed = preview.accounts.map((item) => item.account.id).sort((a, b) => a - b);
  const chosen = [...accountIds].sort((a, b) => a - b);
  return (
    String(preview.srcCompany.id) === srcId &&
    String(preview.destCompany.id) === destId &&
    previewed.join() === chosen.join()
  );
}

const isPendingMigration = (row: unknown): row is PendingMigration =>
  !!row && typeof row === "object" && Array.isArray((row as PendingMigration).accounts);

function migrationSummary(data: ExecuteResult): string {
  if (data.freightHandover)
    return text("account-migration.freightAccountCarriedTo", {
      auditEventId: data.auditEventId,
      count: String(data.tradeIds?.length ?? 0),
    });
  const count = data.accounts.length;
  return text("account-migration.accountsMovedWithEntries", { count, count2: count, totalEntries: data.totalEntries });
}
