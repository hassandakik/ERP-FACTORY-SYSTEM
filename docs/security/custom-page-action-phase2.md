# Custom user types — Phase 2 reviewed page actions

**Status: partial pilot, not production certification.** Existing records, employee permissions, saved types and roles are unchanged unless an administrator explicitly edits and saves a custom type. No migration, production write, or new API registration is included.

## Model and enforcement

- Optional `pageActionSignatures` selects exact registered reviewed operation signatures. Absent means legacy behavior; empty denies all reviewed business mutations. It requires existing `businessActions`; it cannot grant a role, grant a page, override the create/body validator, widen company scope, or bypass a deletion window.
- The server rechecks the selected signature using the registered route resolver, never browser path, Referer or caller-provided page name. Every matched signature must be selected; fallback routes deny. Locked record deletion revalidates the exact verified delete selection in the transaction.
- The matrix offers create, edit, delete, approve, reverse, export and print columns and lists all catalog pages on request. Only reviewed operations have checkboxes. A dash is unreviewed, not a grant. Each shared endpoint is one operation; if several pages or a rental warehouse/shop use the same handler, selecting it does not create independent authorization by browser origin. Separate server semantics are required for finer subdivisions.
- Existing verified mutation coverage is 22 signatures. The matrix adds independent selection of those signatures rather than opening additional writes. A reviewed stock grade/category Excel template is the first document action. It requires selected signature, stock page, inventory module, selling-price, stock-export and Excel grants, and the Stock Items hub/tab if route restrictions are enabled.
- Its existing handler now joins stock group, grade and category in the authorized company, and still reads only that company's stock. This also prevents inconsistent cross-company taxonomy references from leaking names in the workbook.
- Stock Items reflects opt-in selection in the toolbar and item edit controls. Single item deletion uses the existing verified DELETE endpoint instead of bulk POST for pilot users; bulk delete and other unreviewed stock changes stay unavailable. The stock template download is controlled separately. No legacy button or bulk operation is changed for users without the opt-in field.
- With strict data-read restrictions enabled, unreviewed company-bound GET/HEAD reads are denied, including unreviewed exports. Without them, only the one reviewed export is governed by the new matrix; existing permissions for other reads/exports are not changed. Local browser printing/copying of already delivered data cannot be prevented by a backend permission.

## Remaining

Independent approval/reversal/print endpoints, all remaining export routes, business mutation and read dependency coverage, UI parity across the remaining pages and finer shared-handler subdivisions still need individual review and focused tests. Existing accounting safeguards must remain intact. No claim is made that 335 route patterns have complete action enforcement.

## HMD connector

Reviewed non-tool exclusion: no API registration, method/path, connector operation, role elevation, or tool activation has been added. The new type field is administrative configuration plus an additive self-access read; the selected action gate narrows already reviewed operations. The existing stock export's company joins are tightened. The static route and page-action manifests are not changed by this pilot.

## Testing

Focused Node and UI tests cover exact signature selection, duplicates/unknown paths, fallback and multiple matches, independent action selection, strict document/financial grant requirements, and preserving existing member assignments. Rolled-back PostgreSQL HTTP tests cover two users sharing a type, action revocation, separate edit/delete, export denial/allow, workbook data isolation including a deliberately inconsistent foreign group reference, and unchanged unrelated role behavior.
