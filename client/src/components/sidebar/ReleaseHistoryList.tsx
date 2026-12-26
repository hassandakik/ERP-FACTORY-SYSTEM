import { useQuery } from "@tanstack/react-query";
import { defineModuleCatalog, useModuleTranslation } from "@/i18n/moduleCatalog";
import english from "@/i18n/catalog/release.en.json";
import { fetchReleaseHistory, readReleaseBuild } from "@/lib/releaseBuild";

const releaseCatalog = defineModuleCatalog("release", english, {
  ar: () => import("@/i18n/catalog/release.ar.json"),
  fr: () => import("@/i18n/catalog/release.fr.json"),
});

// Fetched, not bundled: a bundled history changed a hashed chunk on every release
// and, through the import graph, the hashes of hundreds of unrelated chunks.
export default function ReleaseHistoryList() {
  const { t } = useModuleTranslation(releaseCatalog);
  const { version, commit } = readReleaseBuild();
  const history = useQuery({
    queryKey: ["release-history", version, commit],
    queryFn: ({ signal }) => fetchReleaseHistory(signal),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: 1,
  });
  if (history.isPending) return <p role="status">{t("release.loading")}</p>;
  if (history.isError)
    return (
      <p role="alert">
        {t(history.error.message === "release-history-build-mismatch" ? "release.historyMismatch" : "release.unavailable")}
      </p>
    );
  return (
    <div className="space-y-3">
      {history.data.map((release) => (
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
  );
}
