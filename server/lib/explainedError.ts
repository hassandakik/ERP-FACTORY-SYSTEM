/**
 * Tells a refusal written for the user ("Bale B-1 is already on another
 * loading") from an internal failure (SQL text, a driver or network error).
 *
 * Many services refuse with a plain `throw new Error("...")`, which a route
 * answers as a 500. In production the text of a 500 is replaced by a generic
 * message (middleware/serverErrorRedaction.ts), so the reason never reached the
 * user. `getErrorMessage` remembers the text of an error that passes
 * this test, and the guard leaves that text alone. The status does not change: offline and
 * accounting clients read a 500 as "not decided yet".
 *
 * New code should throw HttpError, which needs none of this.
 */
const INTERNAL_TEXT =
  /failed query|\b(?:select|insert into|update|delete from)\b[^.]*\b(?:from|set|values|where)\b|\brelation "|\bcolumn "|constraint|syntax error|deadlock|timed? ?out|\bpool\b|connect(?:ion)? (?:terminated|refused|error|ended)|\bE[A-Z]{4,}\b|\bnull value\b|undefined|\bNaN\b|https?:\/\/|\w:?[\\/](?:home|app|usr|opt|var|tmp|server|src|dist)[\\/]|password|secret|credential|\btokens?\b|api[_ -]?key|DATABASE_|\benv(?:ironment)? variable/i;

/** One sentence that starts like one: not a code such as "ROW_CHANGED", and not a dump. */
const SENTENCE = /^["“']?[\p{Lu}\p{Lo}][^\n\r]{7,500}$/u;

function thrownByThisApp(stack: string | undefined): boolean {
  const frame = stack?.split("\n").find((line) => /^\s+at /.test(line));
  return Boolean(frame) && !/node_modules|\(?node:/.test(frame as string);
}

/** True when the message was written in this repository for a person to read. */
export function isExplainedError(error: unknown): error is Error {
  if (!(error instanceof Error) || error.constructor !== Error) return false;
  if ("code" in error || "errno" in error || error.cause !== undefined) return false;
  const message = error.message.trim();
  if (!SENTENCE.test(message) || !message.includes(" ") || INTERNAL_TEXT.test(message)) return false;
  return thrownByThisApp(error.stack);
}

/** Latest explained reasons. The reply guard only sees text, not the error it came from. */
const explainedTexts = new Set<string>();
const REMEMBERED = 500;

/** Marks a text written in this repository for the user, so the reply guard will let it through. */
export function writtenForUser(text: string): string {
  explainedTexts.delete(text);
  explainedTexts.add(text);
  const [oldest] = explainedTexts;
  if (explainedTexts.size > REMEMBERED && oldest !== undefined) explainedTexts.delete(oldest);
  return text;
}

/** The error's message; when it was written for the user, the reply guard will let it through. */
export function explainedMessage(error: Error): string {
  if (isExplainedError(error)) writtenForUser(error.message);
  return error.message;
}

export const isExplainedText = (text: unknown): boolean => typeof text === "string" && explainedTexts.has(text);
