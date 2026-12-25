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
          dryRun ? "Preview Complete" : "Fixes Applied",
          dryRun
            ? `Found ${data.discrepanciesFound} discrepancies across ${data.totalInventoryRecords} inventory records.`
            : `Applied ${data.fixesApplied} fixes. Inventory has been corrected.`,
          data.failure
        )
      );
    } catch (error) {
      toast({
        title: "Repair failed",
        description: getErrorDetails(error).message || "Failed to run inventory rebuild",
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
        throw new Error(err.message || "Preview failed");
      }
      const data = await res.json();
      setValueRepairRows(data.rows || []);
      setValueRepairState("previewed");
      toast({
        title: "Preview Complete",
        description:
          data.rows.length > 0
            ? `Found ${data.rows.length} corrupted inventory value row(s).`
            : "No corrupted inventory rows found.",
      });
    } catch (error) {
      toast({
        title: "Preview failed",
        description: getErrorDetails(error).message || "Failed to preview value repair",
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
      toast(repairOutcome("Repair Complete", data.message || `Repaired ${data.corrected} rows.`, data.failure));
      setValueRepairRows([]);
      setValueRepairState("idle");
    } catch (error) {
      toast({
        title: "Repair failed",
        description: getErrorDetails(error).message || "Failed to finalize value repair",
        variant: "destructive",
      });
      setValueRepairState("previewed");
    }
  }

  return (
    <div className="w-full min-w-0 max-w-full space-y-6 sm:p-4 md:p-6">
      <PageHeader
        title="Inventory Repair Tool"
        subtitle="Recalculates expected inventory by replaying all voucher-backed operations and compares with current stock levels."
      />

      <Alert>
        <AlertTriangle className="h-4 w-4" />
        <AlertDescription>
          Quick adjustments (manual add/subtract) are not backed by vouchers and cannot be replayed. If you have used
          quick adjustments, those quantities may appear as discrepancies — review carefully before applying fixes.
        </AlertDescription>
      </Alert>

      <Card>
        <CardHeader>
          <CardTitle>Run Inventory Audit</CardTitle>
          <CardDescription>
            Preview discrepancies first, then apply fixes if needed. The tool also detects and corrects stale transfer
            flags that could cause future issues.
          </CardDescription>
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
            Preview Discrepancies
          </Button>

          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                disabled={loading || !result || result.discrepanciesFound === 0}
                variant="default"
                data-testid="button-apply-fixes"
              >
                <Wrench className="me-2 h-4 w-4" />
                Apply Fixes
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Confirm Inventory Fix</AlertDialogTitle>
                <AlertDialogDescription>
                  This will update {result?.discrepanciesFound || 0} inventory records to match the expected quantities
                  calculated from all voucher-backed operations. This action cannot be automatically undone.
                  {result && result.staleFlagsFound > 0 && (
                    <span className="block mt-2 font-medium">
                      Additionally, {result.staleFlagsFound} stale transfer flags will be corrected to prevent future
                      issues.
                    </span>
                  )}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel data-testid="button-cancel-fix">Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={voidAsync(() => runRebuild(false))} data-testid="button-confirm-fix">
                  Yes, Apply Fixes
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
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
              No corrupted inventory rows found
            </p>
            <p className="text-muted-foreground mt-1">All inventory value and rate fields are within valid ranges.</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
