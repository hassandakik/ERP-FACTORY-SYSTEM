import type { SplitVoucherFormModel } from "../useSplitVoucherForm";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { API } from "@/lib/api/endpoints";
import { useOptionalApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { applicationEnglishTranslations } from "@/i18n/applicationTranslations";
import { JournalEntriesEditor } from "./JournalEntriesEditor";
import type { JournalVoucherEntry, JournalVoucherToEdit } from "./types";
import type { useJournalFormModel } from "./useJournalFormModel";

type Model = ReturnType<typeof useJournalFormModel>;
export type JournalEditLoad = "ready" | "loading" | "failed";

/** The ZMW rounding line the editor leaves out (see useJournalAccountSidebar's hydration). */
function isZmwRoundingLine(voucher: JournalVoucherToEdit, entry: JournalVoucherEntry): boolean {
  return (
    voucher.currency === "ZMW" &&
    entry.transactionCurrency === "USD" &&
    entry.narration === "Base currency rounding difference"
  );
}

/**
 * Whether a saved journal's lines are in the form yet. Until they are, the form holds
 * the blank new-voucher lines, and anything typed there is replaced (and every line
 * remounted) when the saved lines arrive, so the editor is not shown.
 */
export function journalEditLoad(
  voucherIdToEdit: number | null,
  voucher: JournalVoucherToEdit | undefined,
  hydratedVoucherId: number | null,
  failed: boolean
): JournalEditLoad {
  if (!voucherIdToEdit) return "ready";
  if (failed) return "failed";
  if (!voucher) return "loading";
  const hydrates =
    voucher.voucherType === "Journal" && (voucher.entries ?? []).some((e) => !isZmwRoundingLine(voucher, e));
  return !hydrates || hydratedVoucherId === voucher.id ? "ready" : "loading";
}

export function JournalEntriesGate({ model, split }: { model: Model; split?: SplitVoucherFormModel }) {
  const { voucherIdToEdit, voucherToEdit, hydratedVoucherIdRef } = model;
  const language = useOptionalApplicationLanguage();
  const text = (key: "journal.editLoadFailed" | "journal.editLoading") =>
    language?.t(key) ?? applicationEnglishTranslations[key];
  // Observes the form's voucher query (useJournalFormSetup) for its error; it never fetches itself.
  const { isError } = useQuery<JournalVoucherToEdit>({
    queryKey: [API.vouchers.root.path, voucherIdToEdit],
    enabled: false,
  });
  // The ref is set in the same effect that resets the form, and the reset re-renders this view.
  const load = journalEditLoad(voucherIdToEdit, voucherToEdit, hydratedVoucherIdRef.current, isError);
  if (load === "failed") {
    return (
      <div
        role="alert"
        className="flex items-center gap-2 rounded-md border p-3 text-sm"
        data-testid="journal-edit-load-failed"
      >
        <AlertTriangle className="h-4 w-4 text-destructive-soft-foreground shrink-0" />
        {text("journal.editLoadFailed")}
      </div>
    );
  }
  if (load === "loading") {
    return (
      <div
        role="status"
        aria-label={text("journal.editLoading")}
        className="space-y-2"
        data-testid="journal-edit-loading"
      >
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
      </div>
    );
  }
  return <JournalEntriesEditor model={model} split={split} />;
}
