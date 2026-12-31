import { SplitVoucherSection } from "../SplitVoucherSection";
import type { SplitVoucherFormModel } from "../useSplitVoucherForm";
import { AlertTriangle, CheckCircle, ChevronDown, FileDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { VoucherActionBar, VoucherOptionalSwitch } from "../VoucherActionBar";
import { type Model, useDelayedAccountBlur } from "./journalEntryInputs";
import { JournalEntriesEditorSection } from "./JournalEntriesEditorSection";
import { JournalEntriesMobileCards } from "./JournalEntriesMobileCards";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

export function JournalEntriesEditor({ model, split }: { model: Model; split?: SplitVoucherFormModel }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const { handleExportJournalVoucher, journalEntries, journalForm, journalMutation } = model;
  const { money, totalCredit, totalDebit, voucherIdToEdit } = model;
  const isBalanced = Math.abs(totalDebit - totalCredit) <= 0.01;
  const scheduleAccountBlur = useDelayedAccountBlur(model);

  return (
    <>
      <JournalEntriesMobileCards model={model} scheduleAccountBlur={scheduleAccountBlur} />

      <JournalEntriesEditorSection model={model} scheduleAccountBlur={scheduleAccountBlur} />

      <JournalSummary model={model} />

      <FormField
        control={journalForm.control}
        name="notes"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("vouchers.notes")}</FormLabel>
            <FormControl>
              <Textarea
                {...field}
                placeholder={t("vouchers.additionalNotes")}
                rows={3}
                data-testid="input-journal-notes"
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />

      {split && <SplitVoucherSection model={split} pending={journalMutation.isPending} />}
      <VoucherActionBar
        isEditing={!!voucherIdToEdit}
        saving={journalMutation.isPending || split?.save.isPending}
        disabled={Math.abs(totalDebit - totalCredit) > 0.01 || (split?.enabled && !split.canSave)}
        saveTestId="button-save-journal-voucher"
        data-testid="journal-actions"
        phoneSummary={`Dr ${money.format(totalDebit)} · Cr ${money.format(totalCredit)}`}
        // The totals and balance state are already shown above the notes; phones repeat them in the bar.
        phoneStatus={{
          ok: isBalanced,
          label: isBalanced
            ? t("vouchers.balanced")
            : t("vouchers.offBy", { abs: money.format(Math.abs(totalDebit - totalCredit)) }),
        }}
        optional={
          <FormField
            control={journalForm.control}
            name="optional"
            render={({ field }) => (
              <VoucherOptionalSwitch
                checked={field.value}
                onCheckedChange={field.onChange}
                data-testid="checkbox-journal-optional"
              />
            )}
          />
        }
        secondary={
          <JournalExportMenu
            disabled={
              journalEntries.filter((entry) => entry.accountId > 0 && parseFloat(entry.amount) > 0).length === 0
            }
            onExport={handleExportJournalVoucher}
          />
        }
      />
    </>
  );
}

function JournalExportMenu({
  disabled,
  onExport,
}: {
  disabled: boolean;
  onExport: (detailed: boolean) => Promise<void>;
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" disabled={disabled} data-testid="button-export-journal-voucher">
          <FileDown className="h-4 w-4 me-2" />
          {t("vouchers.export")}
          <ChevronDown className="h-4 w-4 ms-1" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={voidAsync(() => onExport(false))} data-testid="export-journal-summary">
          {t("vouchers.summaryExport")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={voidAsync(() => onExport(true))} data-testid="export-journal-detailed">
          {t("vouchers.detailedExport")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function JournalSummary({ model }: { model: Model }) {
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  const { money, totalDebit, totalCredit } = model;
  return (
    <div className="voucher-journal-summary flex flex-wrap gap-3">
      <div className="rounded-lg border bg-muted/40 px-4 py-2 flex flex-col gap-0.5">
        <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">
          {t("vouchers.totalDebit")}
        </span>
        <span className="text-sm font-semibold font-mono text-success-soft-foreground">{money.format(totalDebit)}</span>
      </div>
      <div className="rounded-lg border bg-muted/40 px-4 py-2 flex flex-col gap-0.5">
        <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">
          {t("vouchers.totalCredit")}
        </span>
        <span className="text-sm font-semibold font-mono text-destructive-soft-foreground">
          {money.format(totalCredit)}
        </span>
      </div>
      <div
        className={cn(
          "rounded-lg border px-4 py-2 flex items-center gap-2",
          Math.abs(totalDebit - totalCredit) <= 0.01
            ? "bg-success-soft border-success-soft-border"
            : "bg-destructive-soft border-destructive-soft-border"
        )}
      >
        {Math.abs(totalDebit - totalCredit) <= 0.01 ? (
          <>
            <CheckCircle className="h-4 w-4 text-success-soft-foreground shrink-0" />
            <span className="text-sm font-medium text-success-soft-foreground">{t("vouchers.balanced")}</span>
          </>
        ) : (
          <>
            <AlertTriangle className="h-4 w-4 text-destructive-soft-foreground shrink-0" />
            <span className="text-sm font-medium text-destructive-soft-foreground">
              {tNode("vouchers.offBy", { abs: money.format(Math.abs(totalDebit - totalCredit)) })}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
