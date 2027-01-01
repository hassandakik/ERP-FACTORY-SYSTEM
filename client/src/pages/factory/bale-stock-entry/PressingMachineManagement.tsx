import { ErrorText } from "@/components/error-help/ErrorText";
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { apiRequest } from "@/lib/queryClient";
import { refreshListsAndWait } from "@/lib/refreshGroups";
import { useToast } from "@/hooks/use-toast";
import { useCompany } from "@/contexts/CompanyContext";
import { ContinuousPressingScanner, type PressingScanOutcome } from "./ContinuousPressingScanner";
import { usePressingOfflineSync } from "../pressing-scanner/usePressingOfflineSync";
import PressingOfflineQueueStatus from "./PressingOfflineQueueStatus";
import PressingHistoryReport from "./PressingHistoryReport";
import PressingWorkerTotals from "./PressingWorkerTotals";
import PressingHourlyTargets from "./PressingHourlyTargets";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { translatePressingUiText } from "@/i18n/pressingUiTranslations";
import { PressingMachineScanControls, type Assignment } from "./PressingMachineScanControls";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";

const ROOT = "/api/factory/pressing-machines";
type MyAccess = {
  companyId: number;
  userId: string;
  canManage: boolean;
  canScan: boolean;
  assignment: Assignment | null;
};
const problem = (error: unknown) =>
  error instanceof Error ? error.message : factoryProductionText("factory-production.unableToOpenPressing");

