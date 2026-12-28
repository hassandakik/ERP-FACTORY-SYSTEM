import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
/**
 * Upload card for the POS Import page: credit-sale toggle, file picker, sale
 * date, optional currency selector, location + cash-account/customer targets
 * and the parse/validate/import actions.
 *
 * Split out of POSImport.tsx unchanged — toggling credit sale still clears the
 * cash account, customer and any previous validation result, and the action
 * buttons keep their exact disabled conditions.
 */
import { CheckCircle, CreditCard, FileSpreadsheet, Upload, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { formatNumber } from "@/lib/format";
import type { PosImportModel } from "./usePosImportModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export function PosImportForm({ model }: { model: PosImportModel }) {
  const { t, tNode } = useModuleTranslation(posCatalog);

  const { isCreditSale, saleCurrency, displayCurrency, exchangeRate, isValidated, hasValidationErrors } = model;
  const renderCurrencySelector = () =>
    model.showCurrencySelector && (
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="currency">{t("pos.posImportForm.currencyExcelRatesAreIn")}</Label>
          <Select value={saleCurrency} onValueChange={(v) => model.setSaleCurrency(v as "USD" | "CFA" | "ZMW")}>
            <SelectTrigger id="currency" data-testid="select-currency">
              <SelectValue placeholder={t("pos.posImportForm.selectCurrency")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="USD">USD</SelectItem>
              {displayCurrency === "CFA" && <SelectItem value="CFA">CFA</SelectItem>}
              {displayCurrency === "ZMW" && <SelectItem value="ZMW">{t("pos.posImportForm.zmwKwacha")}</SelectItem>}
            </SelectContent>
          </Select>
          {saleCurrency !== "USD" && exchangeRate && (
            <SaleCurrencyRate exchangeRate={exchangeRate} saleCurrency={saleCurrency} />
          )}
          {saleCurrency !== "USD" && !exchangeRate && (
            <p className="text-sm text-destructive">
              {tNode("pos.posImportForm.noApplicableUsdRateForThis", { saleCurrency })}
            </p>
          )}
        </div>
      </div>
    );
  const renderButton = () => (
    <Button
      onClick={model.handleValidate}
      disabled={
        !model.preview ||
        !model.selectedLocation ||
        (!isCreditSale && !model.selectedCashAccount) ||
        (isCreditSale && !model.selectedCustomer) ||
        model.validateMutation.isPending
      }
      variant="outline"
      data-testid="button-validate"
    >
      {renderValidationState(isValidated, hasValidationErrors)}
      {model.validateMutation.isPending ? t("pos.validating") : t("pos.validate")}
    </Button>
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("pos.posImportForm.uploadSalesData")}</CardTitle>
        <CardDescription>{t("pos.posImportForm.uploadAnExcelFileWithColumns")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-4 p-3 rounded-lg bg-muted/50">
          <CreditSaleToggle isCreditSale={isCreditSale} model={model} />
          {isCreditSale && (
            <span className="text-sm text-muted-foreground flex items-center gap-1">
              <CreditCard className="h-4 w-4" />
              {t("pos.posImportForm.saleWillBeRecordedAsReceivable")}
            </span>
          )}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="file">{t("pos.posImportForm.excelFile")}</Label>
            <Input
              id="file"
              type="file"
              accept=".xlsx,.xls"
              onChange={model.handleFileChange}
              data-testid="input-file"
            />
            {model.file && (
              <p className="text-sm text-muted-foreground">
                {tNode("pos.posImportForm.selected", { name: model.file.name })}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="saleDate">{t("pos.posImportForm.saleDate")}</Label>
            <Input
              id="saleDate"
              type="date"
              value={model.saleDate}
              onChange={(e) => model.setSaleDate(e.target.value)}
              data-testid="input-sale-date"
            />
          </div>
        </div>

        {renderCurrencySelector()}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="location">{t("pos.posImportForm.location")}</Label>
            <Select value={model.selectedLocation} onValueChange={model.setSelectedLocation}>
              <SelectTrigger id="location" data-testid="select-location">
                <SelectValue placeholder={t("pos.posImportForm.selectLocation")} />
              </SelectTrigger>
              <SelectContent>
                {model.locations.map((location) => (
                  <SelectItem key={location.id} value={location.id.toString()}>
                    {location.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {isCreditSale ? (
            <div className="space-y-2">
              <Label htmlFor="customer">{t("pos.posImportForm.customer")}</Label>
              <Select value={model.selectedCustomer} onValueChange={model.setSelectedCustomer}>
                <SelectTrigger id="customer" data-testid="select-customer">
                  <SelectValue placeholder={t("pos.posImportForm.selectCustomer")} />
                </SelectTrigger>
                <SelectContent>
                  {model.customers.map((customer) => (
                    <SelectItem key={customer.id} value={customer.id.toString()}>
                      {customer.legalName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="cashAccount">{t("pos.posImportForm.cashAccount")}</Label>
              <UnifiedAccountPicker
                options={model.ledgerAccounts
                  .filter((account) => account.accountType === "Cash")
                  .map((account) => ({ value: String(account.id), name: account.name }))}
                value={model.selectedCashAccount}
                onChange={model.setSelectedCashAccount}
                placeholder={t("pos.posImportForm.selectCashAccount")}
                id="cashAccount"
                testId={"select-cash-account"}
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            onClick={model.handleParse}
            disabled={!model.file || model.parseMutation.isPending}
            data-testid="button-parse"
          >
            <FileSpreadsheet className="h-4 w-4 me-2" />
            {model.parseMutation.isPending ? t("pos.parsing") : t("pos.parseFile")}
          </Button>
          {renderButton()}

          <Button
            onClick={model.handleImport}
            disabled={
              !isValidated ||
              hasValidationErrors ||
              model.importMutation.isPending ||
              model.creditImportMutation.isPending
            }
            data-testid="button-import"
          >
            <Upload className="h-4 w-4 me-2" />
            {model.importMutation.isPending || model.creditImportMutation.isPending
              ? t("pos.importing")
              : t("pos.import")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function SaleCurrencyRate({ exchangeRate, saleCurrency }: { exchangeRate: number; saleCurrency: string }) {
  const { tNode } = useModuleTranslation(posCatalog);
  return (
    <p className="text-sm text-muted-foreground">
      {tNode("pos.posImportForm.rate1UsdAmountsWillBe", {
        exchangeRate: formatNumber(exchangeRate, { maximumFractionDigits: 6 }),
        saleCurrency,
        saleCurrency2: saleCurrency,
      })}
    </p>
  );
}

function renderValidationState(isValidated: boolean, hasValidationErrors: boolean | undefined) {
  return isValidated ? (
    hasValidationErrors ? (
      <XCircle className="h-4 w-4 me-2 text-destructive" />
    ) : (
      <CheckCircle className="h-4 w-4 me-2 text-success-soft-foreground" />
    )
  ) : null;
}

function CreditSaleToggle({ isCreditSale, model }: { isCreditSale: boolean; model: PosImportModel }) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <div className="flex items-center gap-2">
      <Switch
        id="creditSale"
        checked={isCreditSale}
        onCheckedChange={model.toggleCreditSale}
        data-testid="switch-credit-sale"
      />
      <Label htmlFor="creditSale" className="cursor-pointer">
        {t("pos.posImportForm.creditSale")}
      </Label>
    </div>
  );
}
