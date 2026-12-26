import { weekdayName } from "@/lib/format/dates";
import { settingsWhatsappText } from "@/i18n/catalog/settings-whatsapp";
// Extracted from ./StockReportSection.tsx

export interface Company {
  id: number;
  name: string;
}

export interface Recipient {
  id: number;
  chatId: string;
  name: string;
  isGroup: boolean;
  active: boolean;
}

export interface StockSettings {
  companyId: number | null;
  recipientId: number | null;
  autoSend: boolean;
  enabled: boolean;
  frequency: string;
  sendHour: number;
  sendDayOfWeek: number;
  lastSentAt: string | null;
}

/** Weekday choices, "0" = Sunday; the label follows the interface language. */
export const DAYS = [0, 1, 2, 3, 4, 5, 6].map((day) => ({
  value: String(day),
  get label() {
    return weekdayName(day);
  },
}));

export function formatHour(h: number): string {
  if (h === 0) return "12:00 AM";
  if (h < 12) return `${h}:00 AM`;
  if (h === 12) return "12:00 PM";
  return `${h - 12}:00 PM`;
}

export function scheduleLabel(cfg: StockSettings | undefined): string {
  if (!cfg?.autoSend) return "";
  const time = formatHour(cfg.sendHour ?? 18);
  if (cfg.frequency === "daily") return settingsWhatsappText("settings-whatsapp.dailyAtEst", { time: String(time) });
  if (cfg.frequency === "monthly")
    return settingsWhatsappText("settings-whatsapp.monthly1stAtEst", { time: String(time) });
  if (cfg.frequency === "weekly") {
    const day = weekdayName(cfg.sendDayOfWeek ?? 1);
    return settingsWhatsappText("settings-whatsapp.everyAtEst", { day: String(day), time: String(time) });
  }
  return settingsWhatsappText("settings-whatsapp.autoSendOn");
}