export default function PressingMachineManagement({ active }: { active: boolean }) {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const { language } = useApplicationLanguage();
  const t = (key: Parameters<typeof translatePressingUiText>[0]) => translatePressingUiText(key, language);
  const [barcode, setBarcode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [last, setLast] = useState<{ barcode: string; outcome: PressingScanOutcome } | null>(null);
  const [showCamera, setShowCamera] = useState(false);
  const [showSync, setShowSync] = useState(false);
  const [scanMode, setScanMode] = useState<"barcode" | "manual">("barcode");
  const [activationError, setActivationError] = useState("");
  const activating = useRef<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const access = useQuery<MyAccess>({
    queryKey: [ROOT, "me", selectedCompany?.id ?? null],
    queryFn: async () => {
      const response = await fetch(ROOT + "/me", { credentials: "include", cache: "no-store" });
      if (!response.ok) throw new Error(mt("factory-production.pressingAccessIsNot"));
      return response.json() as Promise<MyAccess>;
    },
    enabled: active && selectedCompany !== null,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
  });
  const companyId = access.data?.companyId;
  const userId = access.data?.userId;
  const validCompany = companyId === selectedCompany?.id;
  const { canScan, assignment, fullControls } = resolveScanAccess(validCompany, access);
  const viewOnly = validCompany && access.data?.canScan === false;
  const scanner = usePressingOfflineSync(renderScanControls(active, validCompany, canScan, companyId, userId), active);

  const activate = useCallback(async () => {
    if (!active || !validCompany || !access.data || assignment || !canScan) return;
    const key = String(companyId) + ":" + String(userId);
    if (activating.current === key) return;
    activating.current = key;
    setActivationError("");
    try {
      // The page/tab permission is checked by Factory middleware. This
      // creates an internal station and assignment, not a user-facing machine.
      await apiRequest("POST", ROOT + "/activate", {});
      await refreshListsAndWait([[ROOT, "me", selectedCompany?.id ?? null]]);
    } catch (error) {
      setActivationError(problem(error));
    }
  }, [active, validCompany, access.data, assignment, canScan, companyId, userId, selectedCompany?.id]);

  useEffect(() => {
    if (active && access.data && validCompany && !assignment && canScan) void activate();
  }, [active, access.data, validCompany, assignment, canScan, activate]);

  useEffect(() => {
    activating.current = null;
    setBarcode("");
    setLast(null);
    setActivationError("");
  }, [selectedCompany?.id]);

  useEffect(() => {
    // Also release the camera immediately when switching to a read-only role.
    if (!canScan) setShowCamera(false);
  }, [canScan]);

  useEffect(() => {
    if (active && assignment && canScan && !showCamera) inputRef.current?.focus();
  }, [active, assignment, canScan, showCamera]);

  const scanOne = async (code: string) => {
    const value = code.trim().toUpperCase();
    if (!value || !assignment || submitting || !active || !canScan) return;
    setSubmitting(true);
    setBarcode("");
    try {
      const outcome = await scanner.submit({
        barcode: value,
        deviceCapturedAt: new Date().toISOString(),
        machineId: assignment.machineId,
        assignmentId: assignment.assignmentId,
      });
      setLast({ barcode: value, outcome });
      if (outcome.kind === "confirmed") {
        toast({
          title: mt("factory-production.itemScanned"),
          description: mt("factory-production.pressingRecorded", { value: String(value) }),
        });
      } else if (outcome.kind === "duplicate" || outcome.kind === "rejected") {
        toast({
          title: mt("factory-production.scanNotAccepted"),
          description: outcome.message,
          variant: "destructive",
        });
      }
    } finally {
      setSubmitting(false);
      inputRef.current?.focus();
    }
  };
  const cameraRead = async (capture: Parameters<typeof scanner.submit>[0]) => {
    const result = await scanner.submit(capture);
    setLast({ barcode: capture.barcode, outcome: result });
    return result;
  };
  const outstanding = scanner.snapshot.pending + scanner.snapshot.syncing;

  const renderCompanyStatus = () =>
    active &&
    validCompany &&
    companyId !== undefined &&
    userId &&
    (fullControls || viewOnly ? (
      <PressingHistoryReport key={companyId + ":" + userId} active={active} companyId={companyId} userId={userId} />
    ) : assignment ? (
      <div key={companyId + ":" + userId} className="min-w-0 space-y-4">
        <PressingWorkerTotals active={active} companyId={companyId} userId={userId} />
        <PressingHourlyTargets active={active} companyId={companyId} />
      </div>
    ) : null);
  const renderButton = () =>
    canScan &&
    !assignment &&
    !access.isLoading &&
    !access.isError && (
      <div className="rounded-md border p-3 text-sm">
        {activationError ? (
          <>
            <ErrorText role="alert" className="text-destructive">
              {activationError}
            </ErrorText>
            <Button
              size="sm"
              className="mt-2"
              variant="outline"
              onClick={() => {
                activating.current = null;
                void activate();
              }}
            >
              {mt("factory-production.retryAccessSetup")}
            </Button>
          </>
        ) : (
          mt("factory-production.preparingPressingScanner")
        )}
      </div>
    );
  return (
    <div className="min-w-0 space-y-5" data-testid="pressing-machine-management">
      <PressingScanSection fullControls={fullControls} />
      {access.isLoading && <p className="text-sm">{mt("factory-production.checkingPressingAccess")}</p>}
      {access.isError && (
        <ErrorText className="text-sm text-destructive" role="alert">
          {problem(access.error)}
        </ErrorText>
      )}
      {renderButton()}

      {viewOnly && <ViewOnlyAccessScanningSection />}

      {canScan && (
        <div className="space-y-3 rounded-2xl border border-border/70 bg-card p-3 shadow-[0_14px_38px_-28px_hsl(var(--factory-hue)_89%_48%_/_0.55)] sm:p-4">
          <PressingMachineScanControls
            fullControls={fullControls}
            scanMode={scanMode}
            setScanMode={setScanMode}
            inputRef={inputRef}
            t={t}
            barcode={barcode}
            setBarcode={setBarcode}
            scanOne={scanOne}
            assignment={assignment}
            active={active}
            submitting={submitting}
            showCamera={showCamera}
            setShowCamera={setShowCamera}
            last={last}
            outstanding={outstanding}
            setShowSync={setShowSync}
            showSync={showSync}
            scanner={scanner}
          />
        </div>
      )}
      {showCamera && canScan && assignment && (
        <ContinuousPressingScanner
          active={active}
          assignment={assignment}
          onBarcode={cameraRead}
          simpleControls={!fullControls}
        />
      )}
      {fullControls && showSync && (
        <PressingOfflineQueueStatus snapshot={scanner.snapshot} retryNow={scanner.retryNow} />
      )}

      {renderCompanyStatus()}
    </div>
  );
}

function resolveScanAccess(
  validCompany: boolean,
  access: import("@tanstack/react-query").UseQueryResult<MyAccess, Error>
) {
  const assignment = validCompany ? (access.data?.assignment ?? null) : null;
  const fullControls = validCompany && access.data?.canManage === true;
  const canScan = validCompany && access.data?.canScan === true;
  return { canScan, assignment, fullControls };
}

function renderScanControls(
  active: boolean,
  validCompany: boolean,
  canScan: boolean,
  companyId: number | undefined,
  userId: string | undefined
) {
  return active && validCompany && canScan && companyId !== undefined && userId ? { companyId, userId } : null;
}

function PressingScanSection({ fullControls }: { fullControls: boolean }) {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="rounded-xl border border-success-soft-border bg-success-soft p-2.5 text-success-soft-foreground">
        <ScanLine className="h-5 w-5" />
      </span>
      <h2 className="text-lg font-bold tracking-tight">{mt("factory-production.pressingScan")}</h2>
      {fullControls && (
        <Badge variant="secondary" className="rounded-lg bg-muted/70 px-2.5 py-1 font-medium">
          {mt("factory-production.recordedByLoggedIn")}
        </Badge>
      )}
    </div>
  );
}

function ViewOnlyAccessScanningSection() {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div
      role="status"
      data-testid="pressing-view-only-notice"
      className="rounded-xl border bg-muted/30 p-3 text-sm text-muted-foreground"
    >
      {mt("factory-production.viewOnlyAccessScanning")}
    </div>
  );
}
