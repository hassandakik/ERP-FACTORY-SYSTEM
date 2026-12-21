import { useState } from "react";
import { CustomDeleteWindowInput } from "./CustomDeleteWindowInput";
import { customBusinessGrantFor, type CustomBusinessGrant } from "@shared/customBusinessActions";
import { customRoutePages } from "@shared/customRoutePages";
import { PAGE_ACTION_COLUMNS, reviewedPageActions } from "@shared/customPageActions";
import { setBusinessGrants, setSelectedKeys } from "@shared/customTypeEditorTools";
import type { CustomUserType } from "@shared/customUserTypes";

type MatrixProps = { entry: CustomUserType; update: (entry: CustomUserType) => void; search: string };
type ReviewedAction = (typeof reviewedPageActions)[number];

function changeAction(entry: CustomUserType, rule: ReviewedAction, enabled: boolean): CustomUserType {
  const resource = rule.resource;
  const action = rule.action;
  const businessActions =
    resource && (enabled || action === "delete") && (action === "create" || action === "edit" || action === "delete")
      ? setBusinessGrants(entry.businessActions ?? [], [{ resource, action }], enabled)
      : entry.businessActions;
  return {
    ...entry,
    businessActions,
    pageActionSignatures: setSelectedKeys(entry.pageActionSignatures ?? [], [rule.signature], enabled),
  };
}

export function CustomPageActionMatrix({ entry, update, search }: MatrixProps) {
  const [showAll, setShowAll] = useState(false);
  const selected = entry.pageActionSignatures;
  const visible = customRoutePages.filter((page) => {
    const matches = [page.label, page.path, page.area].join(" ").toLowerCase().includes(search.trim().toLowerCase());
    return matches && (showAll || reviewedPageActions.some((rule) => rule.page === page.path));
  });
  return (
    <fieldset className="space-y-2 rounded border p-3">
      <legend className="font-medium">Individual page actions (pilot)</legend>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={selected !== undefined}
          disabled={entry.businessActions === undefined}
          onChange={(event) => update({ ...entry, pageActionSignatures: event.target.checked ? [] : undefined })}
        />
        Restrict reviewed operations individually
      </label>
      <p className="text-sm text-muted-foreground">
        Requires verified business actions. Selections narrow the existing grants. Shared API operations apply wherever
        the same operation is used. A dash means not yet reviewed; it does not grant access. Enable verified data
        restrictions to block unreviewed read/export requests. Browser printing cannot be prevented for data already
        displayed.
      </p>
      {selected !== undefined && (
        <>
          <label className="flex gap-2 text-sm">
            <input type="checkbox" checked={showAll} onChange={(event) => setShowAll(event.target.checked)} />
            Show all pages, including unreviewed actions
          </label>
          <div className="max-h-96 overflow-auto rounded border">
            <table className="w-full min-w-[56rem] text-sm">
              <thead className="sticky top-0 bg-background">
                <tr>
                  <th scope="col" className="p-2 text-start">
                    Page
                  </th>
                  {PAGE_ACTION_COLUMNS.map((action) => (
                    <th key={action} scope="col" className="p-2 capitalize">
                      {action}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((page) => (
                  <tr key={page.path} className="border-t">
                    <th scope="row" className="p-2 text-start font-medium">
                      {page.label}
                      <span className="block text-xs text-muted-foreground">{page.path}</span>
                    </th>
                    {PAGE_ACTION_COLUMNS.map((action) => (
                      <td key={action} className="p-2 align-top text-center">
                        <ActionCell page={page.path} action={action} entry={entry} update={update} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">
            Excel template export requires stock report export, Excel and stock page grants. Selling price requires its
            field permission; with masking disabled the full template also requires selling price. For deletion, 1 day
            means today only in the company timezone. Unlimited removes the age limit, not accounting or record
            safeguards.
          </p>
        </>
      )}
    </fieldset>
  );
}

function ActionCell({
  page,
  action,
  entry,
  update,
}: Pick<MatrixProps, "entry" | "update"> & { page: string; action: string }) {
  const rules = reviewedPageActions.filter((rule) => rule.page === page && rule.action === action);
  if (!rules.length)
    return (
      <span aria-label="Not reviewed" title="Not reviewed">
        —
      </span>
    );
  return (
    <div className="space-y-1">
      {rules.map((rule) => (
        <PageActionToggle key={rule.signature} rule={rule} entry={entry} update={update} showLabel={rules.length > 1} />
      ))}
    </div>
  );
}

function PageActionToggle({
  rule,
  entry,
  update,
  showLabel,
}: Pick<MatrixProps, "entry" | "update"> & { rule: ReviewedAction; showLabel: boolean }) {
  const grant =
    rule.resource && rule.action === "delete"
      ? customBusinessGrantFor(entry.businessActions ?? [], { resource: rule.resource, action: "delete" })
      : undefined;
  const selected = entry.pageActionSignatures?.includes(rule.signature) ?? false;
  const checked = selected && (rule.action !== "delete" || !!grant);
  const label = rule.page + " " + rule.label;
  function changeWindow(next: CustomBusinessGrant) {
    update({
      ...entry,
      businessActions: (entry.businessActions ?? []).map((current) =>
        current.resource === next.resource && current.action === "delete" ? next : current
      ),
    });
  }
  return (
    <div className="space-y-1">
      <label className="flex items-center justify-center gap-1" title={rule.signature}>
        <input
          type="checkbox"
          aria-label={label}
          checked={checked}
          onChange={(event) => update(changeAction(entry, rule, event.target.checked))}
        />
        {showLabel && <span className="text-xs">{rule.label}</span>}
      </label>
      {selected && grant && <CustomDeleteWindowInput grant={grant} change={changeWindow} label={label} />}
    </div>
  );
}
