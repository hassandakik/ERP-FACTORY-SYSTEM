/** Accessible names for the Bale Relabeling upload input and A4 design picker, kept with their props. */
import { EXCEL_FILE_INPUT } from "../shared/proformaA11y";

export const RELABEL_FILE_INPUT = { ...EXCEL_FILE_INPUT, accept: ".xlsx,.csv", "data-testid": "input-file-upload" };
export const DESIGN_COLOR_TRIGGER = { className: "w-full sm:max-w-xs", "aria-label": "A4 Label Design" };
