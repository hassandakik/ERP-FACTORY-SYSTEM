export function summaryFormula(table: string, group?: number) {
  return (
    "ROUND(SUMIFS(" +
    table +
    "[Balance USD]," +
    table +
    '[Include],"Yes",' +
    table +
    '[Account],"<>"' +
    (group === undefined ? "" : "," + table + "[Group ID]," + group) +
    "),2)"
  );
}
