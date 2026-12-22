// Extracted from ./remote-keyboard-control-policy.ts

export type RemoteKeyboardKey =
  | "Backspace"
  | "Delete"
  | "Tab"
  | "Escape"
  | "Enter"
  | "ArrowUp"
  | "ArrowDown"
  | "ArrowLeft"
  | "ArrowRight"
  | "Home"
  | "End"
  | "Space";

export type RemoteEditableElement = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const SAFE_TEXT_INPUT_TYPES = new Set([
  "text",
  "search",
  "email",
  "tel",
  "url",
  "number",
  "date",
  "time",
  "datetime-local",
  "month",
  "week",
]);

const SENSITIVE_AUTOCOMPLETE = new Set([
  "current-password",
  "new-password",
  "one-time-code",
  "cc-name",
  "cc-number",
  "cc-exp",
  "cc-exp-month",
  "cc-exp-year",
  "cc-csc",
  "transaction-amount",
  "transaction-currency",
]);

// These descriptors are intrinsically sensitive. A "search" label must never
// override them, even when the field is explicitly marked editable.
const HARD_SENSITIVE_DESCRIPTOR = new RegExp(
  [
    "password",
    "passcode",
    "one[\\s_-]*time",
    "otp",
    "secret",
    "token",
    "api[\\s_-]*key",
    "credit[\\s_-]*card",
    "card[\\s_-]*number",
    "cvv",
    "cvc",
    "iban",
    "swift",
    "routing",
    "bank[\\s_-]*account",
    "account[\\s_-]*number",
    "permission",
    "role",
    "payroll",
    "salary",
    "payment",
    "debit",
    "credit",
    "amount",
    "price",
    "cost",
    "exchange[\\s_-]*rate",
    "currency",
    "voucher",
    "transfer",
    "offload",
    "approval",
    "approve",
    "delete",
    "remove",
    "كلمة المرور",
    "دفع",
    "مبلغ",
    "حذف",
    "صلاحية",
    "mot de passe",
    "paiement",
    "montant",
    "supprimer",
    "autorisation",
  ].join("|"),
  "i"
);

// Entity words are common in harmless filters ("Customer name", "Supplier
// code", "Item description"). They are only sensitive when there is no clear
// filter intent and no explicit field annotation.
const BUSINESS_ENTITY_DESCRIPTOR = /\b(?:supplier|customer|employee|company)\b/i;

export const SAFE_FILTER_DESCRIPTOR = new RegExp(
  [
    "search",
    "filter",
    "find",
    "lookup",
    "query",
    "from date",
    "to date",
    "start date",
    "end date",
    "reference",
    "code",
    "name",
    "note",
    "description",
    "item",
    "rechercher",
    "filtrer",
    "chercher",
    "référence",
    "nom",
    "description",
    "بحث",
    "تصفية",
    "رمز",
    "اسم",
    "ملاحظات",
    "وصف",
  ].join("|"),
  "i"
);

export function elementDescriptor(element: RemoteEditableElement): string {
  const labelText = element.labels
    ? Array.from(element.labels)
        .map((label) => label.textContent ?? "")
        .join(" ")
    : "";
  return [
    element.id,
    element.getAttribute("name"),
    element.getAttribute("aria-label"),
    element.getAttribute("placeholder"),
    element.getAttribute("title"),
    element.getAttribute("data-testid"),
    labelText,
  ]
    .filter((value): value is string => typeof value === "string")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isExplicitlyEditable(element: HTMLElement): boolean {
  return element.getAttribute("data-remote-control-editable") === "true";
}

function isProtectedContainer(element: HTMLElement): boolean {
  return !!element.closest(
    "[data-remote-control-blocked='true'],[data-sensitive-action],[data-destructive],[data-screenfeed-ignore='true']"
  );
}

export function isSafeRemoteEditableElement(element: Element | null): element is RemoteEditableElement {
  if (!isSupportedField(element)) {
    return false;
  }
  const readOnly = (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) && element.readOnly;
  if (element.disabled || readOnly || isProtectedContainer(element)) return false;

  const descriptor = elementDescriptor(element);
  const explicit = isExplicitlyEditable(element);
  const filterLike = SAFE_FILTER_DESCRIPTOR.test(descriptor);
  if (HARD_SENSITIVE_DESCRIPTOR.test(descriptor)) return false;
  if (BUSINESS_ENTITY_DESCRIPTOR.test(descriptor) && !explicit && !filterLike) return false;

  const autocomplete = element.getAttribute("autocomplete")?.trim().toLowerCase() ?? "";
  if (SENSITIVE_AUTOCOMPLETE.has(autocomplete)) return false;

  if (element instanceof HTMLInputElement) {
    const type = element.type.toLowerCase();
    if (type === "password" || type === "hidden" || type === "file") return false;
    if (type === "checkbox" || type === "radio") return explicit;
    if (!SAFE_TEXT_INPUT_TYPES.has(type)) return false;
  }
  return allowsKeyboardInput(element, explicit, filterLike);
}

export function dispatchValueEvents(
  element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  inputType?: string,
  data?: string | null
): void {
  if (!(element instanceof HTMLSelectElement)) {
    try {
      element.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          cancelable: false,
          inputType: inputType ?? "insertText",
          data: data ?? null,
        })
      );
    } catch {
      element.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

export function applySelectKey(element: HTMLSelectElement, key: RemoteKeyboardKey): boolean {
  if (key !== "ArrowUp" && key !== "ArrowDown" && key !== "Home" && key !== "End") return false;
  const enabledOptions = Array.from(element.options).filter((option) => !option.disabled);
  if (enabledOptions.length === 0) return false;
  const current = Math.max(
    0,
    enabledOptions.findIndex((option) => option === element.selectedOptions[0])
  );
  const next =
    key === "Home"
      ? 0
      : key === "End"
        ? enabledOptions.length - 1
        : key === "ArrowUp"
          ? Math.max(0, current - 1)
          : Math.min(enabledOptions.length - 1, current + 1);
  element.value = enabledOptions[next].value;
  dispatchValueEvents(element);
  return true;
}

function allowsKeyboardInput(
  element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  explicit: boolean,
  filterLike: boolean
) {
  if (element instanceof HTMLSelectElement && !explicit && !filterLike) return false;

  // Fields inside forms stay fail-closed unless their descriptor clearly marks
  // them as filter/search UI or the page explicitly opts them in. This avoids
  // reopening write forms while removing the old blanket form exclusion.
  if (element.form && !explicit && !filterLike) return false;
  return explicit || filterLike || !element.form;
}

function isSupportedField(element: Element | null) {
  return (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement
  );
}
