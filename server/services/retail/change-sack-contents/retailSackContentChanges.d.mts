export type SackContentChange<T> = {kind:"append";lines:T[]} | {kind:"edit";rowNumber:number;line:T} | {kind:"remove";rowNumber:number};
export function applySackContentChange<T extends object>(current:ReadonlyArray<T & {rowNumber:number}>,nextRow:number,change:SackContentChange<T>):{rows:Array<T & {rowNumber:number}>;nextRow:number};
