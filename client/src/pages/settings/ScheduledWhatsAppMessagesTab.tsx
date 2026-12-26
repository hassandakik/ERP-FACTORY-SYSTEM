import { weekdayName } from "@/lib/format/dates";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CalendarClock, Clock, Pencil, Plus, Trash2, MessageSquare } from "lucide-react";
import { SettingSwitchRow } from "./SettingSwitchRow";
import { ScheduledWhatsAppGroupPicker } from "./ScheduledWhatsAppGroupPicker";
import { confirmAction } from "@/components/ConfirmHost";
import { days, formatDays, type Form } from "./ScheduledWhatsAppMessagesTabHelpers";
import { useScheduledWhatsAppMessagesTabState } from "./useScheduledWhatsAppMessagesTabState";
import { SectionHeading } from "@/components/ui/section-heading";
import { voidAsync } from "@/lib/voidAsync";
import { DeliveryHistoryCard } from "./DeliveryHistoryCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsCatalog } from "@/i18n/catalog/settings";

/** One weekday: a switch that skips the day and the time it sends at. */
function DayTimeRow({
  day,
  dayKey,
  times,
  setForm,
}: { day: string; dayKey: string; times: Form["weeklyTimes"] } & Pick<
  ReturnType<typeof useScheduledWhatsAppMessagesTabState>,
  "setForm"
>) {
  const { t } = useModuleTranslation(settingsCatalog);
  const on = !!times[dayKey];
  const setTimes = (change: (times: Form["weeklyTimes"]) => void) =>
    setForm((prev) => {
      const next = { ...prev.weeklyTimes };
      change(next);
      return { ...prev, weeklyTimes: next };
    });
  return (
    <div className="flex items-center gap-3 rounded-lg border p-3">
      <Switch
        checked={on}
        aria-label={t("settings.sendOnDay", { day })}
        onCheckedChange={(checked) =>
          setTimes((next) => {
            if (checked) next[dayKey] = "09:00";
            else delete next[dayKey];
          })
        }
      />
      <span className="text-sm flex-1">{day}</span>
      <Input
        aria-label={day + " time"}
        type="time"
        className="w-32"
        disabled={!on}
        value={times[dayKey] || "09:00"}
        onChange={(e) => {
          const { value } = e.target;
          // A cleared field keeps the day on at its last time.
          if (value) setTimes((next) => (next[dayKey] = value));
        }}
      />
    </div>
  );
}

/** Title with the button for a new message. */
function ScheduledMessagesHeading({ beginNew }: { beginNew: () => void }) {
  const { t } = useModuleTranslation(settingsCatalog);
  return (
    <div className="flex flex-wrap gap-3 items-start justify-between">
      <div>
        <SectionHeading>
          <MessageSquare className="h-6 w-6" /> {t("settings.scheduledWhatsapp")}
        </SectionHeading>
        <p className="text-sm text-muted-foreground mt-2">{t("settings.createCustomText")}</p>
      </div>
      <Button onClick={beginNew} data-testid="button-add-scheduled-whatsapp-message">
        <Plus className="w-4 h-4 me-2" /> {t("settings.newMessage")}
      </Button>
    </div>
  );
}

