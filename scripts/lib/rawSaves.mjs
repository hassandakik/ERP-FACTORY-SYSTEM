/** Saves and list refreshes written without the shared helpers. Callers pass source without comment lines. */
const RAW_SAVE = /(?<![.\w$])useMutation\s*[<(]/g;
const RAW_REFRESH = /\.invalidateQueries\s*\(/g;

export function countRawSaves(code) {
  return (code.match(RAW_SAVE) ?? []).length;
}

export function countRawRefreshes(code) {
  return (code.match(RAW_REFRESH) ?? []).length;
}
