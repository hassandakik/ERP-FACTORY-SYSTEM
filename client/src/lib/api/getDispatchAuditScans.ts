export async function getDispatchAuditScans(batchId: number | null) {
  const res = await fetch(`/api/factory/dispatch-batches/${batchId}/audit`, { credentials: "include" });
  if (!res.ok) return [];
  return res.json();
}
