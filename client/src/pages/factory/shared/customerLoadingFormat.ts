import { interfaceLocale } from "@/lib/format/formatSettings";
import { formatNumber as formatNumberInLanguage } from "@/lib/format/numbers";
import { factorySetupText } from "@/i18n/catalog/factory-setup";
export function formatNumber(value: number, maximumFractionDigits = 0) {
  return formatNumberInLanguage(value || 0, { maximumFractionDigits });
}

export function formatMoney(value: number | string | null) {
  const amount = Number(value ?? 0);
  if (!Number.isFinite(amount)) return "—";
  return formatNumberInLanguage(amount, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

export function formatDate(value: string | null) {
  if (!value) return factorySetupText("factory-setup.never");
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(interfaceLocale(), { year: "numeric", month: "short", day: "2-digit" }).format(date);
}

export function formatDateTime(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(interfaceLocale(), {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
