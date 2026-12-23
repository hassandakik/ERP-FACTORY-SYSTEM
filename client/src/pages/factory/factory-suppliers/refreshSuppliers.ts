import { factoryApiRequest } from "@/lib/factoryApi";
import { queryClient } from "@/lib/queryClient";
import { keyStartsWith } from "@/lib/queryClientInvalidation";
import { API } from "@/lib/api/endpoints";

/** Reload the directory balances as well as the statements: their keys only share a path prefix. */
export function refreshSuppliers(): void {
  void queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.suppliers.path) });
}

/** Send a change to an existing record, or refuse with the reason this role may not change it. */
export async function changeExisting(
  access: { allowed: boolean; reason?: string | null },
  method: string,
  url: string,
  data?: unknown
): Promise<Response> {
  if (!access.allowed) throw new Error(access.reason ?? "");
  return factoryApiRequest(method, url, data);
}
