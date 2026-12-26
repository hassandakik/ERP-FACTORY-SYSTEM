import { FileSpreadsheet, RotateCcw, Download } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SectionSaveBar } from "@/components/SectionSaveBar";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import {
  DEFAULT_EXCEL_APPEARANCE_SETTINGS,
  type ExcelAppearanceSettings,
} from "@shared/universal-excel/appearanceSettings";
import { resolveUniversalExcelAppearance } from "@shared/universal-excel/design";
import { useExcelAppearanceSettingsTabState, type Props } from "./useExcelAppearanceSettingsTabState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsPreferencesCatalog } from "@/i18n/catalog/settings-preferences";

export function ExcelAppearanceSettingsTab({ company }: Props) {
  return <CompanyExcelAppearanceSettings key={company?.id ?? "none"} company={company} />;
}

/** Title and purpose of the Excel appearance settings. */
function ExcelAppearanceHeading({
  copy,
  company,
}: Pick<ReturnType<typeof useExcelAppearanceSettingsTabState>, "copy"> & { company: { name: string } }) {
  return (
    <div>
      <h2 className="text-xl font-semibold flex items-center gap-2">
        <FileSpreadsheet className="h-5 w-5" />
        {copy.title}
      </h2>
      <p className="text-sm text-muted-foreground">
        {copy.subtitlePrefix} {company.name}. {copy.subtitleSuffix}
      </p>
    </div>
  );
}

