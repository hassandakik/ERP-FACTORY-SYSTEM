import { BulkPermissionButtons } from "./BulkPermissionButtons";
import { customFactoryPages } from "@shared/customFactoryPages";
import type { CustomUserType } from "@shared/customUserTypes";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { customUserTypeText } from "@/i18n/customUserTypeTranslations";

export function CustomFactoryPageEditor({
  entry,
  update,
  search,
}: {
  entry: CustomUserType;
  update: (entry: CustomUserType) => void;
  search: string;
}) {
  const language = useApplicationLanguageCode();
  const tr = (key: Parameters<typeof customUserTypeText>[0]) => customUserTypeText(key, language);
  const pages = entry.factoryPages;
  const shown = customFactoryPages.filter((page) =>
    (page.label + " " + page.group).toLowerCase().includes(search.trim().toLowerCase())
  );
  return (
    <fieldset className="space-y-2 rounded border p-3">
      <legend className="font-medium">{tr("factoryPages")}</legend>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={pages !== undefined}
          onChange={(event) => update({ ...entry, factoryPages: event.target.checked ? [] : undefined })}
        />
        {tr("restrictFactoryPages")}
      </label>
      <p className="text-sm text-muted-foreground">{tr("factoryPageHint")}</p>
      {pages && (
        <div className="space-y-2">
          <BulkPermissionButtons
            keys={shown.map((p) => p.key)}
            current={pages}
            update={(factoryPages) => update({ ...entry, factoryPages })}
          />
          <div className="grid gap-2 sm:grid-cols-2 max-h-72 overflow-auto">
            {shown.map((page) => (
              <label key={page.key} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={pages.includes(page.key)}
                  onChange={() =>
                    update({
                      ...entry,
                      factoryPages: pages.includes(page.key)
                        ? pages.filter((key) => key !== page.key)
                        : [...pages, page.key],
                    })
                  }
                />
                {page.label}
              </label>
            ))}
          </div>
        </div>
      )}
    </fieldset>
  );
}
