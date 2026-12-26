import { getErrorDetails } from "@shared/errorUtils";
/**
 * OffloadChargeRepairCard — re-price offloads whose duty / transport / office /
 * transfer voucher was edited before voucher edits updated the bales.
 *
 * Preview lists every container whose stored charge differs from its live
 * vouchers; Apply carries the difference into the offload, its lines and the
 * inventory still on hand.
 */
import { useState } from "react";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, invalidateContainerLandedCostQueries } from "@/lib/queryClient";
import { Loader2, Wrench } from "lucide-react";
import { confirmAction } from "@/components/ConfirmHost";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsDataToolsCatalog, settingsDataToolsText } from "@/i18n/catalog/settings-data-tools";

interface ChargeDrift {
  offloadId: number;
  containerNumber: string;
  locationName: string | null;
  offloadedAt: string;
  prefix: "DUTY" | "OFFICE" | "TRANS" | "XFER";
  stored: string;
  vouchers: string;
  chargeDelta: string;
  oldCostPerBale: string;
  newCostPerBale: string;
  balesOnHand: string;
}

const CHARGE_LABEL: Record<ChargeDrift["prefix"], string> = {
  get DUTY() {
    return settingsDataToolsText("settings-data-tools.duties");
  },
  get OFFICE() {
    return settingsDataToolsText("settings-data-tools.office");
  },
  get TRANS() {
    return settingsDataToolsText("settings-data-tools.transport");
  },
  get XFER() {
    return settingsDataToolsText("settings-data-tools.transfer");
  },
};

const ENDPOINT = "/api/admin/offload-charge-voucher-repair";

/** Containers whose stored charge differs from their vouchers. */
function OffloadChargeDriftTable({ drift }: { drift: ChargeDrift[] }) {
  const { t } = useModuleTranslation(settingsDataToolsCatalog);
  return (
    <div className="max-h-80 overflow-auto rounded-md border">
      <MobileCardsTable className="w-full text-xs tabular-nums">
        <thead className="sticky top-0 bg-muted text-start">
          <tr>
            <th className="p-2">{t("settings-data-tools.container")}</th>
            <th className="p-2">{t("settings-data-tools.charge")}</th>
            <th className="p-2 text-end">{t("settings-data-tools.offload")}</th>
            <th className="p-2 text-end">{t("settings-data-tools.voucher")}</th>
            <th className="p-2 text-end">{t("settings-data-tools.perBale")}</th>
            <th className="p-2 text-end">{t("settings-data-tools.inStock")}</th>
          </tr>
        </thead>
        <tbody>
          {drift.map((row) => (
            <tr key={`${row.offloadId}-${row.prefix}`} className="border-t">
              <td className="p-2">
                <div className="font-medium">{row.containerNumber}</div>
                <div className="text-muted-foreground">
                  {row.locationName ?? "—"} · {row.offloadedAt}
                </div>
              </td>
              <td className="p-2">{CHARGE_LABEL[row.prefix]}</td>
              <td className="p-2 text-end">{row.stored}</td>
              <td className="p-2 text-end">{row.vouchers}</td>
              <td className="p-2 text-end whitespace-nowrap">
                {row.oldCostPerBale} → {row.newCostPerBale}
              </td>
              <td className="p-2 text-end">{Number(row.balesOnHand)}</td>
            </tr>
          ))}
        </tbody>
      </MobileCardsTable>
    </div>
  );
}

export function OffloadChargeRepairCard() {
  const { t, tNode } = useModuleTranslation(settingsDataToolsCatalog);
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [drift, setDrift] = useState<ChargeDrift[] | null>(null);
  const [repairedCount, setRepairedCount] = useState<number | null>(null);

  async function handlePreview() {
    setLoading(true);
    setRepairedCount(null);
    try {
      const res = await apiRequest("GET", ENDPOINT);
      const data = await res.json();
      setDrift(data.drift ?? []);
    } catch (err) {
      toast({
        title: t("settings-data-tools.previewFailed"),
        description: getErrorDetails(err).message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleApply() {
    if (!drift || drift.length === 0) return;
    const containers = new Set(drift.map((row) => row.offloadId)).size;
    const confirmed = await confirmAction({
      title: t("settings-data-tools.rePriceTheseContainers"),
      description: t("settings-data-tools.theirChargesWillBe"),
      details: [{ label: t("settings-data-tools.containers"), value: containers }],
      confirmText: t("settings-data-tools.rePrice"),
      tone: "warning",
    });
    if (!confirmed) return;
    setApplying(true);
    try {
      const res = await apiRequest("POST", ENDPOINT, { offloadIds: drift.map((row) => row.offloadId) });
      const data = await res.json();
      setRepairedCount(data.repaired?.length ?? 0);
      setDrift(null);
      invalidateContainerLandedCostQueries();
      toast({ title: t("settings-data-tools.updatedChargeS", { count: String(data.repaired?.length ?? 0) }) });
    } catch (err) {
      toast({
        title: t("settings-data-tools.repairFailed"),
        description: getErrorDetails(err).message,
        variant: "destructive",
      });
    } finally {
      setApplying(false);
    }
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Wrench className="h-4 w-4" />
          {t("settings-data-tools.fixOffloadChargeCosts")}
        </CardTitle>
        <CardDescription className="text-xs">{t("settings-data-tools.findsOffloadedContainersWhose")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {repairedCount !== null && (
          <Alert>
            <AlertDescription className="text-sm">
              {tNode("settings-data-tools.updatedChargeS2", { repairedCount })}
            </AlertDescription>
          </Alert>
        )}
        {drift && drift.length === 0 && (
          <Alert>
            <AlertDescription className="text-sm">
              {t("settings-data-tools.everyOffloadAlreadyMatches")}
            </AlertDescription>
          </Alert>
        )}
        {drift && drift.length > 0 && <OffloadChargeDriftTable drift={drift} />}
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="flex-1"
            onClick={voidAsync(handlePreview)}
            disabled={loading || applying}
            data-testid="button-preview-offload-charge-repair"
          >
            {loading && <Loader2 className="h-4 w-4 me-2 animate-spin" />}
            {t("settings-data-tools.preview")}
          </Button>
          <Button
            className="flex-1"
            onClick={voidAsync(handleApply)}
            disabled={applying || !drift || drift.length === 0}
            data-testid="button-apply-offload-charge-repair"
          >
            {applying && <Loader2 className="h-4 w-4 me-2 animate-spin" />}
            {t("settings-data-tools.apply2")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
