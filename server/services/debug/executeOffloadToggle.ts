import { db } from "../../db";
import { applyOffloadOptionalToggleTx } from "../containers/offloadOptionalToggle";
export function executeOffloadToggle(input: Parameters<typeof applyOffloadOptionalToggleTx>[1]) {
  return db.transaction((tx) => applyOffloadOptionalToggleTx(tx, input));
}
