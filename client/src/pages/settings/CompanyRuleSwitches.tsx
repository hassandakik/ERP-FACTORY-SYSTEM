import { useState } from "react";
import { switchableCompanyRules, type CompanyRuleKey } from "@shared/companyRules";
import type { Company } from "@shared/schema";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { API } from "@/lib/api/endpoints";
import { companyRecordPath } from "@/lib/api/companyRecordPath";
import { apiRequest } from "@/lib/queryClient";
import { useSaveAction } from "@/hooks/use-save-action";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSystemCatalog, type SettingsSystemMessageKey } from "@/i18n/catalog/settings-system";

const RULE_TEXT: Record<CompanyRuleKey, readonly [title: SettingsSystemMessageKey, hint: SettingsSystemMessageKey]> = {
  gc_lshi_position: ["settings-system.ruleGcLshiPosition", "settings-system.ruleGcLshiPositionHint"],
  linked_shop_rent: ["settings-system.ruleLinkedShopRent", "settings-system.ruleLinkedShopRentHint"],
  beira_stock_history: ["settings-system.ruleBeiraStockHistory", "settings-system.ruleBeiraStockHistoryHint"],
  kinshasa_profit_basis: ["settings-system.ruleKinshasaProfitBasis", "settings-system.ruleKinshasaProfitBasisHint"],
  hidden_correction_voucher: [
    "settings-system.ruleHiddenCorrectionVoucher",
    "settings-system.ruleHiddenCorrectionVoucherHint",
  ],
  eurogulf_stock_codes: ["settings-system.ruleEurogulfStockCodes", "settings-system.ruleEurogulfStockCodesHint"],
  mali_booked_rent: ["settings-system.ruleMaliBookedRent", "settings-system.ruleMaliBookedRentHint"],
  factory_payroll_history: [
    "settings-system.ruleFactoryPayrollHistory",
    "settings-system.ruleFactoryPayrollHistoryHint",
  ],
  properties_rent_history: [
    "settings-system.rulePropertiesRentHistory",
    "settings-system.rulePropertiesRentHistoryHint",
  ],
  jnah_supplier_history: ["settings-system.ruleJnahSupplierHistory", "settings-system.ruleJnahSupplierHistoryHint"],
  jnah_goods_credit: ["settings-system.ruleJnahGoodsCredit", "settings-system.ruleJnahGoodsCreditHint"],
  debit_note_items: ["settings-system.ruleDebitNoteItems", "settings-system.ruleDebitNoteItemsHint"],
  zambia_profit_bridge: ["settings-system.ruleZambiaProfitBridge", "settings-system.ruleZambiaProfitBridgeHint"],
  kitwe_calendar_rent: ["settings-system.ruleKitweCalendarRent", "settings-system.ruleKitweCalendarRentHint"],
  hmd16_waste_codes: ["settings-system.ruleHmd16WasteCodes", "settings-system.ruleHmd16WasteCodesHint"],
  golden_coast: ["settings-system.ruleGoldenCoast", "settings-system.ruleGoldenCoastHint"],
};

/** The special rules of one company, each switched on its own after a confirmation. */
export function CompanyRuleSwitches({ company }: { company: Company }) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  const [change, setChange] = useState<{ key: CompanyRuleKey; on: boolean } | null>(null);
  const save = useSaveAction({
    mutationFn: ({ key, on }: { key: CompanyRuleKey; on: boolean }) =>
      apiRequest("PATCH", companyRecordPath(company.id), { specialRules: { [key]: on } }),
    // The open screens read the rules from these company lists.
    invalidate: [[API.companies.list.path], [API.user.companies.path], [companyRecordPath(company.id)]],
    waitForRefresh: true,
    success: { title: t("settings-system.ruleSaved") },
    onSaved: () => setChange(null),
    errorTitle: t("settings-system.saveFailed"),
  });
  const rules = switchableCompanyRules(company);
  const ruleName = change ? t(RULE_TEXT[change.key][0]) : "";

  return (
    <div className="space-y-4">
      {rules.map((key) => (
        <div key={key} className="flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-0.5">
            <Label htmlFor={`company-rule-${key}`}>{t(RULE_TEXT[key][0])}</Label>
            <p className="text-xs text-muted-foreground">{t(RULE_TEXT[key][1])}</p>
          </div>
          <Switch
            id={`company-rule-${key}`}
            checked={company.specialRules?.[key] === true}
            onCheckedChange={(on) => setChange({ key, on })}
            disabled={save.isPending}
            data-testid={`switch-company-rule-${key}`}
          />
        </div>
      ))}
      <ConfirmDialog
        open={change !== null}
        onOpenChange={(open) => !open && setChange(null)}
        title={t(change?.on ? "settings-system.ruleOnTitle" : "settings-system.ruleOffTitle", { rule: ruleName })}
        description={t("settings-system.ruleConfirmText", { name: company.name })}
        confirmText={t(change?.on ? "settings-system.ruleTurnOn" : "settings-system.ruleTurnOff")}
        tone="warning"
        loading={save.isPending}
        onConfirm={() => {
          if (change) save.mutate(change);
        }}
      />
    </div>
  );
}
