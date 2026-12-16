// Extracted from ./useFactorySettingsMaintenanceTools.ts
export const uploadBaleProducts = async (file: File) => {
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch("/api/factory/bale-products/import-excel", {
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
