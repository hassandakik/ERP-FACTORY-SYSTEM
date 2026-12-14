import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import releaseHistory from "@/lib/releaseHistory.json";
import { defineModuleCatalog, useModuleTranslation } from "@/i18n/moduleCatalog";
import english from "@/i18n/catalog/release.en.json";

const releaseCatalog = defineModuleCatalog("release", english, {
  ar: () => import("@/i18n/catalog/release.ar.json"),
  fr: () => import("@/i18n/catalog/release.fr.json"),
});

declare const __DAKZO_RELEASE_BUILD__: { commit: string; builtAt: string };

const build = typeof __DAKZO_RELEASE_BUILD__ === "undefined" ? null : __DAKZO_RELEASE_BUILD__;
const currentVersion = releaseHistory[0].version;

export function ReleaseInformation() {
  const { t } = useModuleTranslation(releaseCatalog);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="rounded-sm text-[11px] text-muted-foreground font-mono tracking-wide hover:text-foreground hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          data-testid="button-release-information"
          aria-label={t("release.versionLabel", { version: currentVersion })}
        >
          v{currentVersion}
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
              <dd className="font-mono break-all">{build?.commit || t("release.unavailable")}</dd>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <dt className="text-muted-foreground">{t("release.buildTime")}</dt>
              <dd className="font-mono">{build?.builtAt || t("release.unavailable")}</dd>
            </div>
          </dl>
          <div className="space-y-3">
            {releaseHistory.map((release) => (
              <section key={release.version} className="space-y-1 border-b pb-3 last:border-b-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">v{release.version}</h3>
                  <time dateTime={release.date} className="text-xs text-muted-foreground">
                    {release.date}
                  </time>
                </div>
                <ul className="list-disc space-y-1 ps-5 text-sm text-muted-foreground">
                  {release.changes.map((change) => (
                    <li key={change}>{change}</li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
