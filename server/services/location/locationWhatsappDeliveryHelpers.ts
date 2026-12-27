export const LOCATION_WHATSAPP_PERMISSION = "exp_whatsapp_send";

export interface RetryDeliveryRow {
  id: string | number;
  company_id: number;
  location_id: number;
  status: string;
  include_cost: boolean;
  include_zero_stock: boolean;
  include_negative_stock: boolean;
  stock_group_id: number | null;
  stock_group_unassigned: boolean;
  category_id: number | null;
  scheduled_for: string | Date | null;
}

export function isoOrNull(value: unknown): string | null {
  if (!value) return null;
  const date = new Date(value as string | number | Date);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
