import { FileWarning, Loader2, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { confirmAction } from "@/components/ConfirmHost";
import {
  errorMessage,
  roleCanManage,
  useFactoryLoadingDispatchFinanceState,
  type Props,
} from "./useFactoryLoadingDispatchFinanceState";
import { FactoryLoadingDispatchFinanceDispatchTripChargeForm } from "./FactoryLoadingDispatchFinanceDispatchTripChargeForm";
import { formatNumber } from "@/lib/format/numbers";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, FactoryLoadingMessage } from "@/i18n/catalog/factory-loading";
const money = (value: string | undefined) => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? formatNumber(parsed, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—";
};

export default function FactoryLoadingDispatchFinance(props: Props) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const {
    beginCreate,
    beginEdit,
    busy,
    canEdit,
    data,
    editingId,
    enabled,
    form,
    formOpen,
    mainAccounts,
    offsetAccounts,
    preview,
    remove,
    role,
    save,
    setEditingId,
    setForm,
    setFormOpen,
    status,
    validForm,
  } = useFactoryLoadingDispatchFinanceState(props);

  const renderLoaded = (
    source: NonNullable<NonNullable<typeof data>["source"]>,
    totals: NonNullable<NonNullable<typeof data>["totals"]>
  ) => (
    <div className="space-y-2 rounded-lg border p-3 text-xs">
      <div className="flex justify-between gap-2 text-muted-foreground">
        <span>{t("factory-loading.loaded")}</span>
        <span>
          {tNode("factory-loading.balesKg2", {
            count: Number(source.baleCount),
            baleCount: source.baleCount,
            totalWeightKg: source.totalWeightKg,
          })}
        </span>
      </div>
      <div className="flex justify-between gap-2">
        <span>{t("factory-loading.goods")}</span>
        <span className="font-mono">$ {money(totals.goodsSubtotal)}</span>
      </div>
      {Number(totals.billableChargesTotal) !== 0 && (
        <div className="flex justify-between gap-2">
          <span>{t("factory-loading.billableCharges")}</span>
          <span className="font-mono">+ $ {money(totals.billableChargesTotal)}</span>
        </div>
      )}
      {Number(totals.discountTotal) !== 0 && (
        <div className="flex justify-between gap-2">
          <span>{t("factory-loading.discounts")}</span>
          <span className="font-mono">− $ {money(totals.discountTotal)}</span>
        </div>
      )}
      <div className="flex justify-between gap-2 border-t pt-2 font-semibold">
        <span>{t("factory-loading.customerTotal")}</span>
        <span className="font-mono">$ {money(totals.customerTotal)}</span>
      </div>
      {Number(totals.internalExpenseTotal) !== 0 && (
        <div className="flex justify-between gap-2 text-muted-foreground">
          <span>{t("factory-loading.internalExpensesNotBilled")}</span>
          <span className="font-mono">$ {money(totals.internalExpenseTotal)}</span>
        </div>
      )}
    </div>
  );
  return (
    <Card className="border-border bg-white dark:bg-card" data-testid="dispatch-trip-financial-preview">
      <CardContent className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">{t("factory-loading.tripFinances")}</h3>
          <Badge variant="outline">{data?.status ?? t("factory-loading.notPosted")}</Badge>
        </div>
        {status !== "CLOSED" && (
          <p className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">
            {t("factory-loading.endDispatchToReview")}
          </p>
        )}
        {renderClosedNotice(status, role)}
        {enabled && preview.isPending && (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> {t("factory-loading.loadingSignedTripTotals")}
          </p>
        )}
        {enabled && preview.isError && (
          <div className="space-y-2 rounded-lg border border-warning-soft-border bg-warning-soft p-3 text-xs text-warning-soft-foreground">
            <p className="flex items-start gap-2">
              <FileWarning className="h-4 w-4 shrink-0" />
              {errorMessage(preview.error)}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => void preview.refetch()}>
              <RefreshCw className="me-1.5 h-3.5 w-3.5" /> {t("factory-loading.retry")}
            </Button>
          </div>
        )}
        {enabled && data && (
          <>
            {data.sourceError && (
              <p className="rounded-lg border border-warning-soft-border bg-warning-soft p-3 text-xs text-warning-soft-foreground">
                {tNode("factory-loading.financialChangesAreBlocked", { message: data.sourceError.message })}
              </p>
            )}
            {data.source && data.totals && renderLoaded(data.source, data.totals)}

            <ChargesSection
              data={data}
              canEdit={canEdit}
              formOpen={formOpen}
              busy={busy}
              beginCreate={beginCreate}
              beginEdit={beginEdit}
              remove={remove}
            />

            {canEdit && formOpen && (
              <FactoryLoadingDispatchFinanceDispatchTripChargeForm
                busy={busy}
                editingId={editingId}
                form={form}
                mainAccounts={mainAccounts}
                offsetAccounts={offsetAccounts}
                save={save}
                setEditingId={setEditingId}
                setForm={setForm}
                setFormOpen={setFormOpen}
                validForm={validForm}
              />
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function renderAddCharge(canEdit: boolean, formOpen: boolean, busy: boolean, beginCreate: () => void) {
  return (
    canEdit &&
    !formOpen && (
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={beginCreate}
        data-testid="dispatch-add-financial-charge"
      >
        <Plus className="me-1 h-3.5 w-3.5" /> <FactoryLoadingMessage k="factory-loading.addCharge" />
      </Button>
    )
  );
}

function renderClosedNotice(status: string, role: string) {
  return (
    status === "CLOSED" &&
    !roleCanManage(role) && (
      <p className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">
        <FactoryLoadingMessage k="factory-loading.financialChargeManagementRequi" />
      </p>
    )
  );
}

interface ChargesSectionProps {
  data: NonNullable<ReturnType<typeof useFactoryLoadingDispatchFinanceState>["data"]>;
  canEdit: ReturnType<typeof useFactoryLoadingDispatchFinanceState>["canEdit"];
  formOpen: ReturnType<typeof useFactoryLoadingDispatchFinanceState>["formOpen"];
  busy: ReturnType<typeof useFactoryLoadingDispatchFinanceState>["busy"];
  beginCreate: ReturnType<typeof useFactoryLoadingDispatchFinanceState>["beginCreate"];
  beginEdit: ReturnType<typeof useFactoryLoadingDispatchFinanceState>["beginEdit"];
  remove: ReturnType<typeof useFactoryLoadingDispatchFinanceState>["remove"];
}

function ChargesSection({ data, canEdit, formOpen, busy, beginCreate, beginEdit, remove }: ChargesSectionProps) {
  const { tNode, t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">
          {tNode("factory-loading.charges", { count: data.charges.length })}
        </span>
        {renderAddCharge(canEdit, formOpen, busy, beginCreate)}
      </div>
      {data.charges.length === 0 && (
        <p className="rounded-md bg-muted/40 p-3 text-xs text-muted-foreground">
          {t("factory-loading.noChargesAddedYet")}
        </p>
      )}
      {data.charges.map((c) => {
        const account = data.accounts.find((a) => a.id === c.ledgerAccountId);
        return (
          <div key={c.id} className="rounded-lg border p-3 text-xs" data-testid={"dispatch-financial-charge-" + c.id}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold">{c.name}</p>
                <p className="text-muted-foreground">
                  {c.kind === "BILLABLE"
                    ? t("factory-loading.billable")
                    : c.kind === "INTERNAL"
                      ? t("factory-loading.internalExpense")
                      : t("factory-loading.discount")}{" "}
                  · {account?.name ?? t("factory-loading.ledgerAccount")}
                </p>
              </div>
              <div className="shrink-0 text-end">
                <p className="font-mono font-semibold">$ {money(c.amount)}</p>
                {canEdit && !formOpen && !c.lockedAt && (
                  <div className="mt-1 flex gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={t("factory-loading.edit", { name: String(c.name) })}
                      disabled={busy}
                      onClick={() => beginEdit(c)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={t("factory-loading.remove", { name: String(c.name) })}
                      disabled={busy}
                      onClick={voidAsync(async () => {
                        const confirmed = await confirmAction({
                          title: t("factory-loading.removeThisDraftCharge"),
                          confirmText: t("factory-loading.remove2"),
                          tone: "destructive",
                        });
                        if (confirmed) remove.mutate(c.id);
                      })}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </div>
            </div>
            {c.notes && <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{c.notes}</p>}
          </div>
        );
      })}
    </div>
  );
}
