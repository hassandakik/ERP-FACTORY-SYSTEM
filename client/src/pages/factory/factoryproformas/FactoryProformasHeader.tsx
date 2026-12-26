import type { Dispatch, SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Boxes, FileText, Plus, Upload, Users, Weight, Wallet } from "lucide-react";
import type { Customer, Proforma } from "./types";
import { SearchField } from "@/components/ui/search-field";
import { CUSTOMER_TRIGGER } from "@/pages/factory/shared/proformaA11y";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

interface FactoryProformasHeaderProps {
  /** False for Create Only: proforma create/import controls are hidden. */
  canCreate: boolean;
  customerId: number | null;
  proformas: Proforma[];
  proformasLoading: boolean;
  hideProformaPrice: boolean;
  formatAmount: (amount: number | string | null | undefined) => string;
  setExcelImportName: Dispatch<SetStateAction<string>>;
  setExcelImportLines: Dispatch<
    SetStateAction<{ articleCode: string; productName: string; quantity: string; pricePerBale: string }[]>
  >;
  setExcelImportErrors: Dispatch<SetStateAction<string[]>>;
  setIsExcelImportOpen: Dispatch<SetStateAction<boolean>>;
  setIsCreateOpen: Dispatch<SetStateAction<boolean>>;
  customersLoading: boolean;
  selectedCustomerId: string;
  setSelectedCustomerId: Dispatch<SetStateAction<string>>;
  setExpandedProformaIds: Dispatch<SetStateAction<Set<number>>>;
  setProformaSearch: Dispatch<SetStateAction<string>>;
  customers: Customer[];
  proformaSearch: string;
}

