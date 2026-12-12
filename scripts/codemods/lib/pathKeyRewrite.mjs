/**
 * Rewrites repo-relative path strings (ratchet keys, manifests, allowlists,
 * audit-script path lists, doc links) for the feature-folder move codemod.
 *
 * Every token that looks like a repo path (`client/...`, `server/...`,
 * `shared/...`, `tests/...`, `scripts/...`, `@/...`, `@shared/...`) is looked
 * up in the move map: exact file paths, extensionless stems (only when every
 * file with that stem moves the same way) and whole directories (only when
 * every tracked file under it moves with it).
 */
import path from "node:path";
import { fullExt, stripExt } from "./moduleGraph.mjs";

const posix = path.posix;
const PATH_TOKEN = /(?<![\w\-.])(?:(?:client|server|shared|tests|scripts)\/|@\/|@shared\/)[\w.\-/[\]+]*/g;

export function buildPathKeyMap(moves, trackedFiles) {
  const map = new Map(Object.entries(moves));
  // Extensionless stems: Foo.tsx -> Foo, if all Foo.* siblings with that exact stem move alike.
  const byStem = new Map();
  for (const file of trackedFiles) {
    const stem = stripExt(file);
    if (!byStem.has(stem)) byStem.set(stem, []);
    byStem.get(stem).push(file);
  }
  for (const [from, to] of Object.entries(moves)) {
    const stem = stripExt(from);
    const newStem = stripExt(to);
    const siblings = byStem.get(stem) ?? [];
    if (siblings.every((file) => moves[file] && stripExt(moves[file]) === newStem && fullExt(file) === fullExt(moves[file]))) {
      map.set(stem, newStem);
    }
  }
  // Whole directories that move together.
  const dirs = new Map();
  for (const file of trackedFiles) {
    for (let dir = posix.dirname(file); dir !== "."; dir = posix.dirname(dir)) {
      if (!dirs.has(dir)) dirs.set(dir, []);
      dirs.get(dir).push(file);
    }
  }
  for (const [dir, list] of dirs) {
    const first = moves[list[0]];
    if (!first) continue;
    const rel = list[0].slice(dir.length);
    if (!first.endsWith(rel)) continue;
    const newDir = first.slice(0, first.length - rel.length);
    if (newDir === dir) continue;
    if (list.every((file) => moves[file] === newDir + file.slice(dir.length))) map.set(dir, newDir);
  }
  // Alias spellings of client/src and shared paths.
  for (const [from, to] of [...map]) {
    if (from.startsWith("client/src/") && to.startsWith("client/src/")) map.set("@/" + from.slice(11), "@/" + to.slice(11));
    if (from.startsWith("shared/") && to.startsWith("shared/")) map.set("@shared/" + from.slice(7), "@shared/" + to.slice(7));
  }
  return map;
}

/** Replace path tokens found in `text`; returns { text, count }. */
export function rewritePathKeys(text, keyMap) {
  let count = 0;
  const out = text.replace(PATH_TOKEN, (token) => {
    let core = token;
    let tail = "";
    while (core.length) {
      const hit = keyMap.get(core) ?? (core.endsWith("/") ? keyMap.get(core.slice(0, -1)) : undefined);
      if (hit !== undefined) {
        count++;
        return (core.endsWith("/") && !hit.endsWith("/") ? hit + "/" : hit) + tail;
      }
      const m = /[./\-[\]+]$/.exec(core);
      if (!m) break;
      tail = core.slice(-1) + tail;
      core = core.slice(0, -1);
    }
    return token;
  });
  return { text: out, count };
}

/**
 * Tracked files whose path keys are rewritten. .github is out of scope for
 * this programme and artifacts/ are dated audit snapshots (their file:line
 * evidence refers to the audited commit). Shipped migrations are immutable
 * (scripts/verify-migration-registry.mjs checks their hashes).
 */
export function isPathKeyFile(file) {
  if (/^(?:\.github|artifacts|migrations|node_modules|vendor|android|ios)\//.test(file)) return false;
  if (file.startsWith("scripts/codemods/feature-folder-moves/")) return false;
  if (/(?:^|\/)package-lock\.json$/.test(file)) return false;
  return /\.(?:[cm]?[jt]sx?|json|md|mdx|ya?ml|txt|sh|sql|html|css|toml|cfg|ini)$|(?:^|\/)(?:CODEOWNERS|\.[\w-]*ignore)$/.test(file);
}
