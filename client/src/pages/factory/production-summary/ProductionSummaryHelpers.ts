// Extracted from ./ProductionSummary.tsx

export interface RawStockRow {
  id: number;
  containerNumber?: string;
  supplierName?: string;
  supplierId?: number | null;
  sourceType?: string;
  categoryId?: number | null;
  receivedKg: string;
  usedKg: string;
  remainingKg: string;
  costPerKg: string;
}

export function getToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function getWeekStart(): Date {
  const today = getToday();
  const day = today.getDay();
  const diff = day === 0 ? 6 : day - 1;
  const monday = new Date(today);
  monday.setDate(today.getDate() - diff);
  return monday;
}

export function getMonthStart(): Date {
  const today = getToday();
  return new Date(today.getFullYear(), today.getMonth(), 1);
}

export interface ProductionBaleRow {
  bale: { createdAt: string; weightKg: string | null };
}

export function filterBalesByDate(bales: ProductionBaleRow[], startDate: Date) {
  return bales.filter((row) => {
    const created = new Date(row.bale.createdAt);
    return created >= startDate;
  });
}
