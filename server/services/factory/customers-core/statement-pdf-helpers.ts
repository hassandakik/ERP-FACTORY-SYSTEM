export function statementPeriod(dateFromParam: string, dateToParam: string, fmtDate: (d: string) => string) {
  const periodParts: string[] = [];
  if (dateFromParam || dateToParam) {
    periodParts.push(
      `Period: ${dateFromParam ? fmtDate(dateFromParam) : "Start"} – ${dateToParam ? fmtDate(dateToParam) : "End"}`
    );
  }
  return periodParts;
}
