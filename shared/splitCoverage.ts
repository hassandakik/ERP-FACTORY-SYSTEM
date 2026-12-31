// Anchor every boundary to the original day so short months never shift later dates.
export function coverageEnd(start: string, months: number) {
  if (!Number.isInteger(months) || months < 1 || months > 120) throw new Error("Invalid coverage duration");
  const [year, month, day] = start.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const last = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  // If the anniversary day doesn't exist, include the entire short month.
  target.setUTCDate(Math.min(day - 1, last));
  return target.toISOString().slice(0, 10);
}

export function coverageDates(start: string, end: string, months: number) {
  if (coverageEnd(start, months) !== end) throw new Error("Coverage dates do not match duration");
  return Array.from({ length: months }, (_, i) => coverageEnd(start, i + 1));
}
