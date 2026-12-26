import type { Dispatch, SetStateAction } from "react";
// Extracted from ./FactoryContacts.tsx to keep that module under the source-size cap.
import { ErrorState } from "@/components/ui/page-state";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { DataTableToolbar } from "@/components/DataTableToolbar";
import { TableViewOptions } from "@/components/TableViewOptions";
import { PaginationBar } from "@/components/PaginationBar";
import { Button } from "@/components/ui/button";
import { BookMarked, Filter, Plus, RefreshCw, UsersRound } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CONTACT_COLUMNS, useFactoryContactsState, type Contact, type ContactFilter } from "./useFactoryContactsState";
import { FactoryContactsSectionContent } from "./FactoryContactsSectionContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText } from "@/i18n/catalog/factory-staff";

export function FactoryContactsSection({
  canCreateContact,
  columnRules,
  contactFilter,
  filtered,
  isLoading,
  loadFailed,
  refetch,
  openEdit,
  openNew,
  orderedContacts,
  pageSize,
  pages,
  prefs,
  queryClient,
  recordChanges,
  safePage,
  search,
  setContactFilter,
  setDeleteTarget,
  setPage,
  setPrefs,
  setSearch,
  show,
  summaryCards,
  visibility,
  visibleContacts,
}: Pick<
  ReturnType<typeof useFactoryContactsState>,
  | "canCreateContact"
  | "columnRules"
  | "contactFilter"
  | "filtered"
  | "isLoading"
  | "loadFailed"
  | "refetch"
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
>) {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  const renderFactoryContactsSectionContent = () =>
    filtered.length === 0 ? (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-border bg-white/80 px-4 py-20 text-center dark:border-indigo-400/20 dark:bg-card">
        <BookMarked className="mb-4 h-12 w-12 text-indigo-300 dark:text-indigo-400/50" />
        <p className="text-sm text-muted-foreground">
          {search || contactFilter !== "all"
            ? t("factory-staff.noContactsMatchYour")
            : t("factory-staff.noContactsYetAdd")}
        </p>
        {!search && contactFilter === "all" ? (
          canCreateContact && (
            <Button size="sm" className="mt-4" onClick={openNew}>
              <Plus className="me-1 h-4 w-4" /> {t("factory-staff.addContact")}
            </Button>
          )
        ) : (
          <ClearFiltersButton setSearch={setSearch} setContactFilter={setContactFilter} setPage={setPage} />
        )}
      </div>
    ) : columnRules.noMatches ? (
      <>
        {columnRules.controls}
        <p className="py-10 text-center text-sm text-muted-foreground" data-testid="factory-contacts-no-matches">
          {t("factory-staff.noContactsMatchThe")}
        </p>
      </>
    ) : (
      <>
        {columnRules.controls}
        <FactoryContactsSectionContent
          openEdit={openEdit}
          prefs={prefs}
          recordChanges={recordChanges}
          setDeleteTarget={setDeleteTarget}
          setPage={setPage}
          setPrefs={setPrefs}
          show={show}
          visibleContacts={visibleContacts}
        />
      </>
    );
  return (
    <div className="relative min-h-0 flex-1 overflow-y-auto">
      <div className="px-4 pt-5 sm:px-6">
        <PageHeader
          title={t("factory-staff.contacts")}
          subtitle={t("factory-staff.personalReferenceNamesNumbers")}
          icon={<UsersRound className="h-5 w-5 text-indigo-600 dark:text-violet-300" />}
          showBackButton
        >
          {renderContacts(orderedContacts, show)}
          {canCreateContact && <NewContactButton openNew={openNew} />}
        </PageHeader>
      </div>

      <div className="space-y-5 px-4 pb-6 sm:px-6">
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label={t("factory-staff.contactOverview")}>
          {summaryCards.map(({ label, value, icon: Icon, tone, iconTone }) => (
            <div
              key={label}
              className={`flex min-w-0 items-center gap-3 rounded-2xl border p-3 shadow-sm sm:p-4 ${tone}`}
            >
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:h-12 sm:w-12 ${iconTone}`}
              >
                <Icon className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-muted-foreground sm:text-sm">{label}</p>
                <p className="mt-0.5 text-2xl font-bold tabular-nums tracking-tight text-foreground dark:text-white">
                  {isLoading ? "—" : value.toLocaleString()}
                </p>
              </div>
            </div>
          ))}
        </div>

        <DataTableToolbar
          search={search}
          onSearchChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
          searchPlaceholder={t("factory-staff.searchNameRoleNumber")}
          className="mb-0 gap-3 rounded-xl border border-slate-200/90 bg-white/80 p-3 shadow-sm dark:border-indigo-400/15 dark:bg-card/80"
          actions={
            <>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-2 rounded-lg dark:border-indigo-400/30 dark:bg-muted"
                  >
                    <Filter className="h-4 w-4" aria-hidden="true" />
                    {tNode("factory-staff.filters", { value: contactFilter !== "all" ? " • 1" : "" })}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-48">
                  <DropdownMenuLabel>{t("factory-staff.showContacts")}</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={contactFilter}
                    onValueChange={(value) => {
                      setContactFilter(value as ContactFilter);
                      setPage(1);
                    }}
                  >
                    <DropdownMenuRadioItem value="all">{t("factory-staff.allContacts")}</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="has-phone">
                      {t("factory-staff.withPhoneNumber")}
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="has-notes">{t("factory-staff.withNotes")}</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="missing-phone">
                      {t("factory-staff.withoutPhoneNumber")}
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="missing-notes">
                      {t("factory-staff.withoutNotes")}
                    </DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
              <TableViewOptions
                columns={CONTACT_COLUMNS}
                visibility={visibility}
                density={prefs.density}
                onVisibilityChange={(key, value) => setPrefs({ columns: { ...visibility, [key]: value } })}
                onDensityChange={(value) => setPrefs({ density: value })}
              />
              <RefreshContactsButton queryClient={queryClient} />
            </>
          }
        />
        {isLoading ? (
          renderContactsLoading()
        ) : loadFailed ? (
          <ErrorState onAction={() => void refetch()} actionLabel={t("factory-staff.tryAgain")} />
        ) : (
          renderFactoryContactsSectionContent()
        )}

        <PaginationBar
          page={safePage}
          totalPages={pages}
          total={orderedContacts.length}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPrefs({ pageSize: size });
            setPage(1);
          }}
          noun={t("factory-staff.contacts2")}
        />
      </div>
    </div>
  );
}

function renderContacts(orderedContacts: Contact[], show: (key: string) => boolean) {
  return (
    <RowsExportMenu
      title={factoryStaffText("factory-staff.contacts")}
      rows={orderedContacts}
      columns={[
        { header: factoryStaffText("factory-staff.name"), value: (c) => c.name },
        ...(show("role") ? [{ header: factoryStaffText("factory-staff.role"), value: (c: Contact) => c.role }] : []),
        {
          header: factoryStaffText("factory-staff.phoneNumbers"),
          value: (c) => c.numbers.map((n) => (n.label ? `${n.number} (${n.label})` : n.number)).join("\n"),
        },
        ...(show("notes") ? [{ header: factoryStaffText("factory-staff.notes"), value: (c: Contact) => c.notes }] : []),
      ]}
      resource="factory.employees"
      data-testid="button-export-contacts"
    />
  );
}

function renderContactsLoading() {
  return (
    <div className="space-y-2" aria-label={factoryStaffText("factory-staff.loadingContacts")}>
      {[1, 2, 3, 4].map((i) => (
        <div
          key={i}
          className="h-12 animate-pulse rounded-xl border border-border bg-white/70 dark:border-indigo-400/15 dark:bg-muted"
        />
      ))}
    </div>
  );
}

function NewContactButton({ openNew }: { openNew: () => void }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <Button
      size="sm"
      onClick={openNew}
      data-testid="button-add-contact"
      className="gap-2 rounded-lg border border-indigo-500/40 bg-blue-600 font-semibold text-white shadow-md shadow-indigo-600/20 hover:bg-blue-700 dark:border-violet-400/40"
    >
      <Plus className="h-4 w-4" />
      {t("factory-staff.addContact")}
    </Button>
  );
}

function RefreshContactsButton({
  queryClient,
}: {
  queryClient: ReturnType<typeof useFactoryContactsState>["queryClient"];
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <Button
      type="button"
      size="icon"
      variant="outline"
      aria-label={t("factory-staff.refreshContacts")}
      title={t("factory-staff.refreshContacts")}
      className="h-9 w-9 rounded-lg dark:border-indigo-400/30 dark:bg-muted"
      onClick={() => void queryClient.invalidateQueries({ queryKey: ["/api/factory/contacts"] })}
    >
      <RefreshCw className="h-4 w-4" aria-hidden="true" />
    </Button>
  );
}

function ClearFiltersButton({
  setSearch,
  setContactFilter,
  setPage,
}: {
  setSearch: Dispatch<SetStateAction<string>>;
  setContactFilter: Dispatch<SetStateAction<ContactFilter>>;
  setPage: Dispatch<SetStateAction<number>>;
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <Button
      size="sm"
      variant="outline"
      className="mt-4"
      onClick={() => {
        setSearch("");
        setContactFilter("all");
        setPage(1);
      }}
    >
      {t("factory-staff.clearFilters")}
    </Button>
  );
}
