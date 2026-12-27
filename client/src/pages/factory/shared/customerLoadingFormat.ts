import { formatDate as formatUserDate, formatDateTime as formatUserDateTime, parseDateValue } from "@/lib/format/dates";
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
  return formatUserDate(parseDateValue(value), { placeholder: "—" });
}

export function formatDateTime(value: string | null) {
  return formatUserDateTime(parseDateValue(value), { placeholder: "—" });
}
