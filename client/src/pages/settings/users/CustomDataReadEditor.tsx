import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { customUserTypeText } from "@/i18n/customUserTypeTranslations";
import { customDataReadAllowed, verifiedCustomReadRules } from "@shared/customDataReadPolicy";
import type { CustomUserType } from "@shared/customUserTypes";

export function CustomDataReadEditor({
  entry,
  update,
}: {
  entry: CustomUserType;
  update: (entry: CustomUserType) => void;
}) {
  const language = useApplicationLanguageCode();
  const tr = (key: Parameters<typeof customUserTypeText>[0]) => customUserTypeText(key, language);
  return (
    <fieldset className="space-y-2 rounded border p-3">
      <legend className="font-medium">{tr("strictDataReads")}</legend>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={entry.strictDataReads === true}
          disabled={entry.businessActions === undefined}
          onChange={(event) =>
            update({
              ...entry,
              strictDataReads: event.target.checked ? true : undefined,
              customRoutePaths: event.target.checked ? entry.customRoutePaths : undefined,
              ...(entry.maskFinancialFields && !event.target.checked ? { maskFinancialFields: undefined } : {}),
            })
          }
        />
        {tr("strictDataReads")}
      </label>
      <p className="text-sm text-muted-foreground">{tr("strictDataReadsHint")}</p>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={entry.maskFinancialFields === true}
          disabled={!entry.strictDataReads}
          onChange={(event) => update({ ...entry, maskFinancialFields: event.target.checked ? true : undefined })}
        />
        Mask financial fields on reviewed master data
      </label>
      <p className="text-sm text-muted-foreground">
        Stock, supplier and customer records omit ungranted monetary fields. Opening cost and value require both
        permissions to avoid revealing one through the other. Unreviewed reports stay blocked.
      </p>
      <details>
        <summary className="cursor-pointer text-sm">{tr("verifiedDataRoutes")}</summary>
        <ul className="max-h-56 overflow-auto text-sm">
          {verifiedCustomReadRules
            .filter((rule) => rule.grants.length)
            .map((rule) => (
              <li key={rule.signature} className="border-t py-1">
                {rule.signature} ·{" "}
                {customDataReadAllowed({ ...entry, strictDataReads: true }, [rule.signature], false)
                  ? tr("configuredAllowed")
                  : tr("configuredDenied")}
              </li>
            ))}
        </ul>
      </details>
    </fieldset>
  );
}
