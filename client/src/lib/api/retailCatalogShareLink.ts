/**
 * Creates the read-only Online Retail catalog link. It keeps the exact request
 * the Share catalog dialog used inline (plain `fetch`, no cache, the
 * X-Share-Catalog company header); moving it onto the shared pipeline is a
 * separate change because that pipeline adds its own company headers.
 */

/** The signed catalog token for `companyId`; rejects with a bare Error when it cannot be created (the dialog shows its own message). */
export async function fetchRetailCatalogShareToken(companyId: number): Promise<string> {
  const response = await fetch("/api/retail/products?shareCatalog=1", {
    cache: "no-store",
    headers: { "X-Share-Catalog": String(companyId) },
  });
  if (!response.ok) throw new Error();
  const { token } = (await response.json()) as { token?: unknown };
  if (typeof token !== "string" || !token.startsWith(companyId + ".")) throw new Error();
  return token;
}
