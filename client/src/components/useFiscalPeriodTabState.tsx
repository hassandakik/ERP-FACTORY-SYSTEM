import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
// Extracted from ./FiscalPeriodTab.tsx to keep that module under the source-size cap.
import type { ClientErrorLike } from "@/lib/clientError";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@/lib/form-resolver";
import { z } from "zod";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useDateFormat } from "@/contexts/DateFormatContext";
import type { FiscalPeriodClosure, LedgerAccount } from "@shared/schema";
import type { Serialized } from "@shared/apiTypes";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";
import { fiscalCloseSchema } from "./fiscalCloseSchema";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { fiscalPeriodCatalog } from "@/i18n/catalog/fiscal-period";

type FiscalCloseFormData = z.infer<typeof fiscalCloseSchema>;

export interface FiscalPeriodTabProps {
  currentCompanyId: number | undefined;
  userRole: string | undefined;
}

export function useFiscalPeriodTabState({ currentCompanyId, userRole }: FiscalPeriodTabProps) {
  const { t } = useModuleTranslation(fiscalPeriodCatalog);
  const { toast } = useToast();
  const { formatDisplayDate } = useDateFormat();
  const [isConfirmDialogOpen, setIsConfirmDialogOpen] = useState(false);
  const [pendingFormData, setPendingFormData] = useState<FiscalCloseFormData | null>(null);

  const isAuthorized = hasRolePermission(userRole, "company.privileged");

  // Fetch Equity ledger accounts for the current company
  const { data: equityAccounts = [], isLoading: isLoadingAccounts } = useQuery<Serialized<LedgerAccount>[]>({
    queryKey: [API.ledgerAccounts.list.path, { companyId: currentCompanyId, accountType: "Equity" }],
    queryFn: async () => {
      if (!currentCompanyId) return [];
      const response = await fetch(`/api/ledger-accounts?accountType=Equity`);
      if (!response.ok) throw new Error("Failed to fetch equity accounts");
      const allAccounts: Serialized<LedgerAccount>[] = await response.json();
      return allAccounts.filter((acc) => acc.companyId === currentCompanyId);
    },
    enabled: !!currentCompanyId,
  });

  // Fetch fiscal period closures for the current company
  const {
    data: closures = [],
    isLoading: isLoadingClosures,
    isError: isClosuresError,
    refetch: refetchClosures,
  } = useQuery<Serialized<FiscalPeriodClosure>[]>({
    queryKey: ["/api/fiscal-period/closures", { companyId: currentCompanyId }],
    enabled: !!currentCompanyId,
  });

  const form = useForm<FiscalCloseFormData>({
    resolver: zodResolver(fiscalCloseSchema),
    defaultValues: {
      periodStartDate: "",
      periodEndDate: "",
      retainedEarningsAccountId: "",
      notes: "",
    },
  });

  const closePeriodMutation = useMutation({
    mutationFn: async (data: FiscalCloseFormData) => {
      const res = await apiRequest("POST", "/api/fiscal-period/close", {
        ...data,
        retainedEarningsAccountId: parseInt(data.retainedEarningsAccountId),
      });
      return await res.json();
    },
    onSuccess: () => {
      toast({ title: t("fiscal-period.fiscalPeriodClosed"), description: t("fiscal-period.fiscalPeriod") });
      // Invalidate relevant queries
      void queryClient.invalidateQueries({ queryKey: ["/api/fiscal-period/closures"] });
      void queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      form.reset();
      setIsConfirmDialogOpen(false);
      setPendingFormData(null);
    },
    onError: (error: ClientErrorLike) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({
        variant: "destructive",
        title: t("fiscal-period.updateFailed"),
        description: error.message || t("fiscal-period.failedCloseFiscal"),
      });
      setIsConfirmDialogOpen(false);
      setPendingFormData(null);
    },
  });

  const canReopen = hasRolePermission(userRole, "system.admin");
  const [reopenTarget, setReopenTarget] = useState<Serialized<FiscalPeriodClosure> | null>(null);
  const [reopenReason, setReopenReason] = useState("");

  const reopenPeriodMutation = useMutation({
    mutationFn: async ({ closureId, reason }: { closureId: number; reason: string }) => {
      const res = await apiRequest("POST", `/api/fiscal-period/${closureId}/reopen`, { reason });
      return await res.json();
    },
    onSuccess: () => {
      toast({ title: t("fiscal-period.fiscalPeriodReopened"), description: t("fiscal-period.periodOpenAgain") });
      void queryClient.invalidateQueries({ queryKey: ["/api/fiscal-period/closures"] });
      void queryClient.invalidateQueries({ queryKey: [API.ledgerAccounts.list.path] });
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      setReopenTarget(null);
      setReopenReason("");
    },
    onError: (error: ClientErrorLike) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({
        variant: "destructive",
        title: t("fiscal-period.updateFailed"),
        description: error.message || t("fiscal-period.failedReopenFiscal"),
      });
    },
  });

  const handleFormSubmit = (data: FiscalCloseFormData) => {
    setPendingFormData(data);
    setIsConfirmDialogOpen(true);
  };

  const handleConfirmClose = () => {
    if (pendingFormData) {
      closePeriodMutation.mutate(pendingFormData);
    }
  };

  const selectedAccount = equityAccounts.find(
    (acc) => acc.id.toString() === pendingFormData?.retainedEarningsAccountId
  );
  return {
    refetchClosures,
    isClosuresError,
    canReopen,
    closePeriodMutation,
    closures,
    currentCompanyId,
    equityAccounts,
    form,
    formatDisplayDate,
    handleConfirmClose,
    handleFormSubmit,
    isAuthorized,
    isConfirmDialogOpen,
    isLoadingAccounts,
    isLoadingClosures,
    pendingFormData,
    reopenPeriodMutation,
    reopenReason,
    reopenTarget,
    selectedAccount,
    setIsConfirmDialogOpen,
    setReopenReason,
    setReopenTarget,
  };
}

