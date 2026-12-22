import { API } from "./endpoints";

/** Uploads a purchase-order workbook and returns its preview; throws the server's reason when it is refused. */
export async function parsePurchaseOrderFile(formData: FormData) {
  const res = await fetch(API.poImport.parse.path, { method: "POST", body: formData });
  if (!res.ok) {
    const error = await res.json();
    throw new Error(error.message || "Failed to parse file");
  }
  return await res.json();
}
