/**
 * Share-link request for the Online Retail catalog (client/src/pages/retail/ShareRetailCatalog.tsx).
 * It keeps the exact request the dialog made inline: a no-store GET with the
 * session cookie and the `X-Share-Catalog` company header the server checks
 * against the active company. Moving it onto the shared `apiGet` pipeline is a
 * separate change because that pipeline adds its own headers.
 */
import { API } from "./endpoints";

/** A share token for the company's catalog, or null when the server refuses or answers with another company. */
export async function requestRetailCatalogShareToken(companyId: number): Promise<string | null> {
  const response = await fetch(`${API.retail.products.path}?shareCatalog=1`, {
    cache: "no-store",
    headers: { "X-Share-Catalog": String(companyId) },
  });
  if (!response.ok) return null;
  const { token } = (await response.json()) as { token?: unknown };
  return typeof token === "string" && token.startsWith(companyId + ".") ? token : null;
}