function CompanyExcelAppearanceSettings({ company }: Props) {
  const { t } = useModuleTranslation(settingsPreferencesCatalog);
  const {
    copy,
    draft,
    setDraft,
    isDirty,
    isSaving,
    discard,
    previewing,
    isPending,
    error,
    refetch,
    save,
    patch,
    uploadLogo,
    downloadPreview,
  } = useExcelAppearanceSettingsTabState({ company });

  if (!company) return <EmptyState title={copy.noCompany} />;
  if (isPending) return <LoadingState title={copy.loading} />;
  if (error)
    return (
      <ErrorState
        title={copy.loadError}
        description={error.message}
        actionLabel={t("settings-preferences.retry")}
        onAction={() => void refetch()}
      />
    );

  const { palette } = resolveUniversalExcelAppearance({
    preset: draft.preset,
    accentColor: /^#[0-9A-Fa-f]{6}$/.test(draft.accentColor) ? draft.accentColor : undefined,
  });
  const cssColor = (argb: string) => `#${argb.slice(2)}`;
  const accent = { backgroundColor: cssColor(palette.primary), color: cssColor(palette.onPrimary) };

  const toggles: Array<{
    key: keyof Pick<
      ExcelAppearanceSettings,
      "showBranding" | "alternateRows" | "printLayout" | "showCompanyName" | "showExportDate"
    >;
    label: string;
  }> = [
    { key: "showBranding", label: copy.showBranding },
    { key: "alternateRows", label: copy.alternateRows },
    { key: "printLayout", label: copy.printLayout },
    { key: "showCompanyName", label: copy.showCompanyName },
    { key: "showExportDate", label: copy.showExportDate },
  ];

  return (
    <div className="space-y-5 max-w-4xl" data-testid="excel-appearance-settings">
      <ExcelAppearanceHeading copy={copy} company={company} />
      <fieldset disabled={isSaving} className="space-y-5 min-w-0">
        <Card>
          <CardHeader>
            <CardTitle>{copy.brandAndColors}</CardTitle>
            <CardDescription>{copy.brandDescription}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="excel-brand-name">{copy.brandName}</Label>
              <Input
                id="excel-brand-name"
                maxLength={70}
                value={draft.brandName}
                onChange={(e) => patch("brandName", e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="excel-preset">{copy.colorPreset}</Label>
              <Select
                value={draft.preset}
                disabled={isSaving}
                onValueChange={(value) => {
                  const preset = value as ExcelAppearanceSettings["preset"];
                  setDraft((current) => ({
                    ...current,
                    preset,
                    accentColor: preset === "dakzo" ? "#183153" : "#334155",
                  }));
                }}
              >
                <SelectTrigger id="excel-preset">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="dakzo">{copy.dakzoNavy}</SelectItem>
                  <SelectItem value="slate">{copy.slate}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="excel-accent">{copy.accentColor}</Label>
              <div className="flex items-center gap-3">
                <input
                  id="excel-accent"
                  type="color"
                  value={draft.accentColor}
                  onChange={(e) => patch("accentColor", e.target.value)}
                  className="h-10 w-14 rounded cursor-pointer"
                />
                <Input
                  aria-label={copy.hexColor}
                  value={draft.accentColor}
                  maxLength={7}
                  onChange={(e) => patch("accentColor", e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="excel-logo">{copy.logoImage}</Label>
              <Input id="excel-logo" type="file" accept="image/png,image/jpeg" onChange={uploadLogo} />
              {draft.logoDataUrl && (
                <Button size="sm" variant="outline" onClick={() => patch("logoDataUrl", null)}>
                  {copy.removeLogo}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{copy.headingsDisplay}</CardTitle>
            <CardDescription>{copy.headingsDescription}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="excel-header">{copy.printHeaderText}</Label>
                <Input
                  id="excel-header"
                  maxLength={90}
                  value={draft.headerText}
                  onChange={(e) => patch("headerText", e.target.value)}
                  placeholder={copy.printHeaderPlaceholder}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="excel-footer">{copy.printFooterText}</Label>
                <Input
                  id="excel-footer"
                  maxLength={90}
                  value={draft.footerText}
                  onChange={(e) => patch("footerText", e.target.value)}
                  placeholder={copy.printFooterPlaceholder}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="excel-date-format">{copy.dateFormat}</Label>
                <Select
                  value={draft.dateFormat}
                  disabled={isSaving}
                  onValueChange={(value) => patch("dateFormat", value as ExcelAppearanceSettings["dateFormat"])}
                >
                  <SelectTrigger id="excel-date-format">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="dd/mm/yyyy">DD/MM/YYYY</SelectItem>
                    <SelectItem value="mm/dd/yyyy">MM/DD/YYYY</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {toggles.map((toggle) => (
                <div className="flex items-center justify-between rounded-md border p-3" key={toggle.key}>
                  <Label htmlFor={"excel-" + toggle.key}>{toggle.label}</Label>
                  <Switch
                    id={"excel-" + toggle.key}
                    checked={draft[toggle.key]}
                    onCheckedChange={(v) => patch(toggle.key, v)}
                  />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{copy.livePreview}</CardTitle>
            <CardDescription>{copy.previewDescription}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div
              className="rounded-md border overflow-hidden text-sm"
              style={{ backgroundColor: "#fff", color: cssColor(palette.bodyText) }}
            >
              <div className="p-3 flex justify-between items-center gap-2" style={accent}>
                <strong>{copy.samplePreview}</strong>
                {draft.showBranding && draft.logoDataUrl && (
                  <img src={draft.logoDataUrl} alt={copy.logoImage} className="max-h-10 max-w-32 object-contain" />
                )}
              </div>
              <div className="px-3 py-2" style={{ color: cssColor(palette.mutedText) }}>
                {draft.showCompanyName && (
                  <span>
                    {copy.companyLabel}: {company.name} ·{" "}
                  </span>
                )}
                {draft.showExportDate && (
                  <span>
                    {copy.dateLabel}:{" "}
                    {new Date().toLocaleDateString(draft.dateFormat === "dd/mm/yyyy" ? "en-GB" : "en-US")}
                  </span>
                )}
              </div>
              <div className="px-3 pb-2 font-semibold">{draft.showBranding ? draft.brandName : copy.sampleReport}</div>
              <div className="grid grid-cols-3 border-t px-3 py-2 font-semibold" style={accent}>
                <span>{copy.sampleArticle}</span>
                <span>{copy.sampleQuantity}</span>
                <span>{copy.sampleTotal}</span>
              </div>
              <div
                className="grid grid-cols-3 px-3 py-2"
                style={{ backgroundColor: draft.alternateRows ? cssColor(palette.alternating) : undefined }}
              >
                <span>{t("settings-preferences.hmd10001")}</span>
                <span>3</span>
                <span>$37.50</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setDraft({ ...DEFAULT_EXCEL_APPEARANCE_SETTINGS })}>
                <RotateCcw className="h-4 w-4 me-2" />
                {copy.restore}
              </Button>
              <Button variant="outline" disabled={previewing} onClick={() => void downloadPreview()}>
                <Download className="h-4 w-4 me-2" />
                {copy.download}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{copy.previewDisclaimer}</p>
          </CardContent>
        </Card>
      </fieldset>
      <SectionSaveBar isDirty={isDirty} isSaving={isSaving} onSave={() => save.mutate(draft)} onReset={discard} />
    </div>
  );
}
