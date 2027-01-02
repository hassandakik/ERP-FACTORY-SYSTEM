import { Card } from "@/components/ui/card";
import { Form } from "@/components/ui/form";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import AccountSidebar from "@/components/AccountSidebar";
import { PayFromAccountSheet } from "@/components/vouchers/PayFromAccountSheet";
import { usePaymentReceiptTabModel, type PaymentReceiptTabModel } from "./PaymentReceiptTabModel";
import { PaymentReceiptTabFields } from "./PaymentReceiptTabFields";
import { PaymentReceiptFigures } from "./PaymentReceiptFigures";
import { PaymentReceiptHero } from "./PaymentReceiptHero";
import { type PaymentReceiptTabProps, paymentReceiptTabValues } from "./paymentReceiptTabValues";
export type { PaymentReceiptTabProps } from "./paymentReceiptTabValues";
import { PaymentReceiptActionBar } from "./PaymentReceiptActionBar";
import { submitWithoutBlankEntries } from "./submitWithoutBlankEntries";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { vouchersCatalog } from "@/i18n/catalog/vouchers";

/** The account list as a drawer on phones, for the entry rows. */
function AccountsDrawer({ m }: { m: PaymentReceiptTabModel }) {
  const { t } = useModuleTranslation(vouchersCatalog);
  return (
    <Sheet open={m.sheetOpen} onOpenChange={m.setSheetOpen}>
      <SheetContent side="right" className="w-full sm:max-w-sm p-0 flex flex-col" data-testid="sheet-accounts-drawer">
        <SheetHeader className="p-4 border-b shrink-0">
          <SheetTitle className="text-base">
            {m.activeTargetLabel
              ? t("vouchers.accounts2", { activeTargetLabel: m.activeTargetLabel })
              : t("vouchers.selectAccount")}
          </SheetTitle>
        </SheetHeader>
        <div className="flex-1 overflow-hidden">
          <AccountSidebar {...m.sidebarProps} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function PaymentReceiptTab(props: PaymentReceiptTabProps) {
  const tab = paymentReceiptTabValues(props);
  const m = usePaymentReceiptTabModel(tab);
  const { form, sidebarAccounts, paymentAccountId, paymentAccountType } = tab;

  return (
    // Form and account picker side by side only from xl: at lg with the sidebar pinned the
    // form had ~450px and its labels wrapped letter by letter.
    <div className="flex flex-col xl:flex-row gap-4">
      {/* ── Left column: form ── */}
      <div className="flex-1 min-w-0">
        <PaymentReceiptFigures m={m} tab={tab} />
        <Card className="rounded-2xl">
          <Form {...form}>
            <form
              onSubmit={voidAsync(submitWithoutBlankEntries(form, tab.onSubmit))}
              className="flex flex-col"
              noValidate
            >
              {/* ── Compact header strip ── */}
              <PaymentReceiptHero m={m} tab={tab} />
              {/* ── Form fields ── */}
              <PaymentReceiptTabFields m={m} tab={tab} />
              {tab.splitSection}
              {/* ── Action bar — the total stays with Save, pinned to the bottom of the card ── */}
              <PaymentReceiptActionBar m={m} tab={tab} />
            </form>
          </Form>
        </Card>
      </div>
      {/* ── Right column: Account Sidebar — hidden on mobile, visible on sm+ ── */}
      <div
        className="hidden sm:block w-full xl:w-[40%] xl:sticky xl:top-4 h-fit"
        style={{ maxHeight: "calc(100dvh - 2rem)" }}
      >
        <AccountSidebar {...m.sidebarProps} />
      </div>
      <AccountsDrawer m={m} />
      {/* ── Mobile Pay From / Receive Into Sheet ── */}
      <PayFromAccountSheet
        open={m.payFromSheetOpen}
        onOpenChange={m.setPayFromSheetOpen}
        accountLabel={m.accountLabel}
        sidebarAccounts={sidebarAccounts}
        payFromKeys={m.payFromKeys}
        paymentAccountId={paymentAccountId}
        paymentAccountType={paymentAccountType}
        formatAmount={m.formatAmount}
        onSelect={(account) => {
          form.setValue("paymentAccountType", account.type);
          form.setValue("paymentAccountId", account.id);
          form.setValue("paymentAccountName", account.name);
          m.setEditingSource(false);
          m.setPayFromTouched(true);
          m.setPayFromSheetOpen(false);
        }}
      />
    </div>
  );
}
