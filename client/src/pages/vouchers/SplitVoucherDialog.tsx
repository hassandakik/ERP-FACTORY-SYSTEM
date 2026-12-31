import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock } from "lucide-react";
import type { AuthMe } from "@shared/apiTypes";
import { API } from "@/lib/api/endpoints";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";
import { formatDate } from "@/lib/format/dates";
import { formatNumber } from "@/lib/format/numbers";
import { SplitVoucherHistory } from "./SplitVoucherHistory";
import { SplitVoucherFields } from "./SplitVoucherFields";
import { useSplitVoucherForm, type SplitVoucherFormModel } from "./useSplitVoucherForm";
export function SplitVoucherButton({
  companyId,
  voucherType,
}: {
  companyId: number;
  voucherType: "Payment" | "Journal";
}) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const [open, setOpen] = useState(false);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const form = useSplitVoucherForm(companyId, voucherType, requestId, () => setRequestId(crypto.randomUUID()), open);
  const { data: user } = useQuery<AuthMe>({ queryKey: [API.auth.me.path] });
  const role = user?.currentRole ?? user?.role;
  if (role !== "Admin" && role !== "Developer") return null;
  return (
    <div className="flex justify-end mb-3">
      <Button type="button" variant="outline" onClick={() => setOpen(true)} data-testid="button-split-voucher">
        <CalendarClock className="mr-2 h-4 w-4" />
        {t("vouchers.splitVoucher")}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!form.save.isPending) setOpen(value);
        }}
      >
        <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-auto">
          <DialogHeader>
            <DialogTitle>{t("vouchers.splitVoucher")}</DialogTitle>
            <DialogDescription>{t("vouchers.splitScheduleHelp")}</DialogDescription>
          </DialogHeader>
          {open && <SplitVoucherForm form={form} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SplitVoucherForm({ form }: { form: SplitVoucherFormModel }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  const data = form.workspace.data;
  if (form.workspace.isError) return <p role="alert">{t("vouchers.splitLoadFailed")}</p>;
  if (!data) return <p>{t("vouchers.loading")}</p>;
  return (
    <div className="space-y-4">
      <SplitVoucherFields form={form} data={data} />
      <SplitVoucherPreview form={form} />
      <Button
        className="w-full"
        disabled={!form.input.success || !form.periods.length || form.save.isPending}
        onClick={() => {
          if (form.input.success) form.save.mutate(form.input.data);
        }}
      >
        {t("vouchers.splitSaveSchedule")}
      </Button>
      <SplitVoucherHistory plans={data.plans} pending={form.cancel.isPending} cancel={(id) => form.cancel.mutate(id)} />
    </div>
  );
}

function SplitVoucherPreview({ form }: { form: SplitVoucherFormModel }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <div className="rounded-md border bg-muted/20 p-3 space-y-2">
      <p className="text-sm">
        {form.mode === "prepaid" ? t("vouchers.splitPrepaidHelp") : t("vouchers.splitScheduledHelp")}
      </p>
      <div className="max-h-48 overflow-auto divide-y text-sm">
        {form.periods.map((period) => (
          <div key={period.date} className="flex justify-between py-2">
            <span>{formatDate(period.date)}</span>
            <span>USD {formatNumber(period.amount, { minimumFractionDigits: 2 })}</span>
          </div>
        ))}
        {!form.periods.length && <p>{t("vouchers.splitPreviewEmpty")}</p>}
      </div>
    </div>
  );
}
