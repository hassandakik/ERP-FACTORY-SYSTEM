import { weekdayName, formatDateTime } from "@/lib/format/dates";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Package, Send, ChevronDown, ChevronRight, Loader2, Users, Clock, Calendar } from "lucide-react";
import { DAYS, formatHour } from "./StockReportSectionHelpers";
import { useStockReportSectionState } from "./useStockReportSectionState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsCatalog, SettingsMessage, settingsText } from "@/i18n/catalog/settings";

const HOURS = Array.from({ length: 24 }, (_, i) => ({ value: String(i), label: formatHour(i) }));

export function StockReportSection() {
  const { t, tNode } = useModuleTranslation(settingsCatalog);
  const {
    setExpanded,
    expanded,
    companies,
    cfg,
    groups,
    setCompanyId,
    setRecipientId,
    setFrequency,
    setSendHour,
    setSendDayOfWeek,
    rCompanyId,
    rRecipientId,
    rFrequency,
    rSendHour,
    rSendDayOfWeek,
    saveSettings,
    sendNow,
    canSend,
    label,
  } = useStockReportSectionState();

  const renderLoader2 = () => (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        variant="outline"
        onClick={() => saveSettings.mutate(undefined)}
        disabled={!canSend || saveSettings.isPending}
        data-testid="button-stock-save"
      >
        {saveSettings.isPending ? (
          <>
            <Loader2 className="h-4 w-4 me-2 animate-spin" />
            {t("settings.saving")}
          </>
        ) : (
          t("settings.saveSettings")
        )}
      </Button>

      <Button
        onClick={() => sendNow.mutate()}
        disabled={!canSend || sendNow.isPending}
        data-testid="button-stock-send-now"
      >
        {sendNow.isPending ? (
          <>
            <Loader2 className="h-4 w-4 me-2 animate-spin" />
            {t("settings.sending")}
          </>
        ) : (
          <>
            <Send className="h-4 w-4 me-2" />
            {t("settings.sendNow")}
          </>
        )}
      </Button>

      {!canSend && <p className="text-xs text-muted-foreground">{t("settings.selectCompanyGroup")}</p>}
    </div>
  );
  return (
    <div className="border rounded-md">
      <button
        className="w-full flex items-center justify-between p-4 text-start"
        onClick={() => setExpanded((v) => !v)}
        data-testid="button-stock-report-section-toggle"
      >
        <div className="flex items-center gap-3">
          <Package className="h-5 w-5 text-brand-soft-foreground" />
          <div>
            <p className="font-semibold">{t("settings.stockNetPosition")}</p>
            <p className="text-sm text-muted-foreground">{t("settings.sendStockCostPdf")}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {cfg?.enabled && cfg?.autoSend && label && <Badge variant="info">{label}</Badge>}
          {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />}
        </div>
      </button>

      {expanded && (
        <div className="border-t p-4 space-y-5">
          {/* ── Company ──────────────────────────────────────────────────── */}
          <div className="space-y-1">
            <Label htmlFor="stock-company" className="text-sm font-medium">
              {t("settings.company")}
            </Label>
            <p className="text-xs text-muted-foreground">{t("settings.whichCompanysStock")}</p>
            <Select value={String(rCompanyId ?? "")} onValueChange={(v) => setCompanyId(v ? parseInt(v) : null)}>
              <SelectTrigger id="stock-company" data-testid="select-stock-company" className="w-full sm:w-72">
                <SelectValue placeholder={t("settings.selectACompany")} />
              </SelectTrigger>
              <SelectContent>
                {companies.map((c) => (
                  <SelectItem key={c.id} value={String(c.id)} data-testid={`option-company-${c.id}`}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* ── WhatsApp Group ───────────────────────────────────────────── */}
          <div className="space-y-1">
            <Label htmlFor="stock-recipient" className="text-sm font-medium">
              {t("settings.whatsappGroup")}
            </Label>
            <p className="text-xs text-muted-foreground">{t("settings.reportsSentGroupOnly")}</p>
            {groups.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">{t("settings.noActiveWhatsapp")}</p>
            ) : (
              <Select value={String(rRecipientId ?? "")} onValueChange={(v) => setRecipientId(v ? parseInt(v) : null)}>
                <SelectTrigger id="stock-recipient" data-testid="select-stock-recipient" className="w-full sm:w-72">
                  <SelectValue placeholder={t("settings.selectGroup")} />
                </SelectTrigger>
                <SelectContent>
                  {groups.map((r) => (
                    <SelectItem key={r.id} value={String(r.id)} data-testid={`option-recipient-${r.id}`}>
                      <div className="flex items-center gap-2">
                        <Users className="h-3.5 w-3.5" />
                        {r.name}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <Separator />

          {/* ── Schedule ─────────────────────────────────────────────────── */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-muted-foreground" />
              <Label className="text-sm font-medium">{t("settings.sendSchedule")}</Label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {/* Frequency */}
              <div className="space-y-1">
                <Label htmlFor="stock-frequency" className="text-xs text-muted-foreground">
                  {t("settings.frequency")}
                </Label>
                <Select value={rFrequency} onValueChange={(v) => setFrequency(v)}>
                  <SelectTrigger id="stock-frequency" data-testid="select-stock-frequency">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="daily">{t("settings.daily")}</SelectItem>
                    <SelectItem value="weekly">{t("settings.weekly")}</SelectItem>
                    <SelectItem value="monthly">{t("settings.monthly1stMonth")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Day of week — only for weekly */}
              {rFrequency === "weekly" && (
                <div className="space-y-1">
                  <Label htmlFor="stock-day" className="text-xs text-muted-foreground">
                    {t("settings.dayWeek")}
                  </Label>
                  <Select value={String(rSendDayOfWeek)} onValueChange={(v) => setSendDayOfWeek(parseInt(v))}>
                    <SelectTrigger id="stock-day" data-testid="select-stock-day">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DAYS.map((d) => (
                        <SelectItem key={d.value} value={d.value}>
                          {d.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {/* Time */}
              <div className="space-y-1">
                <Label htmlFor="stock-hour" className="text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {t("settings.sendTimeEst")}
                  </span>
                </Label>
                <Select value={String(rSendHour)} onValueChange={(v) => setSendHour(parseInt(v))}>
                  <SelectTrigger id="stock-hour" data-testid="select-stock-hour">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {HOURS.map((h) => (
                      <SelectItem key={h.value} value={h.value}>
                        {h.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Preview label */}
            {renderRecipientCompany(rCompanyId, rRecipientId, rFrequency, rSendHour, rSendDayOfWeek)}
          </div>

          <Separator />

          {/* ── Auto-send toggle ─────────────────────────────────────────── */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium">{t("settings.autoSend")}</p>
              <p className="text-xs text-muted-foreground">{t("settings.automaticallySend")}</p>
            </div>
            <Switch
              aria-label={t("settings.autoSend")}
              data-testid="switch-stock-auto-send"
              checked={cfg?.autoSend ?? false}
              disabled={!canSend || saveSettings.isPending}
              onCheckedChange={(v) => saveSettings.mutate({ autoSend: v, enabled: true })}
            />
          </div>

          {cfg?.lastSentAt && (
            <p className="text-xs text-muted-foreground">
              {tNode("settings.lastSent", { value: formatDateTime(cfg.lastSentAt) })}
            </p>
          )}

          <Separator />
          {/* ── Save + Send Now ───────────────────────────────────────────── */}
          {renderLoader2()}

          {/* ── What gets sent ───────────────────────────────────────────── */}
          <StockReportNotes />
        </div>
      )}
    </div>
  );
}

function renderRecipientCompany(
  rCompanyId: number | null,
  rRecipientId: number | null,
  rFrequency: string,
  rSendHour: number,
  rSendDayOfWeek: number
) {
  return (
    rCompanyId &&
    rRecipientId && (
      <p className="text-xs text-muted-foreground">
        {rFrequency === "daily" && (
          <SettingsMessage k="settings.sendsEveryDayEst" params={{ rSendHour: String(formatHour(rSendHour)) }} />
        )}
        {rFrequency === "weekly" &&
          settingsText("settings.sendsWeekly", {
            day: weekdayName(Number(rSendDayOfWeek ?? 1)),
            time: formatHour(rSendHour),
          })}
        {rFrequency === "monthly" && (
          <SettingsMessage k="settings.sends1stEachMonth" params={{ rSendHour: String(formatHour(rSendHour)) }} />
        )}
      </p>
    )
  );
}

function StockReportNotes() {
  const { t, tNode } = useModuleTranslation(settingsCatalog);
  return (
    <div className="rounded-md bg-muted/40 p-3 space-y-1">
      <p className="text-xs font-medium text-muted-foreground">{t("settings.whatGetsSent")}</p>
      <ul className="text-xs text-muted-foreground list-disc list-inside space-y-0.5">
        <li>
          <span className="font-medium text-foreground">{t("settings.stockPdf")}</span>{" "}
          {t("settings.currentInventoryCost")}
        </li>
        <li>
          <span className="font-medium text-foreground">{t("settings.netPositionExcel")}</span>{" "}
          {tNode("settings.n01JanTodayRevenue", { getFullYear: new Date().getFullYear() })}
        </li>
      </ul>
    </div>
  );
}
