import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Suspense } from "react";
import { lazyRetry } from "@/lib/lazyRetry";
import { defineModuleCatalog, useModuleTranslation } from "@/i18n/moduleCatalog";
import english from "@/i18n/catalog/release.en.json";
import { readReleaseBuild } from "@/lib/releaseBuild";
import { useReleaseHistory } from "@/lib/useReleaseHistory";

const releaseCatalog = defineModuleCatalog("release", english, {
  ar: () => import("@/i18n/catalog/release.ar.json"),
  fr: () => import("@/i18n/catalog/release.fr.json"),
});

const ReleaseHistoryList = lazyRetry(() => import("./ReleaseHistoryList"));

export function ReleaseInformation() {
  const { t } = useModuleTranslation(releaseCatalog);
  const build = readReleaseBuild();
  const history = useReleaseHistory(!!build.syncing);
  const verified = history.data?.[0];
  const syncing = !!build.syncing && verified?.syncing !== false;
  const currentVersion = build.syncing ? (verified?.version ?? build.version) : build.version;
  const mismatch = history.error?.message === "release-history-build-mismatch";
  const shownVersion = mismatch
    ? `${currentVersion} · ${t("release.reloadShort")}`
    : syncing
      ? `${currentVersion} · ${t("release.syncingShort")}`
      : currentVersion;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="rounded-sm text-[11px] text-muted-foreground font-mono tracking-wide hover:text-foreground hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          data-testid="button-release-information"
          aria-label={t("release.versionLabel", { version: shownVersion })}
        >
          v{shownVersion}
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("release.title", { version: currentVersion })}</DialogTitle>
          <DialogDescription>{t("release.description")}</DialogDescription>
        </DialogHeader>
        <DialogBody className="max-h-[60vh] space-y-4">
          <dl className="space-y-1 rounded-md border p-3 text-xs">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <dt className="text-muted-foreground">{t("release.commit")}</dt>
              <dd className="font-mono break-all">{build.commit || t("release.unavailable")}</dd>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <dt className="text-muted-foreground">{t("release.buildTime")}</dt>
              <dd className="font-mono">{build.builtAt || t("release.unavailable")}</dd>
            </div>
          </dl>
          {syncing && !mismatch && (
            <p role="status" className="text-sm text-muted-foreground">
              {t("release.syncingDescription")}
            </p>
          )}
          <Suspense fallback={<p role="status">{t("release.loading")}</p>}>
            <ReleaseHistoryList />
          </Suspense>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
