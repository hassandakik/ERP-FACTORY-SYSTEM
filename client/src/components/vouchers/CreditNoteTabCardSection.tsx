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
  const creditNoteSummary = `${items.length} items · Refund ${formatNumber(totalRefund)}`;
  return (
    <Card className="flex-1 flex flex-col">
      <CardHeader className="pb-3 shrink-0">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex items-center gap-2">
            {isEditMode ? (
              <>
                <Pencil className="h-5 w-5" />
                Edit {noteType}
              </>
            ) : (
              <>
                <Package className="h-5 w-5" />
                {noteType === "Credit Note" ? "Credit Note (Customer Return)" : "Debit Note"}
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
                    <FormLabel>Type</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value} disabled={isEditMode}>
                      <FormControl>
                        <SelectTrigger data-testid="select-note-type">
                          <SelectValue placeholder="Select type" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="Credit Note">Credit Note</SelectItem>
                        <SelectItem value="Debit Note">Debit Note</SelectItem>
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
                    <FormLabel>Date</FormLabel>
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
                    <FormLabel>{noteType === "Credit Note" ? "Refund From (Cash/Bank)" : "Receive Into"}</FormLabel>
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
                        placeholder="Select cash/bank account..."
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
                        <TableHead>Item</TableHead>
                        <TableHead>Location</TableHead>
                        <TableHead className="text-end">Qty</TableHead>
                        <TableHead className="text-end">Refund Rate ({noteCurrency})</TableHead>
                        <TableHead className="text-end">Refund Amt</TableHead>
                        <TableHead className="text-end">Inv. Cost (USD)</TableHead>
                        <TableHead className="text-end">Inv. Value (USD)</TableHead>
                        <TableHead>
                          <span className="sr-only">Remove</span>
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

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Notes</FormLabel>
                  <FormControl>
                    <Textarea
                      {...field}
                      placeholder="Enter notes..."
                      className="resize-none"
                      rows={2}
                      data-testid="input-credit-note-description"
                    />
                  </FormControl>
                </FormItem>
              )}
            />
            <div className="flex flex-wrap justify-between items-center pt-4 border-t gap-2">
              <div className="space-y-1">
                <div className="text-lg font-semibold">
                  Refund Total:{" "}
                  <span className="font-mono text-primary">
                    {noteCurrency === "ZMW" ? "K" : "$"} {formatNumber(totalRefund, 2)}
                  </span>
                </div>
                <div className="text-sm text-muted-foreground">
                  Inventory Value: <span className="font-mono">{formatNumber(totalInventoryValue)}</span>
                  {Math.abs(totalRefundUsd - totalInventoryValue) > 0.01 && (
                    <span className="ms-2">(Variance: {formatNumber(totalRefundUsd - totalInventoryValue)})</span>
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
