/** Response bodies and headers kept for saved ordinary-page reads. */
const MAX_BODY = 2 * 1024 * 1024;
export const REPLAY_HEADERS = [
  "content-type",
  "x-total-count",
  "x-total-pages",
  "x-page-size",
  "x-page",
  "x-has-more",
  "x-erp-offline-dataset-revision",
  "content-language",
];
const SECRET_FIELD =
  /^(?:password(?:hash|salt)?|hashedpassword|passwd|secret(?:key)?|token|apikey|accesskey|privatekey|signingkey|accesstoken|refreshtoken|authtoken|csrftoken|sessionid|sessiontoken|authorization|credentials|cookie|setcookie|clientsecret|webhooksecret|encryptionkey|connectionstring|databaseurl|otp|mfasecret|twofactorsecret)$/i;

function containsSecret(value: unknown): boolean {
  const stack = [value];
  while (stack.length) {
    const next = stack.pop();
    if (!next || typeof next !== "object") continue;
    for (const [key, child] of Object.entries(next)) {
      if (SECRET_FIELD.test(key.replace(/[-_]/g, ""))) return true;
      if (child && typeof child === "object") stack.push(child);
    }
  }
  return false;
}

export async function readBoundedBody(response: Response): Promise<string | null> {
  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > MAX_BODY) return null;
  const reader = response.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let size = 0,
    body = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) {
        void reader.cancel().catch(() => undefined);
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
    return body;
  } finally {
    reader.releaseLock();
  }
}

export const isSafeBody = (parsed: unknown): boolean =>
  !!parsed &&
  typeof parsed === "object" &&
  !containsSecret(parsed) &&
  !("offline" in parsed && parsed.offline === true);

/** The response headers a saved page replays, as captured. */
export function replayHeaders(response: Response): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const name of REPLAY_HEADERS) {
    const value = response.headers.get(name);
    if (value !== null) headers[name] = value;
  }
  return headers;
}
