/**
 * Import-graph grouping for the feature-folder move codemod (audit item 4.3).
 *
 * For one flat directory it finds the entry files (imported from outside the
 * directory, or not imported at all) and gives each entry the files that only
 * it reaches through in-directory imports. Entries that share private files
 * are merged into one feature. Files reached by several features go to
 * `shared/`. Co-located tests follow the file they test. A feature folder
 * reuses an existing sub-folder its files already import from; otherwise it
 * is named after the feature's main entry in kebab-case.
 */
import path from "node:path";
import { CODE_FILE, TEST_FILE, extractedFrom, stripExt } from "./moduleGraph.mjs";

const posix = path.posix;

export function kebab(name) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
    .replace(/[_\s]+/g, "-")
    .toLowerCase();
}

function featureNameFor(entry, prefixes, suffixes = []) {
  let base = posix.basename(stripExt(entry));
  for (const prefix of prefixes) {
    if (base.startsWith(prefix) && base.length > prefix.length && /[A-Z]/.test(base[prefix.length])) {
      base = base.slice(prefix.length);
      break;
    }
  }
  for (const suffix of suffixes) {
    if (base.endsWith(suffix) && base.length > suffix.length) {
      base = base.slice(0, -suffix.length);
      break;
    }
  }
  return kebab(base);
}

function normalizeName(name) {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

class UnionFind {
  constructor() {
    this.parent = new Map();
  }
  find(x) {
    if (!this.parent.has(x)) this.parent.set(x, x);
    let root = x;
    while (this.parent.get(root) !== root) root = this.parent.get(root);
    this.parent.set(x, root);
    return root;
  }
  union(a, b) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(rb < ra ? ra : rb, rb < ra ? rb : ra);
  }
}

/**
 * @param dir       repo-relative directory whose direct files are grouped
 * @param graph     result of buildImportGraph
 * @param options   { pinned: Set<file>, stripPrefixes: string[], sharedFolder,
 *                    keepSingletons, names: {fileName: folder}, merge: [[fileName...]] }
 * @returns { moves: {from: to}, features: [...], shared: [...], kept: [...] }
 */
