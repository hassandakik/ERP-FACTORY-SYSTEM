import { erpEndpoints } from "@/lib/api/erpEndpoints";
export const uploadBaleProducts = async (file: File) => {
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch(erpEndpoints.importBaleProducts, {
    method: "POST",
    body: formData,
    credentials: "include",
  });
  if (!res.ok) {
    const error = await res.json();
    throw new Error(error.message || "Upload failed");
  }
  return res.json();
};
