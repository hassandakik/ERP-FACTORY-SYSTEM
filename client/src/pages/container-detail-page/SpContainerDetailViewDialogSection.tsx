// Extracted from ./ContainerDetailPage.tsx to keep that module under the source-size cap.
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useSpContainerDetailViewState } from "./useSpContainerDetailViewState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containerDetailPageCatalog } from "@/i18n/catalog/container-detail-page";
import { FormDialog } from "@/components/form-dialog/FormDialog";

const EDIT_CONTAINER_DESCRIPTION =
  "Update the container details. The accounting voucher (Dr Goods OTW / Cr OTW Clearing) will be regenerated automatically.";

export function SpContainerDetailViewDialogSection({
  editForm,
  editMutation,
  setShowEditDialog,
  showEditDialog,
  suppliers,
}: Pick<
  ReturnType<typeof useSpContainerDetailViewState>,
  "editForm" | "editMutation" | "setShowEditDialog" | "showEditDialog" | "suppliers"
>) {
  const { t } = useModuleTranslation(containerDetailPageCatalog);
  return (
    <FormDialog
      open={showEditDialog}
      onOpenChange={setShowEditDialog}
      contentClassName="max-w-lg max-h-[90vh] overflow-y-auto"
      form={editForm}
      title={t("container-detail-page.editContainer")}
      description={EDIT_CONTAINER_DESCRIPTION}
      resetValues={() => editForm.getValues()}
      submit={{
        whenInvalid: true,
        label: t("container-detail-page.saveChanges"),
        pendingLabel: t("container-detail-page.saving"),
        testId: "button-edit-submit",
      }}
      onSubmit={(values) => editMutation.mutateAsync(values)}
      cancel={{ label: t("container-detail-page.cancel"), testId: "button-edit-cancel" }}
      pending={editMutation.isPending}
      otherErrors="caller"
    >
      <FormField
        control={editForm.control}
        name="supplierId"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("container-detail-page.supplier")}</FormLabel>
            <Select
              value={field.value ? String(field.value) : ""}
              onValueChange={(val) => {
                const numId = parseInt(val);
                field.onChange(numId);
                const found = suppliers.find((s) => s.id === numId);
                if (found) editForm.setValue("supplierName", found.legalName);
              }}
            >
              <FormControl>
                <SelectTrigger data-testid="select-edit-supplier">
                  <SelectValue placeholder={t("container-detail-page.selectSupplier")} />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                {suppliers.map((s) => (
                  <SelectItem key={s.id} value={String(s.id)}>
                    {s.legalName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />

      <FormField
        control={editForm.control}
        name="supplierName"
        render={({ field }) => (
          <FormItem>
            <SupplierNameSection />
            <FormControl>
              <Input {...field} data-testid="input-edit-supplier-name" />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />

      <div className="grid grid-cols-2 gap-3">
        <FormField
          control={editForm.control}
          name="invoiceNumber"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("container-detail-page.invoiceNumber")}</FormLabel>
              <FormControl>
                <Input {...field} data-testid="input-edit-invoice-number" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={editForm.control}
          name="containerNumber"
          render={({ field }) => (
            <FormItem>
              <ContainerNoSection />
              <FormControl>
                <Input
                  {...field}
                  placeholder={t("container-detail-page.abcd1234567")}
                  data-testid="input-edit-container-number"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={editForm.control}
          name="invoiceDate"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("container-detail-page.invoiceDate")}</FormLabel>
              <FormControl>
                <Input type="date" {...field} data-testid="input-edit-invoice-date" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={editForm.control}
          name="invoiceTotalUsd"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("container-detail-page.invoiceTotalUsd")}</FormLabel>
              <FormControl>
                <NumericInput step="0.01" {...field} data-testid="input-edit-invoice-total" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={editForm.control}
          name="discountPct"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("container-detail-page.discountLabel")}</FormLabel>
              <FormControl>
                <NumericInput step="0.01" {...field} data-testid="input-edit-discount-pct" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={editForm.control}
          name="freightEstimateUsd"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("container-detail-page.freightEstimateUsd")}</FormLabel>
              <FormControl>
                <NumericInput step="0.01" {...field} data-testid="input-edit-freight-estimate" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>

      <FormField
        control={editForm.control}
        name="notes"
        render={({ field }) => (
          <FormItem>
            <FormLabel>
              {t("container-detail-page.notes")}{" "}
              <span className="text-muted-foreground text-xs font-normal">{t("container-detail-page.opt")}</span>
            </FormLabel>
            <FormControl>
              <Input {...field} data-testid="input-edit-notes" />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </FormDialog>
  );
}

function SupplierNameSection() {
  const { t } = useModuleTranslation(containerDetailPageCatalog);
  return (
    <FormLabel>
      {t("container-detail-page.supplierName")}{" "}
      <span className="text-muted-foreground text-xs font-normal">{t("container-detail-page.override")}</span>
    </FormLabel>
  );
}

function ContainerNoSection() {
  const { t } = useModuleTranslation(containerDetailPageCatalog);
  return (
    <FormLabel>
      {t("container-detail-page.containerNo")}{" "}
      <span className="text-muted-foreground text-xs font-normal">{t("container-detail-page.opt")}</span>
    </FormLabel>
  );
}
