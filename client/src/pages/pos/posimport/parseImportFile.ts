// Extracted from ./usePosImportState.ts
export const parseImportFile = async (formData: FormData) => {
  const res = await fetch("/api/pos-import/parse", {
    method: "POST",
    body: formData,
  });
  if (!res.ok) {
    const error = await res.json();
    throw new Error(error.message || "Failed to parse file");
  }
  return await res.json();
};
