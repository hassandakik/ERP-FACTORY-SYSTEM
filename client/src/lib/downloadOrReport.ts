import type { useToast } from "@/hooks/use-toast";
import { errorToast } from "@/lib/errorToast";
import { downloadFromUrl } from "@/lib/exportFile";

/**
 * Downloads a file the server makes, or says why it could not: `failure.title` with the
 * server's reason under it, or `failure.fallback` when there is none.
 */
export async function downloadOrReport(
  url: string,
  fileName: string,
  toast: ReturnType<typeof useToast>["toast"],
  failure: { title: string; fallback: string }
) {
  try {
    await downloadFromUrl(url, { fileName });
  } catch (error) {
    toast(errorToast(failure.title, error instanceof Error ? error.message : failure.fallback));
  }
}
