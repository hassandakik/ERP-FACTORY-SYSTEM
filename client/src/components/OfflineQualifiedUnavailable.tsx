import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";
export function OfflineQualifiedUnavailable({ heading, children }: { heading: string; children: React.ReactNode }) {
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);

  return (
    <section className="flex flex-col gap-3 sm:p-4 md:p-6" aria-labelledby="offline-qualified-unavailable-heading">
      <h2 className="text-xl font-semibold" id="offline-qualified-unavailable-heading">
        {heading}
      </h2>
      <p role="status">{t("offline-workspace.offlineQualifiedUnavailable.thisPageIsUnavailableOffline")}</p>
      <p className="max-w-3xl text-sm text-muted-foreground">{children}</p>
    </section>
  );
}
