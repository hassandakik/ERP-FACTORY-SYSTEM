import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
// Extracted from ./useFiscalCloseReviewState.tsx
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  defaultStart,
  read,
  root,
  type AuditHistory,
  type CloseHistory,
  type EquityAccounts,
  type Readiness,
  type ReviewKind,
  type ReviewPolicy,
} from "./FiscalCloseReviewTypes";
import { fiscalCloseReviewText as text } from "@/i18n/catalog/fiscal-close-review";
import { saveErrorToast } from "@/lib/saveErrorToast";

export function useFiscalCloseReviewState() {
  const { selectedCompany } = useCompany(),
    companyId = selectedCompany?.id;
  const { toast } = useToast(),
    client = useQueryClient();
  const [start, setStart] = useState(defaultStart);
  const [end, setEnd] = useState("");
  const [retainedId, setRetainedId] = useState("");
  const [reviewKind, setReviewKind] = useState<ReviewKind>("ACCOUNTING");
  const [note, setNote] = useState("");
  const [archiveReason, setArchiveReason] = useState("");
  const [closeNote, setCloseNote] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [tab, setTab] = useState<"readiness" | "signoffs" | "history" | "audit">("readiness");
  const [policyReason, setPolicyReason] = useState("");
  const [policyConfirm, setPolicyConfirm] = useState("");
  const params = new URLSearchParams({
    periodStartDate: start,
    periodEndDate: end,
    retainedEarningsAccountId: retainedId,
  });
  const canQuery = !!companyId && !!start && !!end && Number(retainedId) > 0;
  const accounts = useQuery<EquityAccounts>({
    queryKey: [root + "/equity-accounts", companyId],
    queryFn: () => read(root + "/equity-accounts"),
    enabled: !!companyId,
    retry: false,
  });
  const policy = useQuery<ReviewPolicy>({
    queryKey: [root + "/policy", companyId],
    queryFn: () => read(root + "/policy"),
    enabled: !!companyId,
    retry: false,
  });
  const readiness = useQuery<Readiness>({
    queryKey: [root + "/readiness", companyId, start, end, retainedId],
    queryFn: () => read(root + "/readiness?" + params.toString()),
    enabled: canQuery,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const history = useQuery<CloseHistory>({
    queryKey: [root + "/history", companyId],
    queryFn: () => read(root + "/history"),
    enabled: !!companyId && tab === "history",
    retry: false,
  });
  const audit = useQuery<AuditHistory>({
    queryKey: [root + "/audit", companyId],
    queryFn: () => read(root + "/audit"),
    enabled: !!companyId && tab === "audit",
    retry: false,
  });
  const data = readiness.data;
  const hasCurrent = useMemo(() => data?.signoffs.filter((x) => x.current) ?? [], [data]);
  const reviewHash = data?.evidenceHash ?? "";
  const onError = saveErrorToast(toast, { title: text("fiscal-close-review.fiscalReviewRefused") });
  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: [root + "/readiness"] }),
      client.invalidateQueries({ queryKey: [root + "/history"] }),
      client.invalidateQueries({ queryKey: [root + "/audit"] }),
      client.invalidateQueries({ queryKey: [root + "/policy"] }),
    ]);
  };
  const changePolicy = useMutation({
    mutationFn: async (enforce: boolean) => {
      const response = await apiRequest("POST", root + "/policy", {
        enforce,
        reason: policyReason,
      });
      return response.json();
    },
    onSuccess: async () => {
      toast({ title: text("fiscal-close-review.fiscalReviewRequirementUpdated") });
      setPolicyReason("");
      setPolicyConfirm("");
      await refresh();
    },
    onError,
  });
  const signoff = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("POST", root + "/signoffs", {
        periodStartDate: start,
        periodEndDate: end,
        retainedEarningsAccountId: Number(retainedId),
        evidenceHash: reviewHash,
        reviewKind,
        note,
      });
      return response.json();
    },
    onSuccess: async () => {
      toast({ title: text("fiscal-close-review.independentReviewRecorded") });
      setNote("");
      await refresh();
    },
    onError,
  });
  const revoke = useMutation({
    mutationFn: async (id: number) => {
      const response = await apiRequest("POST", root + "/signoffs/" + id + "/revoke", {
        reason: archiveReason,
      });
      return response.json();
    },
    onSuccess: async () => {
      toast({ title: text("fiscal-close-review.reviewRevokedWithAudit") });
      setArchiveReason("");
      await refresh();
    },
    onError,
  });
  const closeMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("POST", root + "/close", {
        periodStartDate: start,
        periodEndDate: end,
        retainedEarningsAccountId: Number(retainedId),
        evidenceHash: reviewHash,
        notes: closeNote || undefined,
      });
      return response.json();
    },
    onSuccess: async ({ closingVoucherId }: { closingVoucherId: number }) => {
      toast({
        title: text("fiscal-close-review.reviewedFiscalClosePosted"),
        description: text("fiscal-close-review.originalFiscalCloseEnginePosted", { closingVoucherId }),
      });
      setConfirmText("");
      setCloseNote("");
      await refresh();
    },
    onError,
  });
  const yes = (x: boolean) => (x ? text("fiscal-close-review.installed") : text("fiscal-close-review.missingDisabled"));
  return {
    accounts,
    archiveReason,
    audit,
    canQuery,
    changePolicy,
    closeMutation,
    closeNote,
    confirmText,
    data,
    end,
    hasCurrent,
    history,
    note,
    policy,
    policyConfirm,
    policyReason,
    readiness,
    retainedId,
    reviewKind,
    revoke,
    selectedCompany,
    setArchiveReason,
    setCloseNote,
    setConfirmText,
    setEnd,
    setNote,
    setPolicyConfirm,
    setPolicyReason,
    setRetainedId,
    setReviewKind,
    setStart,
    setTab,
    signoff,
    start,
    tab,
    yes,
  };
}

