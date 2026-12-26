import { z } from "zod";
import { formDialogText } from "@/i18n/catalog/form-dialog";

/**
 * Field schemas for dialog forms. Messages are fixed English sentences listed
 * in i18n/formDialogTranslations.ts, so the interface translator shows them in
 * Arabic and French. Numbers stay strings (as typed into NumericInput) so
 * amounts are never turned into floats on the way to the server.
 */
export const FORM_MESSAGES = {
  get required() {
    return formDialogText("form-dialog.thisFieldIsRequired");
  },
  get number() {
    return formDialogText("form-dialog.enterANumber");
  },
  get wholeNumber() {
    return formDialogText("form-dialog.enterAWholeNumber");
  },
  get positive() {
    return formDialogText("form-dialog.enterANumberGreater");
  },
  get nonNegative() {
    return formDialogText("form-dialog.enterZeroOrA");
  },
  get select() {
    return formDialogText("form-dialog.selectAnOption");
  },
  get unchanged() {
    return formDialogText("form-dialog.enterADifferentValue");
  },
  get invalidForm() {
    return formDialogText("form-dialog.checkTheHighlightedFields");
  },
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
