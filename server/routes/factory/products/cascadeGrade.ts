export const GRADE_TO_PREFIX: Record<string, string> = {
  CREAM: "HMD10",
  "#1": "HMD11",
  "#2": "HMD12",
  "#3": "HMD13",
  "#4": "HMD14",
  Garbage: "HMD16",
};

export function inferGradeFromArticleCode(articleCode: string | null | undefined): string | null {
  if (!articleCode) return null;
  const match = Object.entries(GRADE_TO_PREFIX).find(([, prefix]) => articleCode.startsWith(prefix));
  return match?.[0] ?? null;
}
