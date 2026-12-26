import { panelsText } from "@/i18n/catalog/panels";
import { stockItemRequiredTextError } from "./stockItemEditPayload";

/** The first required text that is missing, said in the user's language, or null. */
export function missingStockItemText(code: string, name: string, uom: string): string | null {
  return stockItemRequiredTextError(code, name, uom, {
    code: panelsText("panels.codeIsRequired"),
    name: panelsText("panels.nameIsRequired"),
    uom: panelsText("panels.unitOfMeasureIs"),
  });
}
