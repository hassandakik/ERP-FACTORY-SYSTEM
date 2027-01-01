// Extracted from ./IntercompanyLinks.tsx to keep that module under the source-size cap.
import { useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowRight } from "lucide-react";
import { useIntercompanyLinksState } from "./useIntercompanyLinksState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { intercompanyCatalog } from "@/i18n/catalog/intercompany";
import { FormDialog } from "@/components/form-dialog/FormDialog";

export function IntercompanyLinksDialogSection({
  allUsers,
  canSave,
  closeDialog,
  companies,
  createDialogMemberIds,
  dialogOpen,
  dstAccounts,
  editingLink,
  form,
  linkForm,
  handleSave,
  isSaving,
  setForm,
  srcAccounts,
}: Pick<
  ReturnType<typeof useIntercompanyLinksState>,
  | "allUsers"
  | "canSave"
  | "closeDialog"
  | "companies"
  | "createDialogMemberIds"
  | "dialogOpen"
  | "dstAccounts"
  | "editingLink"
  | "form"
  | "linkForm"
  | "handleSave"
  | "isSaving"
  | "setForm"
  | "srcAccounts"
>) {
  const { t } = useModuleTranslation(intercompanyCatalog);
  const [recipientUserIds, setRecipientUserIds] = useFormDialogValue(linkForm, "recipientUserIds");
  return (
    <FormDialog
      open={dialogOpen}
      onOpenChange={(open) => {
        if (!open) closeDialog();
      }}
      title={editingLink ? t("intercompany.editLink") : t("intercompany.newIntercompanyLink")}
      contentClassName="sm:max-w-lg"
      form={linkForm}
      resetValues={() => linkForm.getValues()}
      onSubmit={handleSave}
      submit={{
        label: editingLink ? t("intercompany.saveChanges") : t("intercompany.createLink"),
        pendingLabel: t("intercompany.saving"),
        disabled: !canSave,
        testId: "button-save-link",
      }}
      cancel={{ label: t("intercompany.cancel") }}
      pending={isSaving}
      otherErrors="caller"
    >
      <div className="space-y-1.5">
        <Label>{t("intercompany.labelOptional")}</Label>
        <Input
          value={form.label}
          onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))}
          placeholder={t("intercompany.eGLubumbashiFactory")}
          data-testid="input-link-label"
        />
      </div>

      <LinkSourceFields companies={companies} form={form} setForm={setForm} srcAccounts={srcAccounts} />

      <div className="flex items-center justify-center">
        <div className="flex items-center gap-2 text-muted-foreground text-xs">
          <div className="h-px w-8 bg-border" />
          <ArrowRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
          <span>{t("intercompany.notifies")}</span>
          <ArrowRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
          <div className="h-px w-8 bg-border" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>{t("intercompany.destinationCompany")}</Label>
          <Select
            value={form.destCompanyId}
            onValueChange={(v) => setForm((f) => ({ ...f, destCompanyId: v, destLedgerAccountId: "" }))}
          >
            <SelectTrigger data-testid="select-dest-company">
              <SelectValue placeholder={t("intercompany.select")} />
            </SelectTrigger>
            <SelectContent>
              {companies.map((c) => (
                <SelectItem key={c.id} value={String(c.id)}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>{t("intercompany.icAccountCreditSide")}</Label>
          <Select
            value={form.destLedgerAccountId}
            onValueChange={(v) => setForm((f) => ({ ...f, destLedgerAccountId: v }))}
            disabled={!form.destCompanyId}
          >
            <SelectTrigger data-testid="select-dest-account">
              <SelectValue placeholder={t("intercompany.select")} />
            </SelectTrigger>
            <SelectContent>
              {dstAccounts.map((a) => (
                <SelectItem key={a.id} value={String(a.id)}>
                  {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {!editingLink && (
        <div className="space-y-1.5">
          <Label>{t("intercompany.recipientsWhoGetsNotified")}</Label>
          {!form.destCompanyId && (
            <p className="text-xs text-muted-foreground">{t("intercompany.selectADestinationCompany")}</p>
          )}
          <div className="flex flex-wrap gap-1.5">
            {allUsers
              .filter((u) => !form.destCompanyId || createDialogMemberIds.includes(u.id))
              .map((u) => {
                const selected = recipientUserIds.includes(u.id);
                return (
                  <Badge
                    key={u.id}
                    variant={selected ? "default" : "outline"}
                    className="cursor-pointer select-none"
                    onClick={() =>
                      setRecipientUserIds((ids) => (selected ? ids.filter((id) => id !== u.id) : [...ids, u.id]))
                    }
                    data-testid={`badge-user-${u.id}`}
                  >
                    {u.username}
                  </Badge>
                );
              })}
          </div>
        </div>
      )}
    </FormDialog>
  );
}

function LinkSourceFields({
  companies,
  form,
  setForm,
  srcAccounts,
}: {
  companies: ReturnType<typeof useIntercompanyLinksState>["companies"];
  form: ReturnType<typeof useIntercompanyLinksState>["form"];
  setForm: ReturnType<typeof useIntercompanyLinksState>["setForm"];
  srcAccounts: ReturnType<typeof useIntercompanyLinksState>["srcAccounts"];
}) {
  const { t } = useModuleTranslation(intercompanyCatalog);
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label>{t("intercompany.sourceCompany")}</Label>
        <Select
          value={form.sourceCompanyId}
          onValueChange={(v) => setForm((f) => ({ ...f, sourceCompanyId: v, sourceLedgerAccountId: "" }))}
        >
          <SelectTrigger data-testid="select-source-company">
            <SelectValue placeholder={t("intercompany.select")} />
          </SelectTrigger>
          <SelectContent>
            {companies.map((c) => (
              <SelectItem key={c.id} value={String(c.id)}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label>{t("intercompany.sourceLedgerAccount")}</Label>
        <Select
          value={form.sourceLedgerAccountId}
          onValueChange={(v) => setForm((f) => ({ ...f, sourceLedgerAccountId: v }))}
          disabled={!form.sourceCompanyId}
        >
          <SelectTrigger data-testid="select-source-account">
            <SelectValue placeholder={t("intercompany.select")} />
          </SelectTrigger>
          <SelectContent>
            {srcAccounts.map((a) => (
              <SelectItem key={a.id} value={String(a.id)}>
                {a.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
