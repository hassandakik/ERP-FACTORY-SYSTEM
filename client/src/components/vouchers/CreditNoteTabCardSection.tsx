// Extracted from ./CreditNoteTab.tsx to keep that module under the source-size cap.
import { formatNumber } from "@/lib/formatNumber";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Form, FormControl, FormField, FormItem, FormLabel } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Package, Pencil } from "lucide-react";
import { AccountAutocomplete } from "@/components/AccountAutocomplete";
import { VoucherActionBar } from "@/pages/vouchers/VoucherActionBar";
import { useCreditNoteTabState } from "./useCreditNoteTabState";
import { CreditNoteItemRow } from "./CreditNoteItemRow";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

export function CreditNoteTabCardSection({
  allAccounts,
  cashAccountId,
  cashAccountName,
  cashAccountType,
  form,
  isEditMode,
  isPending,
  items,
  noteCurrency,
  noteType,
  onSubmit,
  removeItem,
  totalInventoryValue,
  totalRefund,
  totalRefundUsd,
  updateItemInventoryCost,
}: Pick<
  ReturnType<typeof useCreditNoteTabState>,
  | "allAccounts"
  | "cashAccountId"
  | "cashAccountName"
  | "cashAccountType"
  | "form"
  | "isEditMode"
  | "isPending"
  | "items"
  | "noteCurrency"
  | "noteType"
  | "onSubmit"
  | "removeItem"
  | "totalInventoryValue"
  | "totalRefund"
  | "totalRefundUsd"
  | "updateItemInventoryCost"
>) {
  const { t, tNode } = useModuleTranslation(vouchersCatalog);
  const creditNoteSummary = t("vouchers.itemsRefund", {
    count: String(items.length),
    totalRefund: formatNumber(totalRefund),
  });
  return (
    <Card className="flex-1 flex flex-col">
      <CardHeader className="pb-3 shrink-0">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex items-center gap-2">
            {isEditMode ? (
              <>
                <Pencil className="h-5 w-5" />
                {tNode("vouchers.edit", { noteType })}
              </>
            ) : (
              <>
                <Package className="h-5 w-5" />
                {noteType === "Credit Note" ? t("vouchers.creditNoteCustomerReturn") : t("vouchers.debitNote")}
              </>
            )}
          </CardTitle>
        </div>
      </CardHeader>
      <CardContent className="flex-1 overflow-auto">
        <Form {...form}>
          <form className="space-y-4" noValidate>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <FormField
                control={form.control}
                name="noteType"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("vouchers.type")}</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value} disabled={isEditMode}>
                      <FormControl>
                        <SelectTrigger data-testid="select-note-type">
                          <SelectValue placeholder={t("vouchers.selectType2")} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="Credit Note">{t("vouchers.creditNote")}</SelectItem>
                        <SelectItem value="Debit Note">{t("vouchers.debitNote")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="voucherDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("vouchers.date")}</FormLabel>
                    <FormControl>
                      <Input
                        type="date"
                        value={field.value || ""}
                        onChange={(event) => field.onChange(event.target.value)}
                        data-testid="input-credit-note-date"
                      />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="cashAccountId"
                render={() => (
                  <FormItem className="sm:col-span-2">
                    <FormLabel>
                      {noteType === "Credit Note" ? t("vouchers.refundFromCashBank") : t("vouchers.receiveInto")}
                    </FormLabel>
                    <FormControl>
                      <AccountAutocomplete
                        value={
                          cashAccountId > 0
                            ? { type: cashAccountType, id: cashAccountId, name: cashAccountName || "" }
                            : null
                        }
                        onChange={(type, id, name) => {
                          form.setValue("cashAccountType", type);
                          form.setValue("cashAccountId", id);
                          form.setValue("cashAccountName", name);
                        }}
                        allAccounts={allAccounts}
                        rowIndex={-1}
                        placeholder={t("vouchers.selectCashBankAccount")}
                        testId="input-credit-note-account"
                      />
                    </FormControl>
                  </FormItem>
                )}
              />
            </div>

            {items.length > 0 && (
              <Card>
                <CardContent className="p-0">
                  <Table mobileLayout="cards">
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("vouchers.item")}</TableHead>
                        <TableHead>{t("vouchers.location")}</TableHead>
                        <TableHead className="text-end">{t("vouchers.qty")}</TableHead>
                        <TableHead className="text-end">{tNode("vouchers.refundRate2", { noteCurrency })}</TableHead>
                        <TableHead className="text-end">{t("vouchers.refundAmt")}</TableHead>
                        <TableHead className="text-end">{t("vouchers.invCostUsd")}</TableHead>
                        <TableHead className="text-end">{t("vouchers.invValueUsd")}</TableHead>
                        <TableHead>
                          <span className="sr-only">{t("vouchers.remove2")}</span>
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {items.map((item, index) => (
                        <CreditNoteItemRow
                          key={item.rowKey}
                          item={item}
                          index={index}
                          onInventoryCostChange={updateItemInventoryCost}
                          onRemove={removeItem}
                        />
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            )}

            <NoteDescriptionField form={form} />
            <div className="flex flex-wrap justify-between items-center pt-4 border-t gap-2">
              <div className="space-y-1">
                <div className="text-lg font-semibold">
                  {tNode("vouchers.refundTotal", {
                    value: (
                      <span className="font-mono text-primary">
                        {noteCurrency === "ZMW" ? "K" : "$"} {formatNumber(totalRefund, 2)}
                      </span>
                    ),
                  })}
                </div>
                <div className="text-sm text-muted-foreground">
                  {tNode("vouchers.inventoryValue", {
                    totalInventoryValue: <span className="font-mono">{formatNumber(totalInventoryValue)}</span>,
                  })}
                  {Math.abs(totalRefundUsd - totalInventoryValue) > 0.01 && (
                    <span className="ms-2">
                      {tNode("vouchers.variance", { value: formatNumber(totalRefundUsd - totalInventoryValue) })}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </form>
        </Form>
      </CardContent>
      <VoucherActionBar
        isEditing={isEditMode}
        saving={isPending}
        disabled={items.length === 0}
        onSave={voidAsync(form.handleSubmit(onSubmit))}
        saveTestId="button-create-credit-note"
        data-testid="credit-note-actions"
        className="mt-0 shrink-0"
        summary={
          <span className="font-mono text-sm tabular-nums text-muted-foreground" dir="ltr">
            {creditNoteSummary}
          </span>
        }
        phoneSummary={creditNoteSummary}
      />
    </Card>
  );
}

function NoteDescriptionField({ form }: { form: ReturnType<typeof useCreditNoteTabState>["form"] }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <FormField
      control={form.control}
      name="description"
      render={({ field }) => (
        <FormItem>
          <FormLabel>{t("vouchers.notes")}</FormLabel>
          <FormControl>
            <Textarea
              {...field}
              placeholder={t("vouchers.enterNotes")}
              className="resize-none"
              rows={2}
              data-testid="input-credit-note-description"
            />
          </FormControl>
        </FormItem>
      )}
    />
  );
}
