import { z } from "zod";

/**
 * Field schemas for dialog forms. Messages are fixed English sentences listed
 * in i18n/formDialogTranslations.ts, so the interface translator shows them in
 * Arabic and French. Numbers stay strings (as typed into NumericInput) so
 * amounts are never turned into floats on the way to the server.
 */
export const FORM_MESSAGES = {
  required: "This field is required.",
  number: "Enter a number.",
  wholeNumber: "Enter a whole number.",
  positive: "Enter a number greater than zero.",
  nonNegative: "Enter zero or a positive number.",
  select: "Select an option.",
  unchanged: "Enter a different value.",
  invalidForm: "Check the highlighted fields.",
} as const;

const NUMBER_TEXT = /^-?(\d+\.?\d*|\.\d+)$/;

/** A required, trimmed text field. */
export function requiredText(message: string = FORM_MESSAGES.required) {
  return z.string().trim().min(1, message);
}

/** An optional text field ("" when left empty), trimmed. */
export function optionalText() {
  return z.string().trim();
}

/** A required choice from a Select (its value is a string). */
export function requiredChoice(message: string = FORM_MESSAGES.select) {
  return z.string().min(1, message);
}

export interface NumberTextOptions {
  /** Empty is allowed (validated only when filled). */
  optional?: boolean;
  /** Must be > 0. */
  positive?: boolean;
  /** Must be >= 0. */
  nonNegative?: boolean;
  /** No decimals. */
  integer?: boolean;
}

/** A number typed as text ("12.5"), validated without parsing it into the submitted value. */
export function numberText(options: NumberTextOptions = {}) {
  return z
    .string()
    .trim()
    .superRefine((value, ctx) => {
      if (value === "") {
        if (!options.optional) ctx.addIssue({ code: "custom", message: FORM_MESSAGES.required });
        return;
      }
      if (!NUMBER_TEXT.test(value)) {
        ctx.addIssue({ code: "custom", message: FORM_MESSAGES.number });
        return;
      }
      if (options.integer && value.includes(".") && !/\.0*$/.test(value)) {
        ctx.addIssue({ code: "custom", message: FORM_MESSAGES.wholeNumber });
        return;
      }
      const number = Number(value);
      if (options.positive && !(number > 0)) ctx.addIssue({ code: "custom", message: FORM_MESSAGES.positive });
      else if (options.nonNegative && number < 0) ctx.addIssue({ code: "custom", message: FORM_MESSAGES.nonNegative });
    });
}
