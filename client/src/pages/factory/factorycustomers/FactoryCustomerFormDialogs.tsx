import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { useId } from "react";
import { Clock, Pencil, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormSubmitButton } from "@/components/FormSubmitButton";
import { MoneyInput } from "@/components/ui/decimal-input";
import type { Customer, CustomerFormData } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

interface FactoryCustomerFormDialogsProps {
  isCreateOpen: boolean;
  editingCustomer: Customer | null;
  formData: CustomerFormData;
  setFormData: (data: CustomerFormData) => void;
  saving: boolean;
  createPending: boolean;
  updatePending: boolean;
  onCloseCreate: () => void;
  onCloseEdit: () => void;
  onCreate: () => void;
  onUpdate: () => void;
}

/** "Add Customer" and "Edit Customer" dialogs of the Factory customers directory (split out of FactoryCustomers.tsx). */
export function FactoryCustomerFormDialogs({
  isCreateOpen,
  editingCustomer,
  formData,
  setFormData,
  saving,
  createPending,
  updatePending,
  onCloseCreate,
  onCloseEdit,
  onCreate,
  onUpdate,
}: FactoryCustomerFormDialogsProps) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const createFormId = useId();
  const editFormId = useId();

  return (
    <>
      <Dialog
        open={isCreateOpen}
        onOpenChange={(open) => {
          if (createPending || saving) return;
          if (!open) {
            onCloseCreate();
          }
        }}
      >
        <DialogContent aria-busy={createPending || saving}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <User className="h-5 w-5" />
              {t("factory-sales.addCustomer")}
            </DialogTitle>
            <DialogDescription>{t("factory-sales.aUniqueCustomerCode")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label htmlFor={`${createFormId}-name`} className="text-sm font-medium mb-1 block">
                {uiLabel("name")}
              </label>
              <Input
                value={formData.legalName}
                onChange={(e) => setFormData({ ...formData, legalName: e.target.value })}
                placeholder={t("factory-sales.customerName")}
                id={`${createFormId}-name`}
                data-testid="input-customer-name"
              />
            </div>
            <div>
              <label htmlFor={`${createFormId}-phone`} className="text-sm font-medium mb-1 block">
                {t("factory-sales.phone")}
              </label>
              <Input
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                placeholder={t("factory-sales.phoneNumber")}
                id={`${createFormId}-phone`}
                data-testid="input-customer-phone"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor={`${createFormId}-balance`} className="text-sm font-medium mb-1 block">
                  {uiLabel("openingBalance")}
                </label>
                <MoneyInput
                  step="0.01"
                  value={formData.openingBalance}
                  onChange={(e) => setFormData({ ...formData, openingBalance: e.target.value })}
                  placeholder="0.00"
                  id={`${createFormId}-balance`}
                  data-testid="input-customer-opening-balance"
                />
              </div>
              <div>
                <label htmlFor={`${createFormId}-side`} className="text-sm font-medium mb-1 block">
                  {uiLabel("side")}
                </label>
                <Select
                  value={formData.openingBalanceSide}
                  onValueChange={(v) => setFormData({ ...formData, openingBalanceSide: v })}
                >
                  <SelectTrigger id={`${createFormId}-side`} data-testid="select-balance-side">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Dr">{uiLabel("debit")}</SelectItem>
                    <SelectItem value="Cr">{uiLabel("credit")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <label
                htmlFor={`${createFormId}-terms`}
                className="text-sm font-medium mb-1 block flex items-center gap-1"
              >
                <Clock className="h-3.5 w-3.5" />
                {t("factory-sales.paymentTerms")}
              </label>
              <Select
                value={formData.paymentTermsDays || "none"}
                onValueChange={(v) =>
                  setFormData({ ...formData, paymentTermsDays: v === "none" ? "" : v === "custom" ? "" : v })
                }
              >
                <SelectTrigger id={`${createFormId}-terms`} data-testid="select-payment-terms">
                  <SelectValue placeholder={t("factory-sales.noPaymentTerms")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("factory-sales.noPaymentTerms")}</SelectItem>
                  <SelectItem value="30">{t("factory-sales.net30Days")}</SelectItem>
                  <SelectItem value="45">{t("factory-sales.net45Days")}</SelectItem>
                  <SelectItem value="60">{t("factory-sales.net60Days")}</SelectItem>
                  <SelectItem value="90">{t("factory-sales.net90Days")}</SelectItem>
                </SelectContent>
              </Select>
              {formData.paymentTermsDays && !["30", "45", "60", "90"].includes(formData.paymentTermsDays) && (
                <NumericInput
                  min={1}
                  value={formData.paymentTermsDays}
                  onChange={(e) => setFormData({ ...formData, paymentTermsDays: e.target.value })}
                  placeholder={t("factory-sales.days")}
                  className="mt-2"
                  aria-label={t("factory-sales.customPaymentTermsIn")}
                  data-testid="input-custom-payment-terms"
                />
              )}
              <p className="text-xs text-muted-foreground mt-1">{t("factory-sales.aWhatsappReminderWill")}</p>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  onCloseCreate();
                }}
                data-testid="button-cancel-create"
              >
                {uiLabel("cancel")}
              </Button>
              <FormSubmitButton
                type="button"
                onClick={onCreate}
                pending={createPending || saving}
                pendingLabel={t("factory-sales.creating2")}
                disabled={!formData.legalName.trim()}
                data-testid="button-submit-customer"
              >
                {t("factory-sales.createCustomer")}
              </FormSubmitButton>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!editingCustomer}
        onOpenChange={(open) => {
          if (updatePending || saving) return;
          if (!open) {
            onCloseEdit();
          }
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto" aria-busy={updatePending || saving}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-5 w-5" />
              {t("factory-sales.editCustomer")}
            </DialogTitle>
            <DialogDescription>
              {editingCustomer ? t("factory-sales.editing2", { legalName: String(editingCustomer.legalName) }) : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label htmlFor={`${editFormId}-name`} className="text-sm font-medium mb-1 block">
                {uiLabel("name")}
              </label>
              <Input
                value={formData.legalName}
                onChange={(e) => setFormData({ ...formData, legalName: e.target.value })}
                placeholder={t("factory-sales.customerName")}
                id={`${editFormId}-name`}
                data-testid="input-edit-customer-name"
              />
            </div>
            <div>
              <label htmlFor={`${editFormId}-phone`} className="text-sm font-medium mb-1 block">
                {t("factory-sales.phone")}
              </label>
              <Input
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                placeholder={t("factory-sales.phoneNumber")}
                id={`${editFormId}-phone`}
                data-testid="input-edit-customer-phone"
              />
            </div>
            <div>
              <label htmlFor={`${editFormId}-terms`} className="text-sm font-medium mb-1 block flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                {t("factory-sales.paymentTerms")}
              </label>
              <Select
                value={
                  formData.paymentTermsDays && ["30", "45", "60", "90"].includes(formData.paymentTermsDays)
                    ? formData.paymentTermsDays
                    : formData.paymentTermsDays
                      ? "custom"
                      : "none"
                }
                onValueChange={(v) => {
                  if (v === "none") setFormData({ ...formData, paymentTermsDays: "" });
                  else if (v === "custom") setFormData({ ...formData, paymentTermsDays: "" });
                  else setFormData({ ...formData, paymentTermsDays: v });
                }}
              >
                <SelectTrigger id={`${editFormId}-terms`} data-testid="select-edit-payment-terms">
                  <SelectValue placeholder={t("factory-sales.noPaymentTerms")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("factory-sales.noPaymentTerms")}</SelectItem>
                  <SelectItem value="30">{t("factory-sales.net30Days")}</SelectItem>
                  <SelectItem value="45">{t("factory-sales.net45Days")}</SelectItem>
                  <SelectItem value="60">{t("factory-sales.net60Days")}</SelectItem>
                  <SelectItem value="90">{t("factory-sales.net90Days")}</SelectItem>
                  <SelectItem value="custom">{t("factory-sales.custom")}</SelectItem>
                </SelectContent>
              </Select>
              {formData.paymentTermsDays && !["30", "45", "60", "90"].includes(formData.paymentTermsDays) && (
                <NumericInput
                  min={1}
                  value={formData.paymentTermsDays}
                  onChange={(e) => setFormData({ ...formData, paymentTermsDays: e.target.value })}
                  placeholder={t("factory-sales.numberOfDays")}
                  className="mt-2"
                  aria-label={t("factory-sales.customPaymentTermsIn")}
                  data-testid="input-edit-custom-payment-terms"
                />
              )}
              <p className="text-xs text-muted-foreground mt-1">{t("factory-sales.aWhatsappReminderIs")}</p>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => {
                  onCloseEdit();
                }}
                data-testid="button-cancel-edit"
              >
                {uiLabel("cancel")}
              </Button>
              <FormSubmitButton
                type="button"
                onClick={onUpdate}
                pending={updatePending || saving}
                pendingLabel={t("factory-sales.saving")}
                disabled={!formData.legalName.trim()}
                data-testid="button-submit-edit-customer"
              >
                {uiLabel("save")}
              </FormSubmitButton>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
