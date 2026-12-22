import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { customUserTypeText } from "@/i18n/customUserTypeTranslations";
import { customBusinessCapabilities } from "@shared/customBusinessActions";
import pageCatalog from "@shared/permissions-v2-page-catalog.json";

/** A reference list, not a claim that all listed reads have independent custom grants. */
export function CustomPageCoverage({ search }: { search: string }) {
  const language = useApplicationLanguageCode();
  const tr = (key: Parameters<typeof customUserTypeText>[0]) => customUserTypeText(key, language);
  const visible = pageCatalog.pages.filter((page) =>
    [page.label, page.area, ...page.paths].join(" ").toLowerCase().includes(search.trim().toLowerCase())
  );
  return (
    <details className="rounded border p-3">
      <summary className="cursor-pointer font-medium">
        {tr("pageCatalog")} ({visible.length})
      </summary>
      <p className="my-2 text-sm text-muted-foreground">{tr("pageCatalogHint")}</p>
      <ul className="max-h-80 divide-y overflow-auto text-sm">
        {visible.map((page) => {
          const verified = customBusinessCapabilities.filter(
            (capability) => capability.resource === page.resource && page.actions.includes(capability.action)
          );
          return (
            <li key={page.id} className="py-2">
              <div className="font-medium">{page.label}</div>
              <div className="text-muted-foreground">
                {page.area} · {page.paths.join(", ")}
              </div>
              <div>
                {verified.length ? verified.map((capability) => capability.action).join(", ") : tr("noVerifiedAction")}
              </div>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
