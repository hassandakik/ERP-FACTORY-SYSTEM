import { ErrorText } from "@/components/error-help/ErrorText";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, X } from "lucide-react";
import { useFactoryContactsState } from "./useFactoryContactsState";
import { FactoryContactsSection } from "./FactoryContactsSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField, FormTextareaField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";

export default function FactoryContacts() {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  const {
    columnRules,
    addNumber,
    canCreateContact,
    contactFilter,
    deleteMutation,
    deleteTarget,
    dialogOpen,
    editingContact,
    filtered,
    form,
    handleSubmit,
    isLoading,
    openEdit,
    openNew,
    orderedContacts,
    pageSize,
    pages,
    prefs,
    recordChanges,
    removeNumber,
    safePage,
    saveMutation,
    saving,
    search,
    setContactFilter,
    setDeleteTarget,
    setDialogOpen,
    setForm,
    setNumber,
    setPage,
    setPrefs,
    setSearch,
    show,
    summaryCards,
    visibility,
    visibleContacts,
    loadFailed,
    refetch,
  } = useFactoryContactsState();

  const dialogForm = useLinkedDialogForm(form);
  const contactFilters = { contactFilter, search, setContactFilter, setSearch };
  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden bg-background text-foreground">
      {renderFactoryContactsDiv()}
      <FactoryContactsSection
        canCreateContact={canCreateContact}
        columnRules={columnRules}
        {...contactFilters}
        filtered={filtered}
        isLoading={isLoading}
        loadFailed={loadFailed}
        refetch={refetch}
        openEdit={openEdit}
        openNew={openNew}
        orderedContacts={orderedContacts}
        pageSize={pageSize}
        pages={pages}
        prefs={prefs}
        recordChanges={recordChanges}
        safePage={safePage}
        setDeleteTarget={setDeleteTarget}
        setPage={setPage}
        setPrefs={setPrefs}
        show={show}
        summaryCards={summaryCards}
        visibility={visibility}
        visibleContacts={visibleContacts}
      />

      {/* Add / Edit Dialog */}
      <FormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        form={dialogForm}
        title={editingContact ? t("factory-staff.editContact") : t("factory-staff.addContact")}
        onSubmit={handleSubmit}
        pending={saveMutation.isPending || saving}
        submit={{
          label: editingContact ? t("factory-staff.saveChanges") : t("factory-staff.addContact"),
          pendingLabel: t("factory-staff.saving"),
        }}
        cancel={{ label: t("factory-staff.cancel") }}
        otherErrors="caller"
        contentClassName="max-w-md"
      >
        <FormTextField
          control={dialogForm.control}
          name="name"
          label={t("factory-staff.name2")}
          onValueChange={(name) => setForm((f) => ({ ...f, name }))}
          inputProps={{ placeholder: t("factory-staff.eGAhmedKarimi") }}
        />
        <FormTextField
          control={dialogForm.control}
          name="role"
          label={t("factory-staff.rolePurpose")}
          onValueChange={(role) => setForm((f) => ({ ...f, role }))}
          inputProps={{ placeholder: t("factory-staff.eGElectricianPlumber") }}
        />

        <div className="space-y-2" role="group" aria-label={t("factory-staff.phoneNumbers")}>
          <PhoneNumbersHeader addNumber={addNumber} />
          {form.numbers.map((n, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input
                aria-label={t("factory-staff.phoneLabel", { value: String(i + 1) })}
                placeholder={t("factory-staff.labelEGMobile")}
                value={n.label}
                onChange={(e) => setNumber(i, "label", e.target.value)}
                className="w-28 shrink-0 text-sm"
              />
              <Input
                aria-label={t("factory-staff.phoneNumber", { value: String(i + 1) })}
                placeholder={t("factory-staff.number")}
                value={n.number}
                onChange={(e) => setNumber(i, "number", e.target.value)}
                className="font-mono text-sm"
              />
              {form.numbers.length > 1 && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="shrink-0 h-8 w-8 text-muted-foreground"
                  onClick={() => removeNumber(i)}
                  aria-label={t("factory-staff.removePhone", { value: String(i + 1) })}
                  type="button"
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
          ))}
        </div>

        <FormTextareaField
          control={dialogForm.control}
          name="notes"
          label={t("factory-staff.notes")}
          onValueChange={(notes) => setForm((f) => ({ ...f, notes }))}
          textareaProps={{ placeholder: t("factory-staff.anythingExtraHoursLocation"), rows: 3 }}
        />
        {saveMutation.isError && (
          <ErrorText role="alert" className="text-sm text-destructive">
            {t("factory-staff.contactCouldNotBe")}
          </ErrorText>
        )}
      </FormDialog>

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(isOpen) => {
          if (!isOpen) setDeleteTarget(null);
        }}
        title={t("factory-staff.deleteContact")}
        tone="destructive"
        description={
          <>{tNode("factory-staff.removeFromYourContacts", { name: <strong>{deleteTarget?.name}</strong> })}</>
        }
        confirmText={t("factory-staff.delete")}
        loading={deleteMutation.isPending}
        onConfirm={async () => {
          if (deleteTarget) await deleteMutation.mutateAsync(deleteTarget.id);
        }}
      />
    </div>
  );
}

function renderFactoryContactsDiv() {
  return <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-brand-soft/75  " />;
}

function PhoneNumbersHeader({ addNumber }: { addNumber: () => void }) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="flex items-center justify-between">
      <span className="text-sm font-medium">{t("factory-staff.phoneNumbers")}</span>
      <Button size="sm" variant="ghost" onClick={addNumber} type="button">
        <Plus className="h-3.5 w-3.5 me-1" />
        {t("factory-staff.add")}
      </Button>
    </div>
  );
}
