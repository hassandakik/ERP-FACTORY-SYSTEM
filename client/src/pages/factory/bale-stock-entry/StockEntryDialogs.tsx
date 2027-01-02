import type { DataTableColumn } from "@/components/ui/data-table";
import { BaleGradeOptions } from "@/components/BaleGradeOptions";
import { Printer, CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { DataTable } from "@/components/ui/data-table";

import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatNumber } from "@/lib/format";
import { getPaperFormat } from "@/components/LabelPrintSettings";
import { AdminAuthDialog } from "@/components/AdminAuthDialog";
import { QUICK_CREATE_GRADE_TRIGGER } from "./stockEntryA11y";
import type { FactoryBaleProduct, FactoryCategory } from "@shared/schema";

import { toIsoLocalDate } from "@/lib/format/dates";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, FactoryProductionMessage } from "@/i18n/catalog/factory-production";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField, FormSelectField, FormNumberField } from "@/components/form-dialog/FormDialogFields";
import { useLinkedDialogForm } from "@/components/form-dialog/useFormDialogForm";
interface CartItem {
  productId: number;
  product: FactoryBaleProduct;
  qty: number;
  weightPerBaleKg: number;
  finalizedBy: number | null;
  overrideLogoId: number | null;
  pending?: boolean;
}

const CONFIRM_STOCK_ENTRY_DIALOG_COLUMNS: DataTableColumn<CartItem>[] = [
  {
    id: "product",
    header: <FactoryProductionMessage k="factory-production.product" />,
    cell: (item) => (
      <>
        <div className="font-medium">
          {item.product?.name}{" "}
          {item.pending && (
            <span className="text-xs text-warning-soft-foreground">
              (<FactoryProductionMessage k="factory-production.pending" />)
            </span>
          )}
        </div>
        <div className="text-xs text-muted-foreground font-mono">{item.product?.articleCode || item.product?.code}</div>
      </>
    ),
  },
  {
    id: "qty",
    header: <FactoryProductionMessage k="factory-production.qty" />,
    align: "center",
    className: "font-medium",
    cell: (item) => item.qty,
  },
  {
    id: "wtBale",
    header: <FactoryProductionMessage k="factory-production.wtBale" />,
    align: "end",
    cell: (item) => (
      <>
        <FactoryProductionMessage
          k="factory-production.kg6"
          params={{ weightPerBaleKg: formatNumber(item.weightPerBaleKg) }}
        />
      </>
    ),
  },
  {
    id: "totalKg",
    header: <FactoryProductionMessage k="factory-production.totalKg" />,
    align: "end",
    className: "font-medium",
    cell: (item) => (
      <>
        <FactoryProductionMessage
          k="factory-production.kg7"
          params={{ value: formatNumber(item.qty * item.weightPerBaleKg) }}
        />
      </>
    ),
  },
];

export function ConfirmStockEntryDialog({
  open,
  onOpenChange,
  cart,
  entryDate,
  totalQty,
  totalKg,
  selectedLogoId,
  isPending,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cart: CartItem[];
  entryDate: string;
  totalQty: number;
  totalKg: number;
  selectedLogoId: number | null;
  isPending: boolean;
  onConfirm: () => void;
}) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const pendingQty = cart.filter((item) => item.pending).reduce((total, item) => total + item.qty, 0);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{t("factory-production.confirmStockEntry")}</DialogTitle>
          <DialogDescription>
            {pendingQty
              ? tNode("factory-production.mixedEntrySummary", { pendingQty, readyQty: totalQty - pendingQty })
              : tNode("factory-production.baleSWillBe", { totalQty, getPaperFormat: getPaperFormat() })}
          </DialogDescription>
        </DialogHeader>
        <div className="text-sm space-y-3 overflow-y-auto flex-1 pe-1">
          {entryDate !== toIsoLocalDate(new Date()) && (
            <div className="flex items-center gap-2 rounded-md bg-warning-soft border border-warning-soft-border px-3 py-2 text-warning-soft-foreground text-xs">
              <CalendarDays className="h-3.5 w-3.5 shrink-0" />
              <span>
                {tNode("factory-production.backdatedEntryWillBe", { entryDate: <strong>{entryDate}</strong> })}
              </span>
            </div>
          )}
          <DataTable columns={CONFIRM_STOCK_ENTRY_DIALOG_COLUMNS} rows={cart} rowKey={(item) => item.productId} />
          <div className="border-t pt-2 flex justify-between items-center font-semibold">
            <span>{tNode("factory-production.totalBales", { totalQty })}</span>
            <span>{tNode("factory-production.kg8", { totalKg: formatNumber(totalKg) })}</span>
          </div>
          {selectedLogoId && (
            <div className="border-t pt-2 flex items-center gap-2 text-xs text-muted-foreground">
              <img
                src={`/api/factory/customer-logos/${selectedLogoId}/image`}
                alt={t("factory-production.selectedLogo")}
                className="h-6 w-10 object-contain rounded-sm"
              />
              <span>{t("factory-production.customLogoWillBe")}</span>
            </div>
          )}
        </div>
        <ConfirmStockEntryActions {...{ onOpenChange, onConfirm, isPending, pendingQty }} />
      </DialogContent>
    </Dialog>
  );
}