export function ScheduledWhatsAppMessagesTab() {
  const { t, tNode } = useModuleTranslation(settingsCatalog);
  const {
    companyId,
    editingId,
    form,
    setForm,
    editorOpen,
    setEditorOpen,
    loading,
    schedulesError,
    schedules,
    refetchSchedules,
    whatsappSettings,
    recipients,
    history,
    groups,
    save,
    remove,
    beginNew,
    beginEdit,
    setField,
    submit,
  } = useScheduledWhatsAppMessagesTabState();

  const renderLoadingState = () => (
    <CardContent className="space-y-3">
      {loading && <LoadingState title={t("settings.loadingSchedules")} />}
      {!loading && schedulesError && !schedules.length && (
        <ErrorState onAction={() => void refetchSchedules()} actionLabel={t("settings.tryAgain")} />
      )}
      {!loading && !schedulesError && !schedules.length && <EmptyState title={t("settings.noScheduledMessages")} />}
      {schedules.map((item) => (
        <div key={item.id} className="rounded-lg border p-4 space-y-2">
          <div className="flex flex-wrap items-center gap-2 justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{item.title}</span>
              <Badge variant={item.enabled ? "secondary" : "outline"}>
                {item.enabled ? t("settings.active") : t("settings.paused")}
              </Badge>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => beginEdit(item)}>
                <Pencil className="w-3 h-3 me-1" /> {t("settings.edit")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={remove.isPending}
                onClick={voidAsync(async () => {
                  const confirmed = await confirmAction({
                    title: t("settings.deleteThisScheduledMessage"),
                    description: t("settings.theMessageAndIts"),
                    confirmText: t("settings.delete"),
                    tone: "destructive",
                  });
                  if (confirmed) remove.mutate(item.id);
                })}
                aria-label={t("settings.deleteTitle", { title: item.title })}
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
          </div>
          <p className="text-sm whitespace-pre-wrap break-words">{item.message}</p>
          <p className="text-xs text-muted-foreground">
            {formatDays(item.weeklyTimes)} · {item.timezone}
          </p>
          <p className="text-xs text-muted-foreground">
            {t("settings.groups")}{" "}
            {item.recipientIds
              .map((id) => recipients.find((r) => r.id === id)?.name || t("settings.removedGroup"))
              .join(", ")}
          </p>
          {(item.startDate || item.endDate) && (
            <p className="text-xs text-muted-foreground">
              {tNode("settings.dateRange", {
                startDate: item.startDate || t("settings.any"),
                endDate: item.endDate || t("settings.ongoing"),
              })}
            </p>
          )}
        </div>
      ))}
    </CardContent>
  );
  return (
    <div className="space-y-6 max-w-5xl" data-testid="scheduled-whatsapp-messages-settings">
      <ScheduledMessagesHeading beginNew={beginNew} />

      {whatsappSettings && (!whatsappSettings.enabled || !whatsappSettings.hasCredentials) && (
        <Card>
          <CardContent className="py-4 text-sm text-muted-foreground">{t("settings.automaticMessages")}</CardContent>
        </Card>
      )}

      {!groups.length && !editorOpen && (
        <Card>
          <CardContent className="py-4 text-sm text-muted-foreground">{t("settings.noWhatsappGroups")}</CardContent>
        </Card>
      )}

      {editorOpen && (
        <Card>
          <CardHeader>
            <CardTitle>{editingId ? t("settings.editScheduledMessage") : t("settings.createScheduled")}</CardTitle>
            <CardDescription>{t("settings.messagesChangesSaved")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="wa-message-title">{t("settings.scheduleName")}</Label>
              <Input
                id="wa-message-title"
                maxLength={120}
                placeholder={t("settings.dailyStaffReminder")}
                value={form.title}
                onChange={(e) => setField("title", e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="wa-message-body">{t("settings.whatsappMessage")}</Label>
              <Textarea
                id="wa-message-body"
                rows={5}
                maxLength={4000}
                placeholder={t("settings.typeMessageExactly")}
                value={form.message}
                onChange={(e) => setField("message", e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                {tNode("settings.n4000CharactersEdit", { count: form.message.length })}
              </p>
            </div>

            <div className="space-y-3">
              <h3 className="font-medium flex gap-2 items-center">
                <Clock className="w-4 h-4" /> {t("settings.daysSendTimes")}
              </h3>
              <p className="text-sm text-muted-foreground">{t("settings.switchDayOffSkip")}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {days.map((day) => (
                  <DayTimeRow
                    key={day}
                    day={weekdayName(day)}
                    dayKey={String(day)}
                    times={form.weeklyTimes}
                    setForm={setForm}
                  />
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="wa-timezone">{t("settings.timezone")}</Label>
                <Input
                  id="wa-timezone"
                  placeholder="Asia/Beirut"
                  value={form.timezone}
                  onChange={(e) => setField("timezone", e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="wa-start-date">{t("settings.startDateOptional")}</Label>
                <Input
                  id="wa-start-date"
                  type="date"
                  value={form.startDate || ""}
                  onChange={(e) => setField("startDate", e.target.value || null)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="wa-end-date">{t("settings.endDateOptional")}</Label>
                <Input
                  id="wa-end-date"
                  type="date"
                  value={form.endDate || ""}
                  onChange={(e) => setField("endDate", e.target.value || null)}
                />
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="font-medium">{t("settings.sendWhatsappGroups")}</h3>
              <p className="text-sm text-muted-foreground">{t("settings.searchSavedGroups")}</p>
              <ScheduledWhatsAppGroupPicker
                key={String(companyId ?? "no-company")}
                recipients={recipients}
                selectedIds={form.recipientIds}
                onChange={(ids) => setField("recipientIds", ids)}
              />
            </div>

            <SettingSwitchRow
              id="wa-schedule-enabled"
              label={t("settings.automaticSending")}
              className="border rounded-lg p-3"
              checked={form.enabled}
              onCheckedChange={(value) => setField("enabled", value)}
            >
              {t("settings.switchOffPauseEntire")}
            </SettingSwitchRow>
            <div className="flex flex-wrap gap-2">
              <Button disabled={save.isPending} onClick={submit}>
                {save.isPending ? t("settings.savingLabel") : t("settings.saveSchedule")}
              </Button>
              <Button variant="outline" onClick={() => setEditorOpen(false)}>
                {t("settings.cancel")}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CalendarClock className="w-5 h-5" /> {t("settings.scheduledMessages")}
          </CardTitle>
          <CardDescription>{t("settings.separateMessages")}</CardDescription>
        </CardHeader>
        {renderLoadingState()}
      </Card>

      <DeliveryHistoryCard {...{ history }} />
    </div>
  );
}
