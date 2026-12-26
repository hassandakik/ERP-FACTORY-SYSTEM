import { getErrorDetails } from "@shared/errorUtils";
import { useState } from "react";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { PageHeader } from "@/components/PageHeader";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { useAppMode } from "@/contexts/AppModeContext";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { getApiRequest } from "@/lib/factoryApi";
import { Loader2, AlertTriangle, CheckCircle, Search, Wrench } from "lucide-react";
import { InventoryRepairSummaryCard, type RebuildResult } from "./InventoryRepairSummaryCard";
import { InventoryRepairValueRepairControls, type ValueRepairRow } from "./InventoryRepairValueRepairControls";
import { InventoryRepairValueRepairTable } from "./InventoryRepairValueRepairTable";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { inventoryRepairCatalog, inventoryRepairText } from "@/i18n/catalog/inventory-repair";
import { getInterfaceLanguage } from "@/i18n/interfaceLanguageStore";
import { localizeApiErrorMessage, type ApiErrorBody } from "@shared/i18n/serverMessages";

/** The toast of a finished repair, which also says when balances were left unrepaired. */
function repairOutcome(title: string, description: string, failure?: ApiErrorBody) {
  if (!failure) return { title, description };
  const unrepaired = localizeApiErrorMessage(failure, getInterfaceLanguage());
  return { title, description: [description, unrepaired].join(" "), variant: "destructive" as const };
}

export default function InventoryRepair() {
  const company = useOptionalCompany()?.selectedCompany;
  const appMode = useAppMode();
  return <InventoryRepairBody key={JSON.stringify([company?.id, company?.role, appMode])} />;
}

