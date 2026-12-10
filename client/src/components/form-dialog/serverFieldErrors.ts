import type { FieldPath, FieldValues, UseFormReturn } from "react-hook-form";

/** One field-level refusal from the server, keyed by the request body path ("name", "lines.0.qty"). */
export interface ServerFieldError {
  field: string;
  message: string;
}

interface ErrorWithFields {
  status?: unknown;
  errors?: unknown;
  field?: unknown;
  message?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

/**
 * The field errors carried by a refused write. `apiRequest` keeps the
 * `errors` array of validateRequest's 400/422 body ({ location, path, message })
 * and a route's single `field`. Only body fields are returned: a bad URL
 * parameter or query is not something the user can fix in the form.
 */
export function serverFieldErrors(error: unknown): ServerFieldError[] {
  if (!isRecord(error)) return [];
  const { status, errors, field, message } = error as ErrorWithFields;
  if (status !== 400 && status !== 422) return [];
  const out: ServerFieldError[] = [];
  if (Array.isArray(errors)) {
    for (const issue of errors) {
      if (!isRecord(issue)) continue;
      const location = issue.location;
      if (location !== undefined && location !== "body") continue;
      const path = Array.isArray(issue.path) ? issue.path.join(".") : issue.path;
      if (typeof path !== "string" || !path || typeof issue.message !== "string") continue;
      out.push({ field: path, message: issue.message });
    }
  }
  if (typeof field === "string" && field && typeof message === "string" && message) {
    out.push({ field, message });
  }
  return out;
}

function hasField(values: unknown, path: string): boolean {
  let current: unknown = values;
  for (const segment of path.split(".")) {
    if (!isRecord(current) || !(segment in current)) return false;
    current = current[segment];
  }
  return true;
}

/**
 * Puts the server's field errors on the matching form fields. `fieldMap`
 * renames server paths that differ from the form's field names. Returns the
 * errors that matched no field, so the caller can show them as a form-level
 * message.
 */
export function applyServerFieldErrors<T extends FieldValues>(
  form: Pick<UseFormReturn<T>, "getValues" | "setError">,
  error: unknown,
  fieldMap: Readonly<Record<string, string>> = {}
): { applied: number; unmatched: ServerFieldError[] } {
  const values = form.getValues();
  let applied = 0;
  const unmatched: ServerFieldError[] = [];
  let focused = false;
  for (const issue of serverFieldErrors(error)) {
    const name = fieldMap[issue.field] ?? issue.field;
    if (!hasField(values, name)) {
      unmatched.push(issue);
      continue;
    }
    form.setError(name as FieldPath<T>, { type: "server", message: issue.message }, { shouldFocus: !focused });
    focused = true;
    applied += 1;
  }
  return { applied, unmatched };
}
