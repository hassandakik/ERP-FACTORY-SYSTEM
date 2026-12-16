export interface MhdMatches {
  sourceCompanyId: number;
  // Source stock item → selected company → stock item. Absence means no match.
  items: Record<number, Record<number, number | "conflict">>;
}
