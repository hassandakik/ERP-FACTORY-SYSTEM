import { API } from "@/lib/api/endpoints";

/** Preserve multipart encoding so the browser supplies the upload boundary. */
export async function parsePurchaseOrderUpload(formData: FormData) {
  const res = await fetch(API.poImport.parse.path, { method: "POST", body: formData });
  if (!res.ok) {
    const error = await res.json();
    throw new Error(error.message || "Failed to parse file");
  }
  return await res.json();
}
