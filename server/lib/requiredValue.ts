/**
 * The shared checks for a required id or text inside services. Each service
 * keeps its own error: pass how to build it from the message.
 *
 *   const positiveId = positiveIdCheck((message) => new SaleError(message));
 *   const saleId = positiveId(input.saleId, "saleId");
 */
type BuildError = (message: string) => Error;
type IdCheck = (value: unknown, field: string) => number;

/** A positive whole number, also accepted as text such as "12". */
export function positiveIdCheck(buildError: BuildError): IdCheck {
  return (value, field) => {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) throw buildError(`${field} must be a positive integer`);
    return id;
  };
}

/** A positive whole number that must already be a number; "12" is refused. */
export function positiveNumberIdCheck(buildError: BuildError): IdCheck {
  return (value, field) => {
    if (typeof value !== "number" || !Number.isInteger(value) || value <= 0)
      throw buildError(`${field} must be a positive integer`);
    return value;
  };
}

/** Trimmed text that is not empty; numbers and other values are turned into text first. */
export function requiredTextCheck(buildError: BuildError): (value: unknown, field: string) => string {
  return (value, field) => {
    const text = String(value ?? "").trim();
    if (!text) throw buildError(`${field} is required`);
    return text;
  };
}

/** Trimmed text of at most `maxLength` characters; anything that is not text counts as missing. */
export function limitedTextCheck(buildError: BuildError): (value: unknown, field: string, maxLength: number) => string {
  return (value, field, maxLength) => {
    const text = typeof value === "string" ? value.trim() : "";
    if (!text) throw buildError(`${field} is required`);
    if (text.length > maxLength) throw buildError(`${field} must be at most ${maxLength} characters`);
    return text;
  };
}
