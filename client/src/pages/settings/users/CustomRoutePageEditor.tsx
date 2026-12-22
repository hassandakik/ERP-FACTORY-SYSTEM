import type { CustomUserType } from "@shared/customUserTypes";
import { customRoutePages } from "@shared/customRoutePages";
import { setSelectedKeys } from "@shared/customTypeEditorTools";
import { BulkPermissionButtons } from "./BulkPermissionButtons";

export function CustomRoutePageEditor({
  entry,
  update,
  search,
}: {
  entry: CustomUserType;
  update: (entry: CustomUserType) => void;
  search: string;
}) {
  const selected = entry.customRoutePaths;
  const visible = customRoutePages.filter((page) =>
    [page.label, page.path, page.area].join(" ").toLowerCase().includes(search.trim().toLowerCase())
  );
  return (
    <fieldset className="space-y-2 rounded border p-3">
      <legend className="font-medium">Individual page access (pilot)</legend>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={selected !== undefined}
          disabled={!entry.strictDataReads}
          onChange={(event) => update({ ...entry, customRoutePaths: event.target.checked ? [] : undefined })}
        />
        Restrict individual page routes
      </label>
      <p className="text-sm text-muted-foreground">
        Requires verified data restrictions. These selections only narrow existing access. Unreviewed data requests and
        uncatalogued routes remain blocked; selecting a route does not make every feature on it available. For listed
        hub tabs, select the parent page and each tab you want.
      </p>
      {selected !== undefined && (
        <>
          <BulkPermissionButtons
            keys={visible.map((page) => page.path)}
            current={selected}
            update={(customRoutePaths) => update({ ...entry, customRoutePaths })}
          />
          <div className="max-h-80 overflow-auto divide-y">
            {visible.map((page) => (
              <label key={page.path} className="flex gap-2 py-2 text-sm">
                <input
                  type="checkbox"
                  checked={selected.includes(page.path)}
                  onChange={(event) =>
                    update({ ...entry, customRoutePaths: setSelectedKeys(selected, [page.path], event.target.checked) })
                  }
                />
                <span>
                  {page.label}
                  <span className="block text-xs text-muted-foreground">{page.path}</span>
                </span>
              </label>
            ))}
          </div>
        </>
      )}
    </fieldset>
  );
}
