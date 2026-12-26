import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CalendarClock, Loader2, Plus } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { EmptyState, LoadingState } from "@/components/ui/page-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  responseJson,
  RecurringJournalCard,
  type RecurringJournalRecord,
  type RecurringListResponse,
} from "./RecurringJournalsTabParts";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsPreferencesCatalog } from "@/i18n/catalog/settings-preferences";
import { saveErrorToast } from "@/lib/saveErrorToast";

function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function RecurringJournalsTab() {
  const { t } = useModuleTranslation(settingsPreferencesCatalog);
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const companyId = selectedCompany?.id ?? null;
  const queryKey = useMemo(() => ["/api/recurring-journals", companyId] as const, [companyId]);
  const [voucherNumber, setVoucherNumber] = useState("");
  const [timeZone, setTimeZone] = useState(browserTimeZone());
  const [endDate, setEndDate] = useState("");
  const [descriptionTemplate, setDescriptionTemplate] = useState("");

  const query = useQuery<RecurringListResponse>({
    queryKey,
    queryFn: async () => {
      const res = await apiRequest("GET", "/api/recurring-journals");
      return responseJson<RecurringListResponse>(res, t("settings-preferences.failedToLoadRecurring"));
    },
    enabled: !!companyId,
    staleTime: 15_000,
  });

  const create = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/recurring-journals/from-voucher-number", {
        voucherNumber: voucherNumber.trim(),
        timezone: timeZone || browserTimeZone(),
        endDate: endDate || null,
        descriptionTemplate: descriptionTemplate.trim() || undefined,
      });
      return responseJson<{ recurring?: RecurringJournalRecord }>(
        res,
        t("settings-preferences.failedToCreateRecurring")
      );
    },
    onSuccess: async (data: { recurring?: RecurringJournalRecord }) => {
      setVoucherNumber("");
      setEndDate("");
      setDescriptionTemplate("");
      await queryClient.invalidateQueries({ queryKey });
      toast({
        title: t("settings-preferences.recurringJournalCreated"),
        description: t("settings-preferences.nextAutomaticPosting", {
          nextRunDate: String(data.recurring?.nextRunDate || t("settings-preferences.monthEnd")),
        }),
      });
    },
    onError: saveErrorToast(toast, { title: t("settings-preferences.createFailed") }),
  });

  if (!companyId) {
    return (
      <div className="rounded-xl border bg-muted/20 p-6 text-sm text-muted-foreground">
        {t("settings-preferences.selectACompanyTo2")}
      </div>
    );
  }

  return (
    <div className="max-w-5xl space-y-5">
      <div>
        <h2 className="text-xl font-semibold flex items-center gap-2">
          <CalendarClock className="h-5 w-5" />
          {t("settings-preferences.recurringJournals")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("settings-preferences.scheduleAndManageAutomatic")}</p>
      </div>

      <div className="rounded-xl border bg-card p-4 space-y-4">
        <div>
          <h3 className="font-semibold">{t("settings-preferences.addRecurringJournal")}</h3>
          <p className="text-sm text-muted-foreground">{t("settings-preferences.enterAnExistingPosted")}</p>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="new-recurring-voucher-number">{t("settings-preferences.sourceJournalVoucherNumber")}</Label>
            <Input
              id="new-recurring-voucher-number"
              value={voucherNumber}
              onChange={(event) => setVoucherNumber(event.target.value)}
              placeholder={t("settings-preferences.journal")}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new-recurring-timezone">{t("settings-preferences.timezone")}</Label>
            <Input
              id="new-recurring-timezone"
              value={timeZone}
              onChange={(event) => setTimeZone(event.target.value)}
              placeholder="UTC"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new-recurring-end-date">{t("settings-preferences.endDateOptional")}</Label>
            <Input
              id="new-recurring-end-date"
              type="date"
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new-recurring-description">{t("settings-preferences.descriptionTemplateOptional")}</Label>
            <Input
              id="new-recurring-description"
              value={descriptionTemplate}
              onChange={(event) => setDescriptionTemplate(event.target.value)}
              placeholder={t("settings-preferences.descriptionExample", { token: "{{month}}" })}
            />
          </div>
        </div>

        <Button
          onClick={() => create.mutate()}
          disabled={create.isPending || !voucherNumber.trim()}
          data-testid="button-add-recurring-journal"
        >
          {create.isPending ? <Loader2 className="h-4 w-4 me-2 animate-spin" /> : <Plus className="h-4 w-4 me-2" />}
          {t("settings-preferences.addRecurringJournal2")}
        </Button>
      </div>

      {query.isLoading ? (
        <LoadingState title={t("settings-preferences.loadingRecurringJournals")} className="rounded-xl p-6" />
      ) : query.isError ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 flex items-center justify-between gap-3">
          <p className="text-sm text-destructive">{t("settings-preferences.couldNotLoadRecurring")}</p>
          <Button size="sm" variant="outline" onClick={voidAsync(() => query.refetch())}>
            {t("settings-preferences.retry")}
          </Button>
        </div>
      ) : (query.data?.recurringJournals.length ?? 0) === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title={t("settings-preferences.noRecurringJournalsYet")}
          description={t("settings-preferences.addOneAboveUsing")}
          className="rounded-xl p-8"
        />
      ) : (
        <div className="space-y-4">
          {query.data?.recurringJournals.map((recurring) => (
            <RecurringJournalCard key={recurring.id} recurring={recurring} queryKey={queryKey} />
          ))}
        </div>
      )}
    </div>
  );
}
