// Extracted from ./FactoryContactsSection.tsx
import type { Contact } from "@/pages/factory/contacts/useFactoryContactsStateModel";
import type { DataTableColumn } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";

import { ArrowUpDown, Pencil, Phone, Trash2 } from "lucide-react";
import { CopyButton, roleAccent, useFactoryContactsState } from "./useFactoryContactsState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, FactoryStaffMessage } from "@/i18n/catalog/factory-staff";

const PHONE_NUMBERS_COLUMN: DataTableColumn<Contact> = {
  id: "phoneNumbers",
  header: <FactoryStaffMessage k="factory-staff.phoneNumbers" />,
  headerClassName: "text-indigo-900 dark:text-indigo-100",
  className: "align-top",
  cell: (c) =>
    c.numbers.length > 0 ? (
      <div className="space-y-0.5">
        {c.numbers.map((n, i) => (
          <div key={i} className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm">
            <Phone className="h-3.5 w-3.5 shrink-0 text-success-soft-foreground" aria-hidden="true" />
            <span className="font-mono font-medium text-foreground">{n.number}</span>
            {n.label && <span className="text-xs text-muted-foreground">({n.label})</span>}
            <CopyButton text={n.number} />
          </div>
        ))}
      </div>
    ) : (
      <span className="text-xs text-muted-foreground">—</span>
    ),
};

export function FactoryContactsSectionContent({
  openEdit,
  prefs,
  recordChanges,
  setDeleteTarget,
  setPage,
  setPrefs,
  show,
  visibleContacts,
}: Pick<
  Pick<
    ReturnType<typeof useFactoryContactsState>,
    | "canCreateContact"
    | "contactFilter"
    | "filtered"
    | "isLoading"
    | "openEdit"
    | "openNew"
    | "orderedContacts"
    | "pageSize"
    | "pages"
    | "prefs"
    | "queryClient"
    | "recordChanges"
    | "safePage"
    | "search"
    | "setContactFilter"
    | "setDeleteTarget"
    | "setPage"
    | "setPrefs"
    | "setSearch"
    | "show"
    | "summaryCards"
    | "visibility"
    | "visibleContacts"
  >,
  "openEdit" | "prefs" | "recordChanges" | "setDeleteTarget" | "setPage" | "setPrefs" | "show" | "visibleContacts"
>) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="rounded-2xl border border-border bg-white/90 p-1 shadow-lg shadow-slate-200/30 dark:border-indigo-400/25 dark:bg-card/95 dark:shadow-black/20 sm:p-1.5">
      <DataTable
        columns={[
          {
            id: "name",
            header: (
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-sm text-start hover:text-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:hover:text-white"
                onClick={() => {
                  setPrefs({ sortDir: prefs.sortDir === "desc" ? "asc" : "desc" });
                  setPage(1);
                }}
                aria-label={t("factory-staff.sortByName", {
                  value: String(
                    prefs.sortDir === "desc" ? t("factory-staff.ascending") : t("factory-staff.descending")
                  ),
                })}
                title={t("factory-staff.sortByName2")}
              >
                {t("factory-staff.name")} <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ),
            label: t("factory-staff.name"),
            headerClassName: "w-[180px] text-indigo-900 dark:text-indigo-100",
            className: "align-top font-semibold text-foreground",
            cell: (c) => c.name,
          },
          show("role") && {
            id: "role",
            header: t("factory-staff.role"),
            headerClassName: "w-[140px] text-indigo-900 dark:text-indigo-100",
            className: "align-top",
            cell: (c) => {
              return c.role ? (
                <span
                  className={`inline-flex max-w-full items-center rounded-md border px-2 py-1 text-[11px] font-semibold leading-tight ${roleAccent(c.role)}`}
                >
                  {c.role}
                </span>
              ) : (
                <span className="text-xs text-muted-foreground">—</span>
              );
            },
          },
          PHONE_NUMBERS_COLUMN,
          show("notes") && {
            id: "notes",
            header: t("factory-staff.notes"),
            headerClassName: "text-indigo-900 dark:text-indigo-100",
            className: "align-top sm:max-w-[260px]",
            cell: (c) => {
              return c.notes ? (
                <p className="line-clamp-3 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
                  {c.notes}
                </p>
              ) : (
                <span className="text-xs text-muted-foreground">—</span>
              );
            },
          },
          {
            id: "actions",
            header: t("factory-staff.actions"),
            align: "end",
            headerClassName: "w-[95px] text-indigo-900 dark:text-indigo-100",
            className: "align-top",
            phone: "actions",
            cell: (c) => {
              return (
                recordChanges.allowed && (
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 rounded-lg text-indigo-600 hover:bg-indigo-100 hover:text-indigo-800 dark:text-blue-300 dark:hover:bg-blue-400/15"
                      aria-label={t("factory-staff.edit2", { name: String(c.name) })}
                      data-testid={`button-edit-contact-${c.id}`}
                      onClick={() => openEdit(c)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 rounded-lg text-destructive-soft-foreground hover:bg-destructive-soft hover:text-destructive-soft-foreground"
                      aria-label={t("factory-staff.delete2", { name: String(c.name) })}
                      data-testid={`button-delete-contact-${c.id}`}
                      onClick={() => setDeleteTarget(c)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )
              );
            },
          },
        ]}
        rows={visibleContacts}
        rowKey={(c) => c.id}
        rowProps={() => ({
          className:
            "group border-slate-200/80 odd:bg-white even:bg-slate-50/80 hover:bg-indigo-50/70 dark:border-indigo-400/15 dark:odd:bg-card dark:even:bg-muted/30 dark:hover:bg-indigo-500/15",
        })}
        density={prefs.density}
        data-testid="factory-contacts-table"
        wrapperClassName="rounded-xl border-0 dark:border-0"
      />
    </div>
  );
}
