import { Button } from "@/components/ui/button";
import { setBusinessGrants } from "@shared/customTypeEditorTools";
import type { CustomUserType } from "@shared/customUserTypes";
import {
  customBusinessCapabilities,
  customBusinessGrantFor,
  type CustomBusinessGrant,
} from "@shared/customBusinessActions";
import pageCatalog from "@shared/permissions-v2-page-catalog.json";
import { Input } from "@/components/ui/input";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { customUserTypeText } from "@/i18n/customUserTypeTranslations";

interface Props {
  entry: CustomUserType;
  update: (entry: CustomUserType) => void;
  search: string;
}

export function CustomBusinessActionsEditor({ entry, update, search }: Props) {
  const language = useApplicationLanguageCode();
  const tr = (key: Parameters<typeof customUserTypeText>[0]) => customUserTypeText(key, language);
  const grants = entry.businessActions;
  const shown = customBusinessCapabilities.filter(({ resource, action }) => {
    const labels = pageCatalog.pages.filter((page) => page.resource === resource).map((page) => page.label);
    return [resource, action, ...labels].join(" ").toLowerCase().includes(search.trim().toLowerCase());
  });
  function change(action: CustomBusinessGrant, enabled: boolean) {
    const rest = (grants ?? []).filter((grant) => grant.resource !== action.resource || grant.action !== action.action);
    update({ ...entry, businessActions: enabled ? [...rest, action] : rest });
  }

  return (
    <fieldset className="space-y-3 rounded border p-3">
      <legend className="font-medium">{tr("verifiedActions")}</legend>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={grants !== undefined}
          onChange={(event) =>
            update({
              ...entry,
              businessActions: event.target.checked ? [] : undefined,
              strictDataReads: event.target.checked ? entry.strictDataReads : undefined,
            })
          }
        />
        {tr("enforceActions")}
      </label>
      <p className="text-sm text-muted-foreground">{tr("limitedActionCoverage")}</p>
      {grants !== undefined && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={!shown.length}
            onClick={() => update({ ...entry, businessActions: setBusinessGrants(grants, shown, true) })}
          >
            {tr("selectShown")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!shown.length}
            onClick={() => update({ ...entry, businessActions: setBusinessGrants(grants, shown, false) })}
          >
            {tr("clearShown")}
          </Button>
        </div>
      )}
      {grants !== undefined &&
        shown.map(({ resource, action }) => {
          const grant = customBusinessGrantFor(grants, { resource, action });
          const pages = pageCatalog.pages.filter((page) => page.resource === resource && page.actions.includes(action));
          return (
            <div key={resource + ":" + action} className="space-y-2 border-t pt-2">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={!!grant}
                  onChange={(event) =>
                    change({ resource, action, ...(action === "delete" ? { days: 1 } : {}) }, event.target.checked)
                  }
                />
                {tr(action === "create" ? "createRecords" : action === "edit" ? "editRecords" : "deleteRecords")} ·{" "}
                {pages.map((page) => page.label).join(", ") || resource}
              </label>
              {grant?.action === "delete" && <DeleteWindow grant={grant} change={(next) => change(next, true)} />}
            </div>
          );
        })}
    </fieldset>
  );
}

function DeleteWindow({ grant, change }: { grant: CustomBusinessGrant; change: (grant: CustomBusinessGrant) => void }) {
  const language = useApplicationLanguageCode();
  const tr = (key: Parameters<typeof customUserTypeText>[0]) => customUserTypeText(key, language);
  return (
    <div className="flex flex-wrap items-center gap-2 pl-6">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={grant.days === null}
          onChange={(event) => change({ ...grant, days: event.target.checked ? null : 1 })}
        />
        {tr("unlimitedDays")}
      </label>
      {grant.days !== null && (
        <label className="flex items-center gap-2">
          {tr("deletionDays")}
          <Input
            type="number"
            min={1}
            step={1}
            value={grant.days ?? 1}
            className="w-28"
            onChange={(event) => change({ ...grant, days: Number(event.target.value) })}
          />
        </label>
      )}
    </div>
  );
}