export function planDirectory(dir, files, graph, options = {}) {
  const {
    pinned = new Set(),
    stripPrefixes = [],
    merge = [],
    external = [],
    hubs = [],
    place = {},
    prefixPlace = {},
    subfolderOwners = false,
    stripSuffixes = [],
    reclassifies = () => null,
    sharedFolder = "shared",
    keepSingletons = true,
    names = {},
  } = options;
  const fileSet = new Set(files);
  const direct = files.filter((file) => posix.dirname(file) === dir);
  const inDir = new Set(direct);
  const code = direct.filter((file) => CODE_FILE.test(file) && !TEST_FILE.test(file));
  // Importers that make a file an entry: application code outside <dir>/**.
  // Test files and tests/ fixtures do not count; sub-folders of <dir> are inside.
  // Sub-folders listed in options.external are separate domains, not part of this tree.
  const externalPrefixes = external.map((sub) => `${dir}/${sub}/`);
  const inTree = (file) => file.startsWith(dir + "/") && !externalPrefixes.some((prefix) => file.startsWith(prefix));
  const appImporters = (file) =>
    [...(graph.importedBy.get(file) ?? [])].filter((x) => !TEST_FILE.test(x) && !x.startsWith("tests/"));
  // Composition roots in <dir> (options.hubs, e.g. a route registrar): what they import is an entry.
  const hubFiles = new Set(hubs.map((name) => `${dir}/${name}`));
  const entries = code.filter((file) => {
    const by = appImporters(file);
    return hubFiles.has(file) || by.length === 0 || by.some((x) => !inTree(x) || hubFiles.has(x));
  });
  const entrySet = new Set(entries);
  const subFeatureTops = new Set();

  // Files each entry reaches without passing through another entry. With
  // options.subfolderOwners, each existing sub-folder is an owner too (its files
  // are start points and are not walked through), so a file only a sub-folder
  // uses moves into that sub-folder.
  const owners = new Map();
  const starts = entries.map((entry) => [entry, [entry]]);
  if (subfolderOwners) {
    const bySub = new Map();
    for (const file of files) {
      if (!inTree(file) || inDir.has(file) || !CODE_FILE.test(file) || TEST_FILE.test(file)) continue;
      const sub = file.slice(dir.length + 1).split("/")[0];
      if (!bySub.has(sub)) bySub.set(sub, []);
      bySub.get(sub).push(file);
    }
    for (const [sub, list] of bySub) starts.push([`sub:${sub}`, list]);
  }
  for (const [owner, startFiles] of starts) {
    const stack = [...startFiles];
    const seen = new Set(startFiles);
    while (stack.length) {
      const file = stack.pop();
      for (const target of graph.imports.get(file) ?? []) {
        if (!inTree(target) || seen.has(target) || entrySet.has(target) || TEST_FILE.test(target)) continue;
        if (subfolderOwners && !inDir.has(target)) continue;
        seen.add(target);
        stack.push(target);
      }
    }
    for (const file of seen) {
      if (!inDir.has(file)) continue;
      if (!owners.has(file)) owners.set(file, new Set());
      owners.get(file).add(owner);
    }
  }

  // Entries are only merged on request (options.merge lists entry groups).
  const uf = new UnionFind();
  for (const entry of entries) uf.find(entry);
  for (const [owner] of starts) uf.find(owner);
  for (const group of merge) {
    const present = group.map((name) => `${dir}/${name}`).filter((file) => entrySet.has(file));
    for (const other of present.slice(1)) uf.union(present[0], other);
  }
  const featureOf = new Map();
  const multiOwned = [];
  for (const [file, owning] of owners) {
    const features = new Set([...owning].map((entry) => uf.find(entry)));
    if (features.size === 1) featureOf.set(file, [...features][0]);
    else multiOwned.push(file);
  }
  // Files reached by several features: import-connected sets of two or more code
  // files become their own sub-feature (named after the set's top file); the rest
  // go to shared/.
  const multiSet = new Set(multiOwned);
  const parts = new UnionFind();
  for (const file of multiOwned) {
    parts.find(file);
    for (const target of graph.imports.get(file) ?? []) if (multiSet.has(target)) parts.union(file, target);
  }
  const components = new Map();
  for (const file of multiOwned) {
    const key = parts.find(file);
    if (!components.has(key)) components.set(key, []);
    components.get(key).push(file);
  }
  for (const list of components.values()) {
    const codeFiles = list.filter((file) => CODE_FILE.test(file));
    if (codeFiles.length < 2) continue;
    const listSet = new Set(list);
    const tops = codeFiles.filter((file) => ![...(graph.importedBy.get(file) ?? [])].some((x) => listSet.has(x) && x !== file));
    const top = (tops.length ? tops : codeFiles).sort((a, b) => posix.basename(a).length - posix.basename(b).length || a.localeCompare(b))[0];
    subFeatureTops.add(top);
    for (const file of list) featureOf.set(file, top);
  }

  // Tests and non-code files follow the in-directory file they import (or that imports them).
  for (const file of direct) {
    if (featureOf.has(file)) continue;
    const sameStem = direct.find((other) => other !== file && featureOf.get(other) && stripExt(file).startsWith(stripExt(other) + "."));
    const related = sameStem ? [sameStem] : [...(graph.imports.get(file) ?? []), ...(graph.importedBy.get(file) ?? [])];
    const features = new Set(related.filter((x) => inDir.has(x) && featureOf.has(x)).map((x) => featureOf.get(x)));
    featureOf.set(file, features.size === 1 ? [...features][0] : null);
  }

  const members = new Map();
  for (const [file, feature] of featureOf) {
    if (!feature) continue;
    if (!members.has(feature)) members.set(feature, []);
    members.get(feature).push(file);
  }

  const subfolders = new Set(
    files.filter((file) => file.startsWith(dir + "/") && file.slice(dir.length + 1).includes("/")).map((file) => file.slice(dir.length + 1).split("/")[0]),
  );
  const moves = {};
  const features = [];
  const kept = [];
  const usedFolders = new Map();
  for (const [feature, list] of [...members].sort((a, b) => b[1].length - a[1].length)) {
    if (feature.startsWith("sub:")) {
      // Files only an existing sub-folder uses move into it.
      const folder = feature.slice(4);
      usedFolders.set(folder, feature);
      features.push({ folder, entries: [], files: list.length, reused: true, shared: false });
      for (const file of list) {
        if (pinned.has(file) || fileSet.has(`${dir}/${folder}/${posix.basename(file)}`)) kept.push(file);
        else moves[file] = `${dir}/${folder}/${posix.basename(file)}`;
      }
      continue;
    }
    const groupEntries = list.filter((file) => entrySet.has(file));
    const mainEntry = subFeatureTops.has(feature) ? feature : groupEntries.sort()[0] ?? feature;
    const override = names[posix.basename(mainEntry)];
    const wanted = new Set([normalizeName(posix.basename(stripExt(mainEntry))), normalizeName(featureNameFor(mainEntry, stripPrefixes, stripSuffixes))]);
    const collides = (sub) => list.some((file) => fileSet.has(`${dir}/${sub}/${posix.basename(file)}`));
    const sameName = [...subfolders].filter(
      (sub) => wanted.has(normalizeName(sub)) && !usedFolders.has(sub) && !external.includes(sub) && !collides(sub),
    );
    const nonTest = list.filter((file) => !TEST_FILE.test(file));
    // A one-file feature stays put unless a folder of its own name already exists.
    if (keepSingletons && nonTest.length <= 1 && !override && sameName.length === 0) {
      kept.push(...list);
      continue;
    }
    // Reuse an existing sub-folder named after this feature (factorypos/ for FactoryPOS.tsx),
    // preferring the one its files import from most; otherwise a new kebab-case folder.
    const edgeCounts = new Map();
    for (const file of list) {
      for (const target of graph.imports.get(file) ?? []) {
        const sub = target.startsWith(dir + "/") ? target.slice(dir.length + 1).split("/") : [];
        if (sub.length >= 2) edgeCounts.set(sub[0], (edgeCounts.get(sub[0]) ?? 0) + 1);
      }
    }
    const reuse = sameName
      .sort((a, b) => (edgeCounts.get(b) ?? 0) - (edgeCounts.get(a) ?? 0))[0];
    let folder = override ?? reuse ?? featureNameFor(mainEntry, stripPrefixes, stripSuffixes);
    if (usedFolders.has(folder) || (!override && !reuse && subfolders.has(folder))) folder = `${folder}-feature`;
    // Path-keyed classifiers (options.reclassifies) must see every file the same
    // way after the move: try spellings of the name without the words that
    // trigger a different bucket, and leave files in place if none fits.
    const fails = (name) =>
      list.filter((file) => !pinned.has(file) && reclassifies(file, `${dir}/${name}/${posix.basename(file)}`)).length;
    if (!override && fails(folder) > 0) {
      const segments = folder.split("-");
      const candidates = [segments.join(""), ...segments.map((_, i) => segments.filter((__, j) => j !== i).join("-"))];
      const free = (name) => name && !usedFolders.has(name) && !(subfolders.has(name) && name !== reuse);
      const better = candidates.filter(free).find((name) => fails(name) === 0);
      if (better) folder = better;
    }
    usedFolders.set(folder, mainEntry);
    features.push({ folder, entries: groupEntries.length ? groupEntries : [mainEntry], files: list.length, reused: folder === reuse, shared: subFeatureTops.has(feature) });
    for (const file of list) {
      const to = `${dir}/${folder}/${posix.basename(file)}`;
      if (pinned.has(file) || reclassifies(file, to)) kept.push(file);
      else moves[file] = to;
    }
  }
  const shared = [];
  for (const file of direct) {
    if (featureOf.get(file)) continue;
    if (pinned.has(file) || entrySet.has(file) || TEST_FILE.test(file)) {
      kept.push(file);
      continue;
    }
    const to = `${dir}/${sharedFolder}/${posix.basename(file)}`;
    if (reclassifies(file, to)) {
      kept.push(file);
      continue;
    }
    shared.push(file);
    moves[file] = to;
  }
  // Manual placements (options.place: { fileName: folder }) win over the grouping.
  for (const [name, folder] of Object.entries(place)) {
    const file = `${dir}/${name}`;
    if (!inDir.has(file)) continue;
    moves[file] = `${dir}/${folder}/${name}`;
    const at = shared.indexOf(file);
    if (at >= 0) shared.splice(at, 1);
    const keptAt = kept.indexOf(file);
    if (keptAt >= 0) kept.splice(keptAt, 1);
  }
  // Files the grouping leaves in place (widely imported singletons have no
  // import-graph feature) can be gathered by name prefix (options.prefixPlace:
  // { goldenCoast: "golden-coast" }); the longest matching prefix wins.
  const prefixes = Object.keys(prefixPlace).sort((a, b) => b.length - a.length);
  for (const file of [...kept]) {
    if (pinned.has(file) || TEST_FILE.test(file)) continue;
    const prefix = prefixes.find((candidate) => posix.basename(file).startsWith(candidate));
    if (!prefix) continue;
    const to = `${dir}/${prefixPlace[prefix]}/${posix.basename(file)}`;
    if (fileSet.has(to) || reclassifies(file, to)) continue;
    moves[file] = to;
    kept.splice(kept.indexOf(file), 1);
  }
  bindSplitFamilies({ dir, direct, inDir, moves, kept, shared, pinned, reclassifies });
  // A declaration file (x.d.mts) types its module (x.mjs) only beside it.
  for (const declaration of [...kept]) {
    const match = /^(.*)\.d\.([mc]?)ts$/.exec(declaration);
    if (!match || pinned.has(declaration)) continue;
    const module = `${match[1]}.${match[2]}js`;
    if (!moves[module]) continue;
    moves[declaration] = `${posix.dirname(moves[module])}/${posix.basename(declaration)}`;
    kept.splice(kept.indexOf(declaration), 1);
  }
  // A co-located test follows the file it is named after.
  for (const test of [...kept]) {
    if (!TEST_FILE.test(test) || pinned.has(test)) continue;
    const subject = direct.find((file) => file !== test && stripExt(test).startsWith(stripExt(file) + ".") && moves[file]);
    if (!subject) continue;
    const to = `${posix.dirname(moves[subject])}/${posix.basename(test)}`;
    if (reclassifies(test, to)) continue;
    moves[test] = to;
    kept.splice(kept.indexOf(test), 1);
  }
  return { moves, features, shared, kept };
}

