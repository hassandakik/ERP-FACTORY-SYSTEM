#!/usr/bin/env python3
"""Repair import strings only when Git history proves the imported file was renamed.
Temporary branch integration helper. No business logic edits, no guessing target paths.
"""
from __future__ import annotations
import os
import pathlib
import posixpath
import re
import subprocess
import sys

ROOT = pathlib.Path.cwd()

def git(*args):
    return subprocess.check_output(["git", *args], text=True, stderr=subprocess.PIPE)

base = git("merge-base", "HEAD", "origin/main").strip()
entries = git("diff", "--name-status", "--find-renames=20%", base, "HEAD").splitlines()
renames = {}
for entry in entries:
    cols = entry.split("\t")
    if len(cols) == 3 and cols[0].startswith("R"):
        renames[cols[1]] = cols[2]
print("RENAME_ENTRIES", len(renames))

# TypeScript resolves .mjs specifiers against the .ts source in this repository.
extensions = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs", ".json", "/index.ts", "/index.tsx"]
err_re = re.compile(r"^([^()]+)\((\d+),(\d+)\): error TS2307: Cannot find module '([^']+)'")

def import_target(source: str, spec: str):
    if spec.startswith("@/"):
        return posixpath.normpath("client/src/" + spec[2:]), "alias"
    if spec.startswith("."):
        return posixpath.normpath(posixpath.join(posixpath.dirname(source), spec)), "relative"
    return None, None

def file_resolution(path: str):
    # Files in TS projects may be named *.ts but imported using *.mjs.
    base = path
    if base.endswith(".mjs"):
        base = base[:-4]
    elif base.endswith(".js"):
        base = base[:-3]
    elif base.endswith(".cjs"):
        base = base[:-4]
    return [path] + [base + e for e in extensions]

def rewrite_spec(source, previous_file, new_file, kind, original_spec):
    if kind == "alias":
        if not new_file.startswith("client/src/"):
            return None
        spec = "@/" + new_file[len("client/src/"):]
    else:
        spec = posixpath.relpath(new_file, posixpath.dirname(source))
        if not spec.startswith("."):
            spec = "./" + spec
    oldsuffix = pathlib.PurePosixPath(original_spec).suffix
    newsuffix = pathlib.PurePosixPath(spec).suffix
    if oldsuffix == ".mjs":
        spec = re.sub(r"\.(ts|mts|js|mjs)$", ".mjs", spec)
    elif oldsuffix == ".cjs":
        spec = re.sub(r"\.(ts|cts|js|cjs)$", ".cjs", spec)
    elif oldsuffix == ".js":
        spec = re.sub(r"\.(ts|js)$", ".js", spec)
    elif oldsuffix == "":
        spec = re.sub(r"\.(ts|tsx|mts|cts|js|jsx)$", "", spec)
    return spec

diagnostics = pathlib.Path("/tmp/main-merge-tsc-output.txt")
if not diagnostics.is_file():
    sys.exit("Missing /tmp/main-merge-tsc-output.txt")

changes = {}
unresolved = []
for line in diagnostics.read_text(errors="replace").splitlines():
    m = err_re.match(line.strip())
    if not m:
        continue
    source, line_number, col, spec = m.groups()
    target, kind = import_target(source, spec)
    if not target:
        continue
    mapped = [(candidate, renames[candidate]) for candidate in file_resolution(target) if candidate in renames]
    mapped = [(old,new) for old,new in mapped if (ROOT/new).is_file()]
    if len({new for old,new in mapped}) != 1:
        unresolved.append((source, spec, mapped))
        continue
    old, new = mapped[0]
    fixed = rewrite_spec(source, old, new, kind, spec)
    if not fixed or fixed == spec:
        continue
    source_path = ROOT / source
    if not source_path.is_file():
        unresolved.append((source, spec, "missing source"))
        continue
    lines = changes.get(source)
    if lines is None:
        lines = source_path.read_text().splitlines(keepends=True)
        changes[source] = lines
    i = int(line_number)-1
    if i < 0 or i >= len(lines) or spec not in lines[i]:
        unresolved.append((source,spec,"import isn't on expected line"))
        continue
    original_line = lines[i]
    # Replace only the specifier string, not any variable name or business logic.
    updated_line = original_line.replace("'" + spec + "'", "'" + fixed + "'").replace('"' + spec + '"', '"' + fixed + '"')
    if updated_line == original_line:
        unresolved.append((source,spec,"not a quoted module string"))
        continue
    lines[i] = updated_line
    print("REMAP", source, spec, "->", fixed)

for source, lines in changes.items():
    (ROOT / source).write_text("".join(lines))
print("FILES_FIXED", len(changes))
print("MISSING_IMPORTS_UNMAPPED", len(unresolved))
for x in unresolved[:90]:
    print("UNMAPPED", repr(x))


# TypeScript excludes some .mjs runtime modules. Repair their exact renamed
# import paths too, using the same Git rename proof; never edit business logic.
import_re = re.compile(r'(?P<prefix>\bfrom\s*|\brequire\s*\(\s*|\bimport\s*\(\s*)(?P<quote>["\x27])(?P<module>\.{1,2}/[^"\x27]+)(?P=quote)')
runtime_files = git("ls-files", "*.mjs", "*.js").splitlines()
runtime_rewrites = []
for source in runtime_files:
    if not source.startswith(("server/", "scripts/", "build/", "client/src/")):
        continue
    source_path = ROOT / source
    if not source_path.is_file():
        continue
    original = source_path.read_text(errors="replace")
    def fix_runtime_import(m):
        module = m.group("module")
        target, kind = import_target(source, module)
        if not target:
            return m.group(0)
        if any((ROOT / candidate).is_file() for candidate in file_resolution(target)):
            return m.group(0)
        mapped = [(old,renames[old]) for old in file_resolution(target) if old in renames]
        mapped = [(old,new) for old,new in mapped if (ROOT/new).is_file()]
        if len({new for old,new in mapped}) != 1:
            return m.group(0)
        old, new = mapped[0]
        fixed = rewrite_spec(source, old, new, kind, module)
        if not fixed or fixed == module:
            return m.group(0)
        runtime_rewrites.append((source, module, fixed))
        return m.group(0).replace(m.group("quote")+module+m.group("quote"), m.group("quote")+fixed+m.group("quote"))
    updated = import_re.sub(fix_runtime_import, original)
    if updated != original:
        source_path.write_text(updated)
print("RUNTIME_MODULE_REMAPS", len(runtime_rewrites))
for src, old, new in runtime_rewrites[:100]:
    print("RUNTIME_REMAP", src, old, "->", new)