function ConfirmStockEntryActions({
  onOpenChange,
  onConfirm,
  isPending,
  pendingQty,
}: Pick<React.ComponentProps<typeof ConfirmStockEntryDialog>, "onOpenChange" | "onConfirm" | "isPending"> & {
  pendingQty: number;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <DialogFooter className="gap-2">
      <Button variant="outline" onClick={() => onOpenChange(false)}>
        {t("factory-production.cancel")}
      </Button>
      <Button onClick={onConfirm} disabled={isPending} data-testid="button-dialog-confirm-entry">
        <Printer className="h-4 w-4 me-2" />
        {isPending
          ? t("factory-production.processing")
          : pendingQty
            ? t("factory-production.confirmPrintLabels", { value: "" })
            : t("factory-production.enterStockPrint")}
      </Button>
    </DialogFooter>
  );
}

export function QuickCreateProductDialog({
  open,
  onOpenChange,
  grade,
  onGradeChange,
  name,
  onNameChange,
  categoryId,
  onCategoryChange,
  weight,
  onWeightChange,
  activeCategories,
  isPending,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  grade: string;
  onGradeChange: (val: string) => void;
  name: string;
  onNameChange: (val: string) => void;
  categoryId: string;
  onCategoryChange: (val: string) => void;
  weight: string;
  onWeightChange: (val: string) => void;
  activeCategories: FactoryCategory[];
  isPending: boolean;
  onSubmit: () => void;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const form = useLinkedDialogForm({ name, categoryId, weight });
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      title={t("factory-production.quickCreateProduct")}
      description={t("factory-production.selectTheGradeTo")}
      onSubmit={onSubmit}
      submit={{
        disabled: !name.trim() || !grade,
        label: t("factory-production.createAddToCart"),
        pendingLabel: t("factory-production.creating"),
        testId: "button-quick-create-submit",
      }}
      pending={isPending}
      cancel={{ label: t("factory-production.cancel") }}
      otherErrors="caller"
    >
      <div className="space-y-2">
        <Label htmlFor="quick-create-grade">{t("factory-production.grade")}</Label>
        <Select value={grade} onValueChange={onGradeChange}>
          <SelectTrigger {...QUICK_CREATE_GRADE_TRIGGER}>
            <SelectValue placeholder={t("factory-production.selectGrade")} />
          </SelectTrigger>
          <SelectContent>
            <BaleGradeOptions />
          </SelectContent>
        </Select>
      </div>
      <FormTextField
        control={form.control}
        name="name"
        label={t("factory-production.name")}
        onValueChange={onNameChange}
        inputProps={{ placeholder: t("factory-production.productName3") }}
        testId="input-quick-create-name"
      />
      <FormSelectField
        control={form.control}
        name="categoryId"
        label={t("factory-production.category")}
        onValueChange={onCategoryChange}
        placeholder={t("factory-production.selectCategory")}
        options={(activeCategories ?? []).map((cat) => ({ value: cat.id.toString(), label: cat.name }))}
        testId="select-quick-create-category"
      />
      <FormNumberField
        control={form.control}
        name="weight"
        label={t("factory-production.weightPerBaleKg")}
        onValueChange={onWeightChange}
        inputProps={{ placeholder: t("factory-production.optionalLeaveEmptyFor"), step: "0.1", min: 0 }}
        testId="input-quick-create-weight"
      />
    </FormDialog>
  );
}

export { AdminAuthDialog };