export function FactoryProformasHeader(props: FactoryProformasHeaderProps) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const {
    canCreate,
    customerId,
    proformas,
    proformasLoading,
    hideProformaPrice,
    formatAmount,
    setExcelImportName,
    setExcelImportLines,
    setExcelImportErrors,
    setIsExcelImportOpen,
    setIsCreateOpen,
    customersLoading,
    selectedCustomerId,
    setSelectedCustomerId,
    setExpandedProformaIds,
    setProformaSearch,
    customers,
    proformaSearch,
  } = props;
  // These display-only totals use the existing API summaries, not accounting mutations.
  const activeProformas = proformas.filter((proforma) => proforma.isActive);
  const totalLines = activeProformas.reduce(
    (sum, proforma) => sum + Number(proforma.lineCount ?? proforma.lines?.length ?? 0),
    0
  );
  const totalBales = activeProformas.reduce((sum, proforma) => sum + Number(proforma.totalQty ?? 0), 0);
  const totalWeight = activeProformas.reduce((sum, proforma) => sum + Number(proforma.totalWeightKg ?? 0), 0);
  const totalAmount = activeProformas.reduce((sum, proforma) => sum + Number(proforma.totalAmount ?? 0), 0);

  return (
    <>
      {/* The same server-provided proforma summaries, without changing any saved values. */}
      {customerId && (
        <div
          className="grid grid-cols-2 gap-3 px-4 pt-5 sm:px-6 lg:grid-cols-4"
          aria-label={t("factory-sales.activeProformaOverview")}
        >
          <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-violet-500/20 bg-blue-500/[0.12] p-3.5 shadow-sm dark:border-violet-400/25 dark:bg-blue-500/25 ">
            <span className="rounded-xl bg-violet-500/15 p-2.5 text-violet-700 dark:bg-violet-400/20 dark:text-violet-200">
              <FileText className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="text-xl font-bold tabular-nums">
                {proformasLoading ? "—" : totalLines.toLocaleString()}
              </div>
              <div className="text-xs text-muted-foreground">{t("factory-sales.totalLines")}</div>
            </div>
          </div>
          <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-success-soft-border bg-emerald-500/[0.12] p-3.5 shadow-sm dark:bg-emerald-500/20 ">
            <span className="rounded-xl bg-success-soft p-2.5 text-success-soft-foreground">
              <Boxes className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="text-xl font-bold tabular-nums">
                {proformasLoading ? "—" : totalBales.toLocaleString()}
              </div>
              <div className="text-xs text-muted-foreground">{t("factory-sales.totalBales")}</div>
            </div>
          </div>
          <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-blue-500/20 bg-blue-500/[0.12] p-3.5 shadow-sm dark:border-blue-400/25 dark:bg-blue-500/20 ">
            <span className="rounded-xl bg-blue-500/15 p-2.5 text-blue-700 dark:bg-blue-400/20 dark:text-blue-200">
              <Weight className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="text-xl font-bold tabular-nums">
                {proformasLoading ? "—" : t("factory-sales.kg", { totalWeight: String(totalWeight.toLocaleString()) })}
              </div>
              <div className="text-xs text-muted-foreground">{t("factory-sales.totalWeight")}</div>
            </div>
          </div>
          {!hideProformaPrice && (
            <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-warning-soft-border bg-amber-500/[0.12] p-3.5 shadow-sm dark:bg-amber-500/20 ">
              <span className="rounded-xl bg-warning-soft p-2.5 text-warning-soft-foreground">
                <Wallet className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="text-xl font-bold tabular-nums">
                  {proformasLoading ? "—" : formatAmount(totalAmount)}
                </div>
                <div className="text-xs text-muted-foreground">{t("factory-sales.totalAmount")}</div>
              </div>
            </div>
          )}
        </div>
      )}
      {/* ── Top bar ──────────────────────────────────────────────────────── */}
      {/* Rendered inside the Invoicing hub, whose PageHeader already titles the page. */}
      <div className="flex flex-col gap-3 px-4 pb-4 pt-6 sm:flex-row sm:items-center sm:justify-end sm:px-6">
        {customerId && canCreate && (
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant="outline"
              size="sm"
              className="h-9 rounded-xl border-border/70 bg-background/70 px-4 shadow-sm"
              data-testid="button-import-excel-proforma"
              onClick={() => {
                setExcelImportName("");
                setExcelImportLines([]);
                setExcelImportErrors([]);
                setIsExcelImportOpen(true);
              }}
            >
              <Upload className="me-1.5 h-3.5 w-3.5" />
              {t("factory-sales.importExcel")}
            </Button>
            <NewProformaButton setIsCreateOpen={setIsCreateOpen} />
          </div>
        )}
      </div>

      {/* ── Customer picker ──────────────────────────────────────────────── */}
      <div className="mx-4 rounded-2xl border border-border/70 bg-card/70 px-4 py-4 shadow-sm dark:bg-slate-900/60 sm:mx-6">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-3 min-w-[220px] flex-1 max-w-sm">
            <Users className="h-4 w-4 text-violet-600 dark:text-violet-300 shrink-0" />
            {customersLoading ? (
              <Skeleton className="h-9 flex-1" />
            ) : (
              <Select
                value={selectedCustomerId}
                onValueChange={(val) => {
                  setSelectedCustomerId(val);
                  setExpandedProformaIds(new Set());
                  setProformaSearch("");
                }}
              >
                <SelectTrigger
                  {...CUSTOMER_TRIGGER}
                  className="h-10 flex-1 rounded-xl border-border/70 bg-background/70"
                >
                  <SelectValue placeholder={t("factory-sales.selectACustomerTo")} />
                </SelectTrigger>
                <SelectContent>
                  {customers.map((c) => (
                    <SelectItem key={c.id} value={c.id.toString()} data-testid={`select-customer-option-${c.id}`}>
                      {c.legalName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          {customerId && (
            <SearchField
              value={proformaSearch}
              onValueChange={setProformaSearch}
              placeholder={t("factory-sales.searchProformas")}
              wrapperClassName="w-52 sm:w-64"
              className="h-10 rounded-xl border-border/70 bg-background/70 text-sm"
              data-testid="input-proforma-search"
              clearTestId="button-clear-proforma-search"
            />
          )}
        </div>
      </div>
    </>
  );
}

function NewProformaButton({ setIsCreateOpen }: { setIsCreateOpen: Dispatch<SetStateAction<boolean>> }) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <Button
      size="sm"
      className="h-9 rounded-xl bg-blue-600 px-4 text-white shadow-md shadow-violet-500/15 hover:bg-blue-500 "
      data-testid="button-create-proforma"
      onClick={() => setIsCreateOpen(true)}
    >
      <Plus className="me-1.5 h-3.5 w-3.5" />
      {t("factory-sales.newProforma")}
    </Button>
  );
}
