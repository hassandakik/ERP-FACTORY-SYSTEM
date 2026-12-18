import { formatDateTime } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";
export function OfflineSavedPagePicker({
  page,
  pages,
  onPageChange,
  coherentRevision,
}: {
  page: number;
  pages: readonly { page: number; cachedAt: number }[];
  onPageChange: (page: number) => void;
  coherentRevision?: string | null;
}) {
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);

  const available = [...new Map(pages.map((item) => [item.page, item])).values()].sort((a, b) => a.page - b.page);
  if (available.length < 2) return null;
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm">
      <span>{t("offline-workspace.offlineSavedPagePicker.independentlySavedPage")}</span>
      <select
        className="rounded border bg-background p-2"
        value={page}
        onChange={(event) => onPageChange(Number(event.target.value))}
      >
        {!available.some((item) => item.page === page) && <option value={page}>Page {page} unavailable</option>}
        {available.map((item) => (
          <option key={item.page} value={item.page}>
            Page {item.page} · saved {formatDateTime(item.cachedAt)}
          </option>
        ))}
      </select>
      <span className="text-muted-foreground">
        {coherentRevision
          ? "All pages were prepared from one verified dataset revision."
          : "Pages may come from different dataset revisions; no combined total is shown."}
      </span>
    </label>
  );
}