function InventoryRepairBody() {
  const { t } = useModuleTranslation(inventoryRepairCatalog);
  const { toast } = useToast();
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const [result, setResult] = useState<RebuildResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<"idle" | "preview" | "applied">("idle");

  const [valueRepairRows, setValueRepairRows] = useState<ValueRepairRow[]>([]);
  const [valueRepairState, setValueRepairState] = useState<"idle" | "previewing" | "previewed" | "finalizing">("idle");

  async function runRebuild(dryRun: boolean) {
    setLoading(true);
    try {
      const res = await modeApiRequest("POST", "/api/admin/rebuild-inventory", { dryRun });
      const data: RebuildResult = await res.json();
      setResult(data);
      setMode(dryRun ? "preview" : "applied");
      toast(
        repairOutcome(
          dryRun ? t("inventory-repair.previewComplete") : t("inventory-repair.fixesApplied"),
          dryRun
            ? t("inventory-repair.foundDiscrepanciesAcrossInvent", {
                discrepanciesFound: String(data.discrepanciesFound),
                totalInventoryRecords: String(data.totalInventoryRecords),
              })
            : t("inventory-repair.appliedFixesInventoryHas", { fixesApplied: String(data.fixesApplied) }),
          data.failure
        )
      );
    } catch (error) {
      toast({
        title: t("inventory-repair.repairFailed"),
        description: getErrorDetails(error).message || t("inventory-repair.failedToRunInventory"),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }

  async function previewValueRepair() {
    setValueRepairState("previewing");
    try {
      const res = await modeApiRequest("GET", "/api/admin/repair-inventory-values/preview");
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || inventoryRepairText("inventory-repair.previewFailed"));
      }
      const data = await res.json();
      setValueRepairRows(data.rows || []);
      setValueRepairState("previewed");
      toast({
        title: t("inventory-repair.previewComplete"),
        description:
          data.rows.length > 0
            ? t("inventory-repair.foundCorruptedInventoryValue", { count: String(data.rows.length) })
            : t("inventory-repair.noCorruptedInventoryRows"),
      });
    } catch (error) {
      toast({
        title: t("inventory-repair.previewFailed"),
        description: getErrorDetails(error).message || t("inventory-repair.failedToPreviewValue"),
        variant: "destructive",
      });
      setValueRepairState("idle");
    }
  }

  async function finalizeValueRepair() {
    setValueRepairState("finalizing");
    try {
      const res = await modeApiRequest("POST", "/api/admin/repair-inventory-values", {});
      const data = await res.json();
      toast(
        repairOutcome(
          t("inventory-repair.repairComplete"),
          data.message || t("inventory-repair.repairedRows", { corrected: String(data.corrected) }),
          data.failure
        )
      );
      setValueRepairRows([]);
      setValueRepairState("idle");
    } catch (error) {
      toast({
        title: t("inventory-repair.repairFailed"),
        description: getErrorDetails(error).message || t("inventory-repair.failedToFinalizeValue"),
        variant: "destructive",
      });
      setValueRepairState("previewed");
    }
  }

  return (
    <div className="w-full min-w-0 max-w-full space-y-6 sm:p-4 md:p-6">
      <PageHeader
        title={t("inventory-repair.inventoryRepairTool")}
        subtitle={t("inventory-repair.recalculatesExpectedInventoryB")}
      />

      <Alert>
        <AlertTriangle className="h-4 w-4" />
        <AlertDescription>{t("inventory-repair.quickAdjustmentsManualAdd")}</AlertDescription>
      </Alert>

      <Card>
        <CardHeader>
          <CardTitle>{t("inventory-repair.runInventoryAudit")}</CardTitle>
          <CardDescription>{t("inventory-repair.previewDiscrepanciesFirstThen")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button
            onClick={voidAsync(() => runRebuild(true))}
            disabled={loading}
            variant="outline"
            data-testid="button-preview-discrepancies"
          >
            {loading && mode !== "applied" ? (
              <Loader2 className="me-2 h-4 w-4 animate-spin" />
            ) : (
              <Search className="me-2 h-4 w-4" />
            )}
            {t("inventory-repair.previewDiscrepancies")}
          </Button>

          <ApplyFixesDialog loading={loading} result={result} runRebuild={runRebuild} />
        </CardContent>
      </Card>

      {result && <InventoryRepairSummaryCard result={result} mode={mode} />}

      <InventoryRepairValueRepairControls
        previewValueRepair={previewValueRepair}
        valueRepairState={valueRepairState}
        valueRepairRows={valueRepairRows}
        finalizeValueRepair={finalizeValueRepair}
      />

      {valueRepairState === "previewed" && valueRepairRows.length > 0 && (
        <InventoryRepairValueRepairTable valueRepairRows={valueRepairRows} />
      )}

      {valueRepairState === "previewed" && valueRepairRows.length === 0 && (
        <Card>
          <CardContent className="py-8 text-center">
            <CheckCircle className="mx-auto h-12 w-12 text-success-soft-foreground mb-3" />
            <p className="text-lg font-medium" data-testid="text-no-corrupted-rows">
              {t("inventory-repair.noCorruptedInventoryRows2")}
            </p>
            <p className="text-muted-foreground mt-1">{t("inventory-repair.allInventoryValueAnd")}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function ApplyFixesDialog({
  loading,
  result,
  runRebuild,
}: {
  loading: boolean;
  result: RebuildResult | null;
  runRebuild: (dryRun: boolean) => Promise<void>;
}) {
  const { t, tNode } = useModuleTranslation(inventoryRepairCatalog);
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          disabled={loading || !result || result.discrepanciesFound === 0}
          variant="default"
          data-testid="button-apply-fixes"
        >
          <Wrench className="me-2 h-4 w-4" />
          {t("inventory-repair.applyFixes")}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("inventory-repair.confirmInventoryFix")}</AlertDialogTitle>
          <AlertDialogDescription>
            {tNode("inventory-repair.thisWillUpdateInventory", {
              discrepanciesFound: result?.discrepanciesFound || 0,
            })}
            {result && result.staleFlagsFound > 0 && (
              <span className="block mt-2 font-medium">
                {tNode("inventory-repair.additionallyStaleTransferFlags", {
                  staleFlagsFound: result.staleFlagsFound,
                })}
              </span>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="button-cancel-fix">{t("inventory-repair.cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={voidAsync(() => runRebuild(false))} data-testid="button-confirm-fix">
            {t("inventory-repair.yesApplyFixes")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
