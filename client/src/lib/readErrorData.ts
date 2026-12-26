import { shellText } from "@/i18n/catalog/shell";

/**
 * The error body of a failed response as an object. A body that is not JSON
 * (for example a Render/proxy 502 HTML page) becomes a clean status message
 * instead of raw markup in a toast; a JSON body that is not an object (null, a
 * bare string or number) carries no error fields.
 */
export async function readErrorData(res: Response) {
  const text = await res.text();
  let errorData;
  try {
    errorData = JSON.parse(text);
  } catch {
    const isHtml = text.trimStart().startsWith("<");
    const fallback = isHtml
      ? shellText("shell.serverErrorTryAgain", {
          status: `${res.status}${res.statusText ? ` – ${res.statusText}` : ""}`,
        })
      : text || res.statusText;
    return { message: fallback };
  }
  if (!errorData || typeof errorData !== "object")
    return {
      message: res.statusText || shellText("shell.requestFailedStatus", { status: String(res.status) }),
    };
  return errorData;
}
