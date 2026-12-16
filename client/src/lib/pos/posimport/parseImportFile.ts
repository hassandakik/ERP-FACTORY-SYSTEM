import { erpEndpoints } from "@/lib/api/erpEndpoints";
export const parseImportFile = async (formData: FormData) => {
  const res = await fetch(erpEndpoints.parsePosImport, {
    method: "POST",
    body: formData,
  });
  if (!res.ok) {
    const error = await res.json();
    throw new Error(error.message || "Failed to parse file");
  }
  return await res.json();
};
