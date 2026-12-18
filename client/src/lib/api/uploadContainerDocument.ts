export async function uploadContainerDocument(containerId: string | undefined, docTypeId: number, file: File) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("docTypeId", String(docTypeId));
  const res = await fetch(`/api/factory/containers/${containerId}/documents`, {
    method: "POST",
    body: formData,
  });
  if (!res.ok) {
    const e = await res.json();
    throw new Error(e.message);
  }
  return res.json();
}
