import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
// Extracted from ./ContainerDetailErpView.tsx
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ContainerDetailErpViewModel, ContainerErpView } from "./ContainerDetailErpViewModel";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { containersCatalog } from "@/i18n/catalog/containers";

export function ContainerErpSellDialog({ m, v }: { m: ContainerDetailErpViewModel; v: ContainerErpView }) {
  const { t } = useModuleTranslation(containersCatalog);
  return (
    <Dialog open={m.showSellDialog} onOpenChange={m.setShowSellDialog}>
      <DialogContent data-testid="dialog-sell-container">
        <SellContainerDialogHeader v={v} />
        <Form {...m.form}>
          <form noValidate onSubmit={voidAsync(m.form.handleSubmit(m.handleSellSubmit))} className="space-y-4">
            <FormField
              control={m.form.control}
              name="customerId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("containers.customer")}</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger data-testid="select-customer">
                        <SelectValue placeholder={t("containers.selectCustomer")} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {m.customers.map((customer) => (
                        <SelectItem key={customer.id} value={customer.id.toString()}>
                          {customer.legalName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={m.form.control}
              name="saleDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("containers.saleDate")}</FormLabel>
                  <FormControl>
                    <Input type="date" {...field} data-testid="input-sale-date" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <ContainerSaleCostSummary m={m} v={v} />

            <FormField
              control={m.form.control}
              name="commission"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("containers.commission")}</FormLabel>
                  <FormControl>
                    <NumericInput step="0.01" placeholder="0.00" {...field} data-testid="input-commission" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <CommissionAccountField m={m} />

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => m.setShowSellDialog(false)}
                data-testid="button-cancel-sale"
              >
                {t("containers.cancel")}
              </Button>
              <Button type="submit" disabled={m.sellContainerMutation.isPending} data-testid="button-submit-sale">
                {m.sellContainerMutation.isPending ? t("containers.processing") : t("containers.recordSale")}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

function SellContainerDialogHeader({ v }: { v: ContainerErpView }) {
  const { t, tNode } = useModuleTranslation(containersCatalog);
  return (
    <DialogHeader>
      <DialogTitle>{t("containers.sellContainer")}</DialogTitle>
      <DialogDescription>
        {tNode("containers.recordSaleContainer", { containerNumber: v.container.containerNumber })}
      </DialogDescription>
    </DialogHeader>
  );
}

function ContainerSaleCostSummary({ m, v }: { m: ContainerDetailErpViewModel; v: ContainerErpView }) {
  const { t } = useModuleTranslation(containersCatalog);
  return (
    <div className="rounded-md border p-4 bg-muted/50">
      <div className="flex justify-between items-center mb-2">
        <span className="text-sm font-medium">{t("containers.containerCost")}</span>
        <span className="text-lg font-bold">
          {m.formatAmount(
            m.linkedTrade?.received
              ? Number(m.linkedTrade.received.landedCost ?? v.grandTotal) +
                  Number(m.linkedTrade.received.localChargeTotal ?? 0)
              : v.grandTotal
          )}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">{t("containers.fullBalanceCharged")}</p>
    </div>
  );
}

function CommissionAccountField({ m }: { m: ContainerDetailErpViewModel }) {
  const { t } = useModuleTranslation(containersCatalog);
  return (
    <FormField
      control={m.form.control}
      name="commissionAccountId"
      render={({ field }) => (
        <FormItem>
          <FormLabel>{t("containers.commissionAccount")}</FormLabel>
          <UnifiedAccountPicker
            value={field.value ?? ""}
            onChange={field.onChange}
            options={m.incomeAccounts.map((account) => ({
              value: String(account.id),
              name: account.name,
            }))}
            placeholder={t("containers.defaultCommission")}
            testId="select-commission-account"
            allowClear
          />
          <p className="text-xs text-muted-foreground">{t("containers.leaveEmptyUse")}</p>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
