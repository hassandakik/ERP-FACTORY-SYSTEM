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
        title="Send or schedule this Properties account statement on WhatsApp"
      >
        <MessageCircle className="h-4 w-4 text-success-soft-foreground" />
        {!compact && <span className="ms-2">WhatsApp</span>}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageCircle className="w-5 h-5 text-success-soft-foreground" />
              WhatsApp Account Statements
            </DialogTitle>
            <DialogDescription>
              {accountName} · Send the selected ledger period now, or automatically deliver a PDF on a schedule.
            </DialogDescription>
          </DialogHeader>

          {settingsError && (
            <p className="text-sm text-destructive">
              {settingsError instanceof Error ? settingsError.message : "Unable to load account settings"}
            </p>
          )}

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Send to a WhatsApp group or person</Label>
              <div className="flex gap-2 flex-wrap">
                {(["all", "group", "person"] as const).map((item) => (
                  <Button
                    key={item}
                    type="button"
                    size="sm"
                    variant={filter === item ? "default" : "outline"}
                    onClick={() => setFilter(item)}
                  >
                    {item === "all" ? "All chats" : item === "group" ? "Groups" : "People"}
                  </Button>
                ))}
              </div>
              <SearchField value={search} onValueChange={setSearch} placeholder="Search connected WhatsApp chats" />
              <div className="max-h-36 overflow-y-auto rounded-md border">
                {chatsLoading && <p className="p-3 text-xs text-muted-foreground">Loading connected chats…</p>}
                {!chatsLoading && displayedChats.length === 0 && (
                  <p className="p-3 text-xs text-muted-foreground">No matching chats. Enter a phone number below.</p>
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
                        {chat.id.endsWith("@g.us") ? "Group" : "Person"}
                      </span>
                    </span>
                    {draft.chatId === chat.id && <Check className="h-4 w-4 text-success-soft-foreground shrink-0" />}
                  </button>
                ))}
              </div>
              <Label htmlFor="properties-wa-phone">Or add a person's phone number (including country code)</Label>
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
                Selected: {recipientLabel}. Group chats must be available to your connected WhatsApp instance.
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
                  <CalendarClock className="w-4 h-4" /> Send automatically on a schedule
                </Label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="properties-wa-frequency">Frequency</Label>
                  <Select
                    value={draft.frequency}
                    onValueChange={(value) => setField("frequency", value as PropertiesWaSettings["frequency"])}
                  >
                    <SelectTrigger id="properties-wa-frequency">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="daily">Every day</SelectItem>
                      <SelectItem value="weekly">Every week</SelectItem>
                      <SelectItem value="monthly">Every month</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="properties-wa-send-time">Send time</Label>
                  <Input
                    id="properties-wa-send-time"
                    type="time"
                    value={draft.sendTime}
                    onChange={(event) => setField("sendTime", event.target.value)}
                  />
                </div>
                {draft.frequency === "weekly" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="properties-wa-day-of-week">Day of week</Label>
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
                    <Label htmlFor="properties-wa-day-of-month">Day of month</Label>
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
                  <Label htmlFor="properties-wa-period">PDF statement period</Label>
                  <Select
                    value={draft.periodMode}
                    onValueChange={(value) => setField("periodMode", value as PropertiesWaSettings["periodMode"])}
                  >
                    <SelectTrigger id="properties-wa-period">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="previous_month">Previous full month</SelectItem>
                      <SelectItem value="current_month">Current month to date</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <TimeZoneField value={draft.timezone} onChange={(value) => setField("timezone", value)} />
              </div>
              <p className="text-xs text-muted-foreground">
                Automatic sends are off until enabled and saved. A scheduled PDF is sent at most once per account per
                day.
              </p>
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
  return (
    <div className="space-y-1.5 col-span-2">
      <Label htmlFor="properties-wa-timezone">Time zone</Label>
      <Input
        id="properties-wa-timezone"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Asia/Beirut"
      />
    </div>
  );
}