/**
 * Split families (an original plus the fragments whose `// Extracted from ./X`
 * marker names it, recursively) are read by scripts/lib/readModuleFamily.mjs
 * within one folder, so a family moves as a unit: to where its original goes,
 * or nowhere if any member must stay (named in .github, or the move would
 * change a path-keyed classification).
 */
function bindSplitFamilies({ dir, direct, inDir, moves, kept, shared, pinned, reclassifies }) {
  const parent = new Map();
  for (const file of direct) {
    const original = extractedFrom(file);
    if (original && inDir.has(original)) parent.set(file, original);
  }
  const rootOf = (file) => {
    let current = file;
    const seen = new Set();
    while (parent.has(current) && !seen.has(current)) {
      seen.add(current);
      current = parent.get(current);
    }
    return current;
  };
  const families = new Map();
  for (const file of direct) {
    const root = rootOf(file);
    if (!families.has(root)) families.set(root, []);
    families.get(root).push(file);
  }
  for (const [root, members] of families) {
    if (members.length < 2) continue;
    const targetDir = moves[root] ? posix.dirname(moves[root]) : dir;
    const destination = (file) => `${targetDir}/${posix.basename(file)}`;
    const stay = targetDir === dir || members.some((file) => pinned.has(file) || reclassifies(file, destination(file)));
    for (const file of members) {
      const sharedAt = shared.indexOf(file);
      if (sharedAt >= 0) shared.splice(sharedAt, 1);
      const keptAt = kept.indexOf(file);
      if (keptAt >= 0) kept.splice(keptAt, 1);
      if (stay) {
        delete moves[file];
        kept.push(file);
      } else moves[file] = destination(file);
    }
  }
}
