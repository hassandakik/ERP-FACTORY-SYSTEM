import { useSyncExternalStore } from "react";
import { notifyManager } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { shellCatalog } from "@/i18n/catalog/shell";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { globalQueryCache } from "@/lib/globalQueryCache";
import { isUnreportedLoadFailure } from "@/lib/queryErrorSurface";

const failedLoads = () => globalQueryCache.getAll().filter(isUnreportedLoadFailure);
const subscribe = (changed: () => void) => globalQueryCache.subscribe(notifyManager.batchCalls(changed));
const failedCount = () => failedLoads().length;

function loadAgain() {
  for (const query of failedLoads()) void query.fetch().catch(() => undefined);
}

/**
 * Stays on the page while something it needs could not be loaded, so an empty
 * list is not taken for "no records". It goes away when the data arrives.
 */
export function FailedLoadBanner() {
  const { t } = useModuleTranslation(shellCatalog);
  const count = useSyncExternalStore(subscribe, failedCount, failedCount);
  if (count === 0) return null;
  return (
    <div
      role="alert"
      data-testid="failed-load-banner"
      className="flex flex-wrap items-center gap-2 border-b bg-destructive/10 px-4 py-2 text-sm text-foreground"
    >
      <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
      <span className="min-w-0 flex-1">{t("shell.pageDataNotLoaded")}</span>
      <Button size="sm" variant="outline" onClick={loadAgain} data-testid="button-load-again">
        {t("shell.retry")}
      </Button>
    </div>
  );
}