export function FiscalCloseReviewCardSectionContent({
  accounts,
  end,
  retainedId,
  setConfirmText,
  setEnd,
  setRetainedId,
  setStart,
  start,
}: Pick<
  Pick<
    ReturnType<typeof useFiscalCloseReviewState>,
    | "accounts"
    | "canQuery"
    | "data"
    | "end"
    | "readiness"
    | "retainedId"
    | "setConfirmText"
    | "setEnd"
    | "setRetainedId"
    | "setStart"
    | "start"
  >,
  "accounts" | "end" | "retainedId" | "setConfirmText" | "setEnd" | "setRetainedId" | "setStart" | "start"
>) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div>
        <Label htmlFor="review-period-start">{text("fiscal-close-review.periodBegins")}</Label>
        <Input
          id="review-period-start"
          type="date"
          value={start}
          onChange={(v) => {
            setStart(v.target.value);
            setConfirmText("");
          }}
        />
      </div>
      <div>
        <Label htmlFor="review-period-end">{text("fiscal-close-review.periodEnds")}</Label>
        <Input
          id="review-period-end"
          type="date"
          value={end}
          onChange={(v) => {
            setEnd(v.target.value);
            setConfirmText("");
          }}
        />
      </div>
      <div>
        <Label>{text("fiscal-close-review.existingRetainedEarningsEquity")}</Label>
        <UnifiedAccountPicker
          value={retainedId || "__none__"}
          onChange={(value) => {
            setRetainedId(value === "__none__" ? "" : value);
            setConfirmText("");
          }}
          options={[
            { value: "__none__", name: text("fiscal-close-review.selectAnActiveEquity") },
            ...(accounts.data?.accounts ?? []).map((a) => ({ value: String(a.id), name: a.name })),
          ]}
          placeholder={text("fiscal-close-review.selectAnActiveEquity")}
          ariaLabel={text("fiscal-close-review.existingRetainedEarningsEquity")}
          className="h-10"
        />
        {accounts.isError && (
          <p className="text-xs text-destructive">{text("fiscal-close-review.unableToListExisting")}</p>
        )}
      </div>
    </div>
  );
}
