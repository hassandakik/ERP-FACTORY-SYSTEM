import { getLabelBannerImageUrl } from "./labelHtmlHelpers";
import { panelsText } from "@/i18n/catalog/panels";

const BANNER_EXTENSIONS: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Read the full-resolution uploaded banner, never the small preview thumbnail. */
export async function fetchLabelBannerImage(
  slug: string,
  lastModified?: number | null
): Promise<{ blob: Blob; filename: string }> {
  const response = await fetch(getLabelBannerImageUrl(slug, lastModified) + "&download=1", {
    credentials: "include",
    cache: "no-store",
  });
  if (!response.ok) throw new Error(panelsText("panels.imageUnavailable", { status: response.status }));
  const blob = await response.blob();
  const extension = BANNER_EXTENSIONS[blob.type];
  if (!extension || !blob.size) throw new Error("The server did not return a valid banner image.");
  return { blob, filename: `hmd-${slug}.${extension}` };
}
