import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { SearchField } from "@/components/ui/search-field";
import { CalendarClock, Check, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { usePropertiesWhatsAppStatementState, type PropertiesWaSettings } from "./usePropertiesWhatsAppStatementState";
import { PropertiesWhatsAppSendHistory } from "./PropertiesWhatsAppSendHistory";
import { PropertiesWhatsAppStatementFooter } from "./PropertiesWhatsAppStatementFooter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function PropertiesWhatsAppStatement({
  accountId,
  accountName,
  fromDate,
  toDate,
  compact = false,
}: {
  accountId: number;
  accountName: string;
  fromDate?: string | null;
  toDate?: string | null;
  compact?: boolean;
}) {
  const { t, tNode } = useModuleTranslation(accountsCatalog);
  const statementState = usePropertiesWhatsAppStatementState(accountId, fromDate, toDate);
  const {
    open,
    setOpen,
    draft,
    setDraft,
    filter,
    setFilter,
    search,
    setSearch,
    newPhone,
    setNewPhone,
    settingsLoading,
    settingsError,
    chats,
    chatsLoading,
    history,
    displayedChats,
    saveMutation,
    sendMutation,
  } = statementState;
  const busy = settingsLoading || saveMutation.isPending || sendMutation.isPending;
  const recipient = chats.find((chat) => chat.id === draft.chatId);
  const recipientLabel = recipient?.name || draft.chatId || "No recipient selected";
  const setField = <K extends keyof PropertiesWaSettings>(key: K, value: PropertiesWaSettings[K]) =>
    setDraft((prev) => ({ ...prev, [key]: value }));

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => {
          setOpen(true);
          setSearch("");
        }}
        data-testid="properties-account-whatsapp-statement"
        title={t("accounts.sendSchedule")}
      >
        <MessageCircle className="h-4 w-4 text-success-soft-foreground" />
        {!compact && <span className="ms-2">{t("accounts.whatsapp")}</span>}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageCircle className="w-5 h-5 text-success-soft-foreground" />
              {t("accounts.whatsappAccount")}
            </DialogTitle>
            <DialogDescription>{tNode("accounts.sendSelectedLedger", { accountName })}</DialogDescription>
          </DialogHeader>

          {settingsError && (
            <p className="text-sm text-destructive">
              {settingsError instanceof Error ? settingsError.message : t("accounts.unableLoadAccount")}
              <ErrorHelpButton />
            </p>
          )}

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>{t("accounts.sendWhatsappGroup")}</Label>
              <div className="flex gap-2 flex-wrap">
                {(["all", "group", "person"] as const).map((item) => (
                  <Button
                    key={item}
                    type="button"
                    size="sm"
                    variant={filter === item ? "default" : "outline"}
                    onClick={() => setFilter(item)}
                  >
                    {item === "all"
                      ? t("accounts.allChats")
                      : item === "group"
                        ? t("accounts.groups")
                        : t("accounts.people")}
                  </Button>
                ))}
              </div>
              <SearchField value={search} onValueChange={setSearch} placeholder={t("accounts.searchConnected")} />
              <div className="max-h-36 overflow-y-auto rounded-md border">
                {chatsLoading && <p className="p-3 text-xs text-muted-foreground">{t("accounts.loadingConnected")}</p>}
                {!chatsLoading && displayedChats.length === 0 && (
                  <p className="p-3 text-xs text-muted-foreground">{t("accounts.noMatchingChatsEnter")}</p>
                )}
                {displayedChats.map((chat) => (
                  <button
                    key={chat.id}
                    type="button"
                    onClick={() => {
                      setField("chatId", chat.id);
                      setNewPhone("");
                    }}
                    className={`flex w-full items-center justify-between px-3 py-2 text-start text-sm hover:bg-muted ${draft.chatId === chat.id ? "bg-primary/10" : ""}`}
                  >
                    <span className="truncate">
                      {chat.name}
                      <span className="ms-2 text-xs text-muted-foreground">
                        {chat.id.endsWith("@g.us") ? t("accounts.groupLabel") : t("accounts.person")}
                      </span>
                    </span>
                    {draft.chatId === chat.id && <Check className="h-4 w-4 text-success-soft-foreground shrink-0" />}
                  </button>
                ))}
              </div>
              <Label htmlFor="properties-wa-phone">{t("accounts.addPersonsPhone")}</Label>
              <Input
                id="properties-wa-phone"
                value={newPhone}
                placeholder="e.g. +96170123456"
                onChange={(event) => {
                  setNewPhone(event.target.value);
                  setField("chatId", event.target.value);
                }}
              />
              <p className="text-xs text-muted-foreground">
                {tNode("accounts.selectedGroupChats", { recipientLabel })}
              </p>
            </div>

            <div className="rounded-lg border p-3 space-y-3">
              <div className="flex items-center gap-3">
                <Checkbox
                  id="properties-wa-auto"
                  checked={draft.enabled}
                  onCheckedChange={(value) => setField("enabled", value === true)}
                />
                <Label htmlFor="properties-wa-auto" className="flex items-center gap-2 cursor-pointer">
                  <CalendarClock className="w-4 h-4" /> {t("accounts.sendAutomatically")}
                </Label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="properties-wa-frequency">{t("accounts.frequency")}</Label>
                  <Select
                    value={draft.frequency}
                    onValueChange={(value) => setField("frequency", value as PropertiesWaSettings["frequency"])}
                  >
                    <SelectTrigger id="properties-wa-frequency">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="daily">{t("accounts.everyDay")}</SelectItem>
                      <SelectItem value="weekly">{t("accounts.everyWeek")}</SelectItem>
                      <SelectItem value="monthly">{t("accounts.everyMonth")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="properties-wa-send-time">{t("accounts.sendTime")}</Label>
                  <Input
                    id="properties-wa-send-time"
                    type="time"
                    value={draft.sendTime}
                    onChange={(event) => setField("sendTime", event.target.value)}
                  />
                </div>
                {draft.frequency === "weekly" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="properties-wa-day-of-week">{t("accounts.dayWeek")}</Label>
                    <Select
                      value={String(draft.dayOfWeek)}
                      onValueChange={(value) => setField("dayOfWeek", Number(value))}
                    >
                      <SelectTrigger id="properties-wa-day-of-week">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {days.map((day, index) => (
                          <SelectItem key={day} value={String(index)}>
                            {day}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                {draft.frequency === "monthly" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="properties-wa-day-of-month">{t("accounts.dayMonth")}</Label>
                    <Select
                      value={String(draft.dayOfMonth)}
                      onValueChange={(value) => setField("dayOfMonth", Number(value))}
                    >
                      <SelectTrigger id="properties-wa-day-of-month">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Array.from({ length: 28 }, (_, i) => i + 1).map((day) => (
                          <SelectItem key={day} value={String(day)}>
                            {day}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="properties-wa-period">{t("accounts.pdfStatementPeriod")}</Label>
                  <Select
                    value={draft.periodMode}
                    onValueChange={(value) => setField("periodMode", value as PropertiesWaSettings["periodMode"])}
                  >
                    <SelectTrigger id="properties-wa-period">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="previous_month">{t("accounts.previousFullMonth")}</SelectItem>
                      <SelectItem value="current_month">{t("accounts.currentMonthDate")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <TimeZoneField value={draft.timezone} onChange={(value) => setField("timezone", value)} />
              </div>
              <p className="text-xs text-muted-foreground">{t("accounts.automaticSendsOff")}</p>
            </div>

            <PropertiesWhatsAppSendHistory history={history} />
          </div>

          <PropertiesWhatsAppStatementFooter
            setOpen={setOpen}
            busy={busy}
            draft={draft}
            saveMutation={saveMutation}
            sendMutation={sendMutation}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

function TimeZoneField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useModuleTranslation(accountsCatalog);
  return (
    <div className="space-y-1.5 col-span-2">
      <Label htmlFor="properties-wa-timezone">{t("accounts.timeZone")}</Label>
      <Input
        id="properties-wa-timezone"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Asia/Beirut"
      />
    </div>
  );
}
