// Extracted from ./OfflinePrepPanelContent.tsx
import { defined } from "@shared/defined";
import { getErrorDetails } from "@shared/errorUtils";
import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2, Shield, WifiOff, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useConnectivity } from "@/contexts/ConnectivityContext";
import { useCompany } from "@/contexts/CompanyContext";
import { useOptionalApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { applicationEnglishTranslations } from "@/i18n/applicationTranslations";
import { buildPacks, type OfflineReadiness, type PrepProgress } from "@/lib/offlinePrep";
import {
  getOfflineReadGrant,
  getVerifiedOfflineReadScope,
  isVerifiedOfflineReadVaultUnlocked,
  unlockVerifiedOfflineReadVault,
} from "@/lib/offline/offlineReadCache";
import { getScopedOfflineReadiness, runScopedOfflinePrep } from "@/lib/offline/scopedOfflinePrep";
import { voidAsync } from "@/lib/voidAsync";

import { prepareSavedWorkspaceAssets } from "@/lib/offline/prepareSavedWorkspaceAssets";
import { OFFLINE_PAGE_READS_ENABLED } from "@/lib/offlineReadFeature";
import { readOfflinePreparationLedger, type OfflinePreparationLedger } from "@/lib/offline/offlinePreparationLedger";
import { prepareSelectedInventoryPages } from "@/lib/offline/prepareSelectedInventoryPages";
import { prepareSelectedDaybookPages } from "@/lib/offline/prepareSelectedDaybookPages";
import { prepareSelectedStockItemPages } from "@/lib/offline/prepareSelectedStockItemPages";
import { prepareSelectedSalesDetailPages } from "@/lib/offline/prepareSelectedSalesDetailPages";
import { prepareSelectedSingleCaptures } from "@/lib/offline/prepareSelectedSingleCaptures";

export function useOfflinePrepPanelState() {
  const { isOnline } = useConnectivity();
  const language = useOptionalApplicationLanguage();
  const t = language?.t ?? ((key: keyof typeof applicationEnglishTranslations) => applicationEnglishTranslations[key]);
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const companyId: number = selectedCompany?.id ?? 0;
  const packs = buildPacks();

  const [readiness, setReadiness] = useState<OfflineReadiness | null>(null);
  const [progress, setProgress] = useState<PrepProgress | null>(null);
  const [running, setRunning] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [vaultPassphrase, setVaultPassphrase] = useState("");
  const [protectedSnapshot, setProtectedSnapshot] = useState(false);
  const [vaultUnlocked, setVaultUnlocked] = useState(false);
  const [prepController, setPrepController] = useState<AbortController | null>(null);
  const [preparationLedger, setPreparationLedger] = useState<OfflinePreparationLedger | null>(null);

  useEffect(() => {
    setVaultPassphrase("");
    setVaultUnlocked(false);
    setProtectedSnapshot(false);
  }, [companyId]);

  const loadReadiness = useCallback(async () => {
    const actor = getVerifiedOfflineReadScope();
    if (!actor || actor.companyId !== companyId) {
      setReadiness(null);
      setProtectedSnapshot(false);
      setVaultUnlocked(false);
      setPreparationLedger(null);
      return;
    }
    const [r, grant, ledger] = await Promise.all([
      getScopedOfflineReadiness(actor),
      getOfflineReadGrant(actor),
      readOfflinePreparationLedger(actor),
    ]);
    setReadiness(r);
    setPreparationLedger(ledger);
    setProtectedSnapshot(grant?.protection === "erp-offline-aes-gcm-v1");
    setVaultUnlocked(isVerifiedOfflineReadVaultUnlocked(actor));
  }, [companyId]);

  useEffect(() => {
    void loadReadiness();
    const onScopeVerified = voidAsync(loadReadiness);
    window.addEventListener("erp:offline-read-scope-verified", onScopeVerified);
    window.addEventListener("erp:offline-core-refreshed", onScopeVerified);
    window.addEventListener("erp:offline-vault-state-changed", onScopeVerified);
    return () => {
      window.removeEventListener("erp:offline-read-scope-verified", onScopeVerified);
      window.removeEventListener("erp:offline-core-refreshed", onScopeVerified);
      window.removeEventListener("erp:offline-vault-state-changed", onScopeVerified);
    };
  }, [loadReadiness]);

  const handlePrepare = async () => {
    if (vaultPassphrase.length < 12) {
      toast({
        title: t("offlineVault.passphraseRequiredTitle"),
        description: t("offlineVault.passphraseRequiredDetail"),
        variant: "destructive",
      });
      return;
    }
    if (!isOnline) {
      toast({
        title: "You're offline",
        description: "Connect to the internet first to prepare offline data.",
        variant: "destructive",
      });
      return;
    }
    setRunning(true);
    const controller = new AbortController();
    setPrepController(controller);
    setDetailsOpen(true);
    setProgress(initialProgress());
    try {
      const outcome = await runScopedOfflinePrep(
        companyId,
        (p) => setProgress({ ...p }),
        selectedCompany?.companyType ?? "properties",
        vaultPassphrase,
        controller.signal
      );
      await loadReadiness();
      if (outcome.phase === "done") {
        await prepareSelectedDaybookPages(
          defined(getVerifiedOfflineReadScope(), "getVerifiedOfflineReadScope"),
          controller.signal
        );
        await prepareSelectedInventoryPages(
          defined(getVerifiedOfflineReadScope(), "getVerifiedOfflineReadScope"),
          controller.signal
        );
        await prepareSelectedStockItemPages(
          defined(getVerifiedOfflineReadScope(), "getVerifiedOfflineReadScope"),
          controller.signal
        );
        await prepareSelectedSalesDetailPages(
          defined(getVerifiedOfflineReadScope(), "getVerifiedOfflineReadScope"),
          controller.signal
        );
        await prepareSelectedSingleCaptures(
          defined(getVerifiedOfflineReadScope(), "getVerifiedOfflineReadScope"),
          controller.signal
        );
        if (OFFLINE_PAGE_READS_ENABLED) await prepareSavedWorkspaceAssets();
        toast({ title: t("offlineReads.preparedTitle"), description: t("offlineReads.preparedDetail") });
      } else {
        toast({
          title: t("offlineReads.incompleteTitle"),
          description: t("offlineReads.incompleteDetail"),
          variant: "destructive",
        });
      }
    } catch (e) {
      toast({
        title: "Preparation failed",
        description: getErrorDetails(e).optionalMessage || "Unknown error",
        variant: "destructive",
      });
    } finally {
      setVaultPassphrase("");
      setPrepController(null);
      setRunning(false);
    }
  };

  const handleUnlock = async () => {
    const unlocked = await unlockVerifiedOfflineReadVault(vaultPassphrase);
    setVaultPassphrase("");
    setVaultUnlocked(unlocked);
    if (unlocked) await loadReadiness();
    toast({
      title: unlocked ? "Offline snapshots unlocked" : "Unlock failed",
      description: unlocked
        ? "Prepared data is available only while your verified session remains active."
        : "Check your passphrase and your verified session. No saved data was changed.",
      variant: unlocked ? "default" : "destructive",
    });
  };

  // Summarise readiness
  const statusBadge = () => {
    if (running) return renderBadge();
    return readinessBadge(readiness, protectedSnapshot, vaultUnlocked, t("offlineReads.readyLabel"));
  };
  return {
    isOnline,
    t,
    packs,
    readiness,
    progress,
    running,
    detailsOpen,
    setDetailsOpen,
    vaultPassphrase,
    setVaultPassphrase,
    protectedSnapshot,
    vaultUnlocked,
    setVaultUnlocked,
    handlePrepare,
    handleUnlock,
    cancelPreparation: () => prepController?.abort(),
    preparationLedger,
    statusBadge,
  };
}

function renderBadge() {
  return (
    <Badge variant="outline" className="gap-1">
      <Loader2 className="h-3 w-3 animate-spin" />
      Preparing…
    </Badge>
  );
}

function initialProgress(): PrepProgress {
  return {
    phase: "sw",
    currentLabel: "Initialising…",
    totalDatasets: 0,
    completedDatasets: 0,
    failedDatasets: 0,
    percent: 0,
    results: [],
    errors: [],
  };
}

function readinessBadge(
  readiness: OfflineReadiness | null,
  protectedSnapshot: boolean,
  vaultUnlocked: boolean,
  readyLabel: string
) {
  if (!readiness || readiness.preparedAt === null)
    return (
      <Badge variant="outline" className="gap-1 text-muted-foreground">
        <WifiOff className="h-3 w-3" />
        Not prepared
      </Badge>
    );
  if (readiness.ready && protectedSnapshot && !vaultUnlocked)
    return (
      <Badge variant="outline" className="gap-1">
        <Shield className="h-3 w-3" />
        Prepared · Locked
      </Badge>
    );
  if (readiness.ready)
    return (
      <Badge variant="success" className="gap-1">
        <CheckCircle2 className="h-3 w-3" />
        {readyLabel}
      </Badge>
    );
  if (readiness.partial)
    return (
      <Badge variant="warning" className="gap-1">
        <AlertCircle className="h-3 w-3" />
        Partially Ready
      </Badge>
    );
  return (
    <Badge variant="destructive" className="gap-1">
      <XCircle className="h-3 w-3" />
      Not Ready
    </Badge>
  );
}
