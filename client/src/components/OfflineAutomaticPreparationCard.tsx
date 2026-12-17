import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { getVerifiedOfflineReadScope, isVerifiedOfflineReadVaultUnlocked } from "@/lib/offline/offlineReadCache";
import {
  BACKGROUND_STATUS_EVENT,
  BACKGROUND_REFRESH_EVENT,
  BACKGROUND_PREFERENCE_EVENT,
  getOfflineBackgroundStatus,
  isOfflineAutoPreparationEnabled,
  setOfflineAutoPreparationEnabled,
} from "@/lib/offline/offlineBackgroundPreparation";
import { useCompany } from "@/contexts/CompanyContext";
import { formatDateTime } from "@/lib/format";

export function OfflineAutomaticPreparationCard() {
  const { selectedCompany } = useCompany();
  const [, redraw] = useState(0);
  useEffect(() => {
    const update = () => redraw((value) => value + 1);
    const events = [
      BACKGROUND_STATUS_EVENT,
      BACKGROUND_PREFERENCE_EVENT,
      "erp:offline-vault-state-changed",
      "erp:offline-read-scope-verified",
      "erp:offline-core-refreshed",
      "storage",
    ];
    events.forEach((name) => window.addEventListener(name, update));
    return () => events.forEach((name) => window.removeEventListener(name, update));
  }, []);
  const actor = getVerifiedOfflineReadScope();
  const scoped = actor && actor.companyId === selectedCompany?.id ? actor : null;
  const unlocked = scoped ? isVerifiedOfflineReadVaultUnlocked(scoped) : false;
  const enabled = scoped ? isOfflineAutoPreparationEnabled(scoped) : false;
  const raw = getOfflineBackgroundStatus();
  const status = raw && scoped && raw.companyId === scoped.companyId && raw.userId === scoped.userId ? raw : null;
  const busy = status?.state === "refreshing";
  return (
    <section className="rounded-md border p-3 space-y-3" aria-label="Automatic offline data preparation">
      <div>
        <h4 className="text-sm font-semibold">Automatic offline data preparation</h4>
        <p className="text-xs text-muted-foreground">
          After this company's encrypted vault is prepared and unlocked, reviewed business reads refresh while the app
          is open and connected. This does not send offline transactions or switch companies.
        </p>
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        <Button
          size="sm"
          variant="outline"
          disabled={!scoped || !unlocked}
          onClick={() => {
            if (scoped) setOfflineAutoPreparationEnabled(scoped, !enabled);
          }}
        >
          {enabled ? "Pause automatic preparation" : "Enable automatic preparation"}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!scoped || !unlocked || !enabled || busy}
          onClick={() => window.dispatchEvent(new Event(BACKGROUND_REFRESH_EVENT))}
        >
          <RefreshCw className={busy ? "h-3.5 w-3.5 animate-spin me-1" : "h-3.5 w-3.5 me-1"} />
          Refresh now
        </Button>
      </div>
      <div className="text-xs text-muted-foreground" aria-live="polite">
        {!unlocked ? "Prepare and unlock this device first." : (status?.detail ?? "Waiting for automatic preparation.")}
      </div>
      {status && status.total > 0 && (
        <>
          <Progress value={(100 * status.completed) / status.total} className="h-2" />
          <p className="text-xs text-muted-foreground">
            {status.completed}/{status.total} requested screen responses saved.
          </p>
        </>
      )}
      {status?.lastUpdatedAt && (
        <p className="text-xs text-muted-foreground">Last page download: {formatDateTime(status.lastUpdatedAt)}</p>
      )}
    </section>
  );
}
