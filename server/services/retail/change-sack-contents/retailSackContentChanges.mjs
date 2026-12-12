// Pure monotonic identity planner. Rows are validated by the server before this call.
function readSavedRows(current, nextRow) {
  if (!Number.isSafeInteger(nextRow) || nextRow < 2) throw Error("Invalid sack row sequence");
  const seen = new Set();
  for (const row of current) {
    if (
      !Number.isSafeInteger(row.rowNumber) ||
      row.rowNumber < 2 ||
      row.rowNumber >= nextRow ||
      seen.has(row.rowNumber)
    )
      throw Error("Invalid saved sack row identity");
    seen.add(row.rowNumber);
  }
  return seen;
}

function appendRows(rows, nextRow, lines) {
  if (!lines.length || lines.length > 5000) throw Error("Import 1 to 5000 rows per batch");
  for (const line of lines) {
    if (!Number.isSafeInteger(nextRow + 1)) throw Error("Sack row sequence exhausted");
    rows.push({ ...line, rowNumber: nextRow++ });
  }
  return nextRow;
}

export function applySackContentChange(current, nextRow, change) {
  const seen = readSavedRows(current, nextRow);
  let rows = current.slice();
  if (change.kind === "append") {
    nextRow = appendRows(rows, nextRow, change.lines);
  } else if (change.kind === "edit") {
    if (!seen.has(change.rowNumber)) throw Error("Sack item not found");
    rows = rows.map((row) => (row.rowNumber === change.rowNumber ? { ...change.line, rowNumber: row.rowNumber } : row));
  } else if (change.kind === "remove") {
    if (!seen.has(change.rowNumber)) throw Error("Sack item not found");
    rows = rows.filter((row) => row.rowNumber !== change.rowNumber);
  } else throw Error("Unknown sack item change");
  if (rows.length > 50000) throw Error("Sack exceeds 50,000 distinct item rows");
  return { rows, nextRow };
}
