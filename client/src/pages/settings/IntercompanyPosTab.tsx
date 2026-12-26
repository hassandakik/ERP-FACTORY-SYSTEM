import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/ui/page-state";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { Loader2, ArrowLeftRight } from "lucide-react";
import type { SettingsIntercompanyPosConfig } from "./settingsTypes";
import { useIntercompanyPosTabState } from "./useIntercompanyPosTabState";
import { SettingSwitchRow } from "./SettingSwitchRow";
import { SectionHeading } from "@/components/ui/section-heading";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsCatalog } from "@/i18n/catalog/settings";

export function IntercompanyPosTab() {
  const { t } = useModuleTranslation(settingsCatalog);
  const {
    configLoading,
    config,
    srcAccounts,
    destCompanyId,
    setDestCompanyId,
    sourceIntercoAccountId,
    setSourceIntercoAccountId,
    destIntercoAccountId,
    setDestIntercoAccountId,
    enabled,
    setEnabled,
    skipSourceVoucher,
    setSkipSourceVoucher,
    destAccountsLoading,
    destAccounts,
    saveMutation,
    rebuildFrom,
    setRebuildFrom,
    rebuildTo,
    setRebuildTo,
    rebuildMutation,
    otherCompanies,
    canSave,
  } = useIntercompanyPosTabState();

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <ArrowLeftRight className="h-5 w-5" />
        <SectionHeading>{t("settings.posAutoTransfer")}</SectionHeading>
      </div>
      <p className="text-muted-foreground text-sm">{t("settings.whenEnabledEachCash")}</p>

      <Card>
        <CardContent className="pt-6 space-y-5">
          {configLoading ? (
            <LoadingState title={t("settings.loadingConfig")} />
          ) : (
            <>
              <SettingSwitchRow
                id="interco-enabled"
                label={t("settings.enableAutoTransfer")}
                data-testid="switch-interco-enabled"
                checked={enabled}
                onCheckedChange={setEnabled}
              >
                {t("settings.whenOffNoVouchers")}
              </SettingSwitchRow>

              <SettingSwitchRow
                id="interco-skip-source"
                label={t("settings.skipSourceCompany")}
                data-testid="switch-interco-skip-source"
                checked={skipSourceVoucher}
                onCheckedChange={setSkipSourceVoucher}
              >
                {t("settings.onlyCreateMirror")}
              </SettingSwitchRow>

              {/* Dest company */}
              <div className="space-y-1.5">
                <Label htmlFor="interco-dest-company">{t("settings.destinationCompany")}</Label>
                <Select value={destCompanyId} onValueChange={setDestCompanyId} data-testid="select-dest-company">
                  <SelectTrigger id="interco-dest-company" data-testid="select-dest-company-trigger">
                    <SelectValue placeholder={t("settings.selectDestinationCompany")} />
                  </SelectTrigger>
                  <SelectContent>
                    {otherCompanies.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)} data-testid={`option-dest-company-${c.id}`}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">{t("settings.companyReceives")}</p>
              </div>

              {/* Source interco account */}
              <div className="space-y-1.5">
                <Label>{t("settings.sourceIntercompany")}</Label>
                <div data-testid="select-src-account">
                  <UnifiedAccountPicker
                    value={sourceIntercoAccountId}
                    onChange={setSourceIntercoAccountId}
                    options={srcAccounts.map((a) => ({ value: String(a.id), name: a.name }))}
                    placeholder={t("settings.selectAccount")}
                    testId="select-src-account-trigger"
                    optionTestId={(id) => `option-src-account-${id}`}
                  />
                </div>
                <p className="text-xs text-muted-foreground">{t("settings.debitedSourceCompany")}</p>
              </div>

              {/* Dest interco account */}
              <div className="space-y-1.5">
                <Label>{t("settings.destination")}</Label>
                {!destCompanyId ? (
                  <p className="text-xs text-muted-foreground italic">{t("settings.selectDestination")}</p>
                ) : (
                  <div data-testid="select-dest-account">
                    <UnifiedAccountPicker
                      value={destIntercoAccountId}
                      onChange={setDestIntercoAccountId}
                      options={destAccounts.map((a) => ({ value: String(a.id), name: a.name }))}
                      placeholder={t("settings.selectAccount")}
                      disabled={destAccountsLoading}
                      testId="select-dest-account-trigger"
                      optionTestId={(id) => `option-dest-account-${id}`}
                    />
                  </div>
                )}
                <p className="text-xs text-muted-foreground">{t("settings.creditedDestination")}</p>
              </div>

              <div className="pt-2">
                <Button
                  onClick={() => saveMutation.mutate()}
                  disabled={!canSave || saveMutation.isPending}
                  data-testid="button-save-interco-config"
                >
                  {saveMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 me-2 animate-spin" />
                      {t("settings.saving")}
                    </>
                  ) : (
                    t("settings.saveConfiguration")
                  )}
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {config?.enabled && (
        <Card>
          <CardContent className="pt-6 space-y-3">
            <p className="text-sm font-medium">{t("settings.rebuildIntercompany")}</p>
            <p className="text-xs text-muted-foreground">{t("settings.rebuildsCompanys")}</p>
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <Label htmlFor="interco-rebuild-from">{t("settings.from")}</Label>
                <Input
                  id="interco-rebuild-from"
                  type="date"
                  value={rebuildFrom}
                  onChange={(event) => setRebuildFrom(event.target.value)}
                  data-testid="input-interco-rebuild-from"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="interco-rebuild-to">{t("settings.to")}</Label>
                <Input
                  id="interco-rebuild-to"
                  type="date"
                  value={rebuildTo}
                  onChange={(event) => setRebuildTo(event.target.value)}
                  data-testid="input-interco-rebuild-to"
                />
              </div>
              <Button
                variant="outline"
                onClick={() => rebuildMutation.mutate()}
                disabled={!rebuildFrom || !rebuildTo || rebuildMutation.isPending}
                data-testid="button-interco-rebuild"
              >
                {rebuildMutation.isPending ? <Loader2 className="h-4 w-4 me-2 animate-spin" /> : null}
                {t("settings.rebuild")}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {config && <CurrentConfiguration config={config} />}
    </div>
  );
}

function CurrentConfiguration({ config }: { config: SettingsIntercompanyPosConfig }) {
  const { t, tNode } = useModuleTranslation(settingsCatalog);
  return (
    <Card>
      <CardContent className="pt-6">
        <p className="text-sm font-medium mb-3">{t("settings.currentConfiguration")}</p>
        <div className="space-y-1 text-sm text-muted-foreground">
          <p>
            {tNode("settings.status", {
              value: (
                <span
                  className={
                    config.enabled
                      ? "text-success-soft-foreground font-medium"
                      : "text-destructive-soft-foreground font-medium"
                  }
                >
                  {config.enabled ? t("settings.enabled") : t("settings.disabled")}
                </span>
              ),
            })}
          </p>
          <p>{tNode("settings.destinationCompanyId", { destCompanyId: config.destCompanyId })}</p>
          <p>{tNode("settings.sourceIntercoAccount", { sourceIntercoAccountId: config.sourceIntercoAccountId })}</p>
          <p>{tNode("settings.destIntercoAccountId", { destIntercoAccountId: config.destIntercoAccountId })}</p>
          <p>
            {tNode("settings.skipSourceVoucher", {
              value: (
                <span
                  className={
                    config.skipSourceVoucher ? "text-warning-soft-foreground font-medium" : "text-muted-foreground"
                  }
                >
                  {config.skipSourceVoucher ? t("settings.yesDestOnlyMode") : t("settings.no")}
                </span>
              ),
            })}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