export function FiscalPeriodTabCardSection({
  closePeriodMutation,
  equityAccounts,
  form,
  handleFormSubmit,
  isAuthorized,
  isLoadingAccounts,
}: Pick<
  ReturnType<typeof useFiscalPeriodTabState>,
  "closePeriodMutation" | "equityAccounts" | "form" | "handleFormSubmit" | "isAuthorized" | "isLoadingAccounts"
>) {
  const { t } = useModuleTranslation(fiscalPeriodCatalog);
  return (
    <Card className="p-6">
      <h3 className="text-lg font-semibold mb-4">{t("fiscal-period.closeFiscalPeriod")}</h3>
      <Form {...form}>
        <form onSubmit={voidAsync(form.handleSubmit(handleFormSubmit))} className="space-y-4" noValidate>
          <div className="grid grid-cols-2 gap-4">
            <FormField
              control={form.control}
              name="periodStartDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("fiscal-period.periodStartDate")}</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      type="date"
                      disabled={!isAuthorized || closePeriodMutation.isPending}
                      data-testid="input-period-start-date"
                    />
                  </FormControl>
                  <FormDescription>{t("fiscal-period.firstDayFiscalPeriod")}</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="periodEndDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("fiscal-period.periodEndDate")}</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      type="date"
                      disabled={!isAuthorized || closePeriodMutation.isPending}
                      data-testid="input-period-end-date"
                    />
                  </FormControl>
                  <FormDescription>{t("fiscal-period.lastDayFiscalPeriod")}</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <FormField
            control={form.control}
            name="retainedEarningsAccountId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("fiscal-period.retainedEarningsAccount")}</FormLabel>
                <UnifiedAccountPicker
                  value={field.value}
                  onChange={field.onChange}
                  options={equityAccounts.map((account) => ({ value: String(account.id), name: account.name }))}
                  placeholder={
                    isLoadingAccounts ? t("fiscal-period.loadingAccounts") : t("fiscal-period.selectEquityAccount")
                  }
                  disabled={!isAuthorized || closePeriodMutation.isPending || isLoadingAccounts}
                  testId="select-retained-earnings"
                />
                <FormDescription>{t("fiscal-period.netIncomeTransferred")}</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="notes"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("fiscal-period.notesOptional")}</FormLabel>
                <FormControl>
                  <Textarea
                    {...field}
                    placeholder={t("fiscal-period.addAnyNotesAbout")}
                    disabled={!isAuthorized || closePeriodMutation.isPending}
                    data-testid="input-notes"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <div className="flex justify-end border-t pt-4">
            <Button
              type="submit"
              disabled={!isAuthorized || closePeriodMutation.isPending || equityAccounts.length === 0}
              data-testid="button-close-period"
            >
              {closePeriodMutation.isPending ? t("fiscal-period.closingPeriod") : t("fiscal-period.closeFiscalPeriod")}
            </Button>
          </div>
        </form>
      </Form>
    </Card>
  );
}
