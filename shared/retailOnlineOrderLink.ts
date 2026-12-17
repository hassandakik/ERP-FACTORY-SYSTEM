export const onlineOrderIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function onlineOrderPath(id: string, companyId: number) {
  return "/retail/inventory?" + new URLSearchParams({ onlineOrder: id, orderCompany: String(companyId) });
}

export function parseOnlineOrderLink(path: string, search: string) {
  if (path !== "/retail/inventory") return null;
  const params = new URLSearchParams(search);
  const id = params.get("onlineOrder") ?? "";
  const company = params.get("orderCompany") ?? "";
  if (!onlineOrderIdPattern.test(id) || !/^[1-9]\d{0,9}$/.test(company) || Number(company) > 2147483647) return null;
  return { id: id.toLowerCase(), companyId: Number(company) };
}
