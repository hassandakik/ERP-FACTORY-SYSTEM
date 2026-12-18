export type BalePrefix = "HMD" | "H&M";

export function balePrefix(name?: string | null, setting?: unknown): BalePrefix {
  if (setting === "HMD" || setting === "H&M") return setting;
  return /^german\s+goods\b/i.test(name?.trim() ?? "") ? "H&M" : "HMD";
}

const grades = [
  ["#1", "11"], ["#2", "12"], ["#3", "13"], ["#4", "14"], ["CREAM", "10"], ["Garbage", "16"],
] as const;

export function baleGrades(prefix: BalePrefix) {
  return grades.map(([value, number]) => ({ value, prefix: prefix + number }));
}

export const allBaleGrades = [...baleGrades("HMD"), ...baleGrades("H&M")];
export const gradedPrefixes = allBaleGrades.map(({ prefix }) => prefix);
export const generatedPrefixes = [...gradedPrefixes, "HMD00", "H&M00"];

export function inferBaleGrade(code?: string | null) {
  return allBaleGrades.find(({ prefix }) => code?.startsWith(prefix))?.value ?? null;
}
