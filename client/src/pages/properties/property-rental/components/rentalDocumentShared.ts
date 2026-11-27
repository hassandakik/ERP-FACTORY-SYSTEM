export type RentalDocument = {
  id: number;
  displayName: string;
  originalName: string;
  fileType: string;
  sizeBytes: number;
  updatedAt: string;
};
export type DocumentList = { documents: RentalDocument[]; canEdit: boolean; canDelete: boolean };
export type DocumentPreview = { url: string; doc: RentalDocument };

export const accept =
  ".pdf,.jpg,.jpeg,.png,.gif,.webp,.tif,.tiff,.heic,.heif,.bmp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv,.zip";
export const previewTypes = new Set(["application/pdf", "image/jpeg", "image/png", "image/gif", "image/webp"]);

export async function checkedFetch(url: string, init?: RequestInit) {
  const response = await fetch(url, { ...init, credentials: "include" });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.message || `Document request failed (${response.status})`);
  }
  return response;
}
