import { useSaveAction } from "@/hooks/use-save-action";
/**
 * SettingsPopover — extracted sub-component.
 *
 * Extracted from TransporterStatement.tsx during the Phase 4 god-file split.
 */
import { useState } from "react";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Settings2 } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { transporterstatementCatalog } from "@/i18n/catalog/transporterstatement";

/** Opens the due date settings. */
function SettingsPopoverButton() {
  const { t } = useModuleTranslation(transporterstatementCatalog);
  return (
    <PopoverTrigger asChild>
      <Button
        variant="outline"
        size="icon"
        aria-label={t("transporterstatement.settings")}
        data-testid="btn-transporter-settings"
      >
        <Settings2 className="h-4 w-4" />
      </Button>
    </PopoverTrigger>
  );
}

export function SettingsPopover({
  accountId,
  paymentTermsDays,
  onSaved,
}: {
  accountId: number;
  paymentTermsDays: number;
  onSaved: () => void;
}) {
  const { t } = useModuleTranslation(transporterstatementCatalog);
  const [days, setDays] = useState(String(paymentTermsDays));
  const [open, setOpen] = useState(false);

  const mutation = useSaveAction({
    mutationFn: (d: number) =>
      apiRequest("PUT", `/api/transporter-statement/${accountId}/settings`, { paymentTermsDays: d }),
    success: t("transporterstatement.settingsSaved"),
    onSaved: () => {
      setOpen(false);
      onSaved();
    },
    errorTitle: t("transporterstatement.failed"),
  });

  function handleSave() {
    const n = parseInt(days);
    if (isNaN(n) || n < 0) return;
    mutation.mutate(n);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <SettingsPopoverButton />
      <PopoverContent align="end" className="w-64">
        <div className="space-y-3">
          <p className="text-sm font-medium">{t("transporterstatement.paymentTerms")}</p>
          <div className="space-y-1.5">
            <Label htmlFor="payment-days" className="text-xs text-muted-foreground">
              {t("transporterstatement.daysAfterOffloadDate")}
            </Label>
            <div className="flex items-center gap-2">
              <NumericInput
                id="payment-days"
                min={0}
                max={365}
                value={days}
                onChange={(e) => setDays(e.target.value)}
                className="w-24"
                data-testid="input-payment-days"
              />
              <span className="text-sm text-muted-foreground">days</span>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">{t("transporterstatement.dateToBePaid2")}</p>
          <Button
            className="w-full"
            onClick={handleSave}
            disabled={mutation.isPending}
            data-testid="btn-save-payment-settings"
          >
            {mutation.isPending ? t("transporterstatement.saving") : t("transporterstatement.save")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
