/** Repayments of one advance to a factory worker; none when they could not be read. */
export async function getAdvanceRepayments(advanceId: number) {
  const res = await fetch(`/api/factory/advances/${advanceId}/repayments`, { credentials: "include" });
  if (!res.ok) return [];
  return res.json();
}
