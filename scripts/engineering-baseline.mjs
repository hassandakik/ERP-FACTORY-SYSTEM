#!/usr/bin/env node
/**
 * Read-only, reproducible Phase 1 engineering inventory.
 * node scripts/engineering-baseline.mjs --output artifacts/engineering/phase-1-runtime-metrics.json
 * Uses the committed checkout and its installed TypeScript dependency.
 * Counts are measurements, not a business-flow, security or production certification.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
if (argv.some((x, i) => x !== "--output" && (i === 0 || argv[i-1] !== "--output"))) {
  throw new Error("Usage: node scripts/engineering-baseline.mjs [--output relative-path]");
}
const outputAt = argv.indexOf("--output");
if (outputAt !== -1 && (!argv[outputAt+1] || path.isAbsolute(argv[outputAt+1]) || argv[outputAt+1].startsWith(".."))) {
  throw new Error("--output must be a repository-relative path");
}
const outputPath = outputAt === -1 ? null : path.resolve(root, argv[outputAt+1]);
function git(...args) { return execFileSync("git", args, {cwd:root, encoding:"utf8", maxBuffer: 50*1024*1024}).trim(); }
const revision = git("rev-parse", "HEAD");
const paths = git("ls-files", "-z").split("\0").filter(Boolean).sort();
const files = paths.filter(x => /^(server|client\/src|shared)\/.*\.tsx?$/.test(x) && !x.endsWith(".d.ts"));
const byModule = {}, sourceInfo = new Map(), hashes = new Map(), imports = new Map();
let totalFunctions=0, totalLines=0, totalBytes=0, totalConditionals=0, unresolvedRelative=0;
for (const p of files) {
  const raw = fs.readFileSync(path.join(root,p),"utf8");
  const moduleName = p.startsWith("client/src/") ? "client/src/" + p.split("/")[2] : p.split("/").slice(0,2).join("/");
  byModule[moduleName] = (byModule[moduleName] ?? 0) + 1;
  const lines = raw.split(/\r?\n/).length - Number(raw.endsWith("\n"));
  const sf=ts.createSourceFile(p,raw,ts.ScriptTarget.Latest,true,p.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  let funcs=0, branches=0;
  const specs=[];
  const visit=node=>{
    if (ts.isFunctionDeclaration(node)||ts.isFunctionExpression(node)||ts.isArrowFunction(node)||ts.isMethodDeclaration(node)||ts.isConstructorDeclaration(node)||ts.isGetAccessorDeclaration(node)||ts.isSetAccessorDeclaration(node)) funcs++;
    if (ts.isIfStatement(node)||ts.isConditionalExpression(node)||ts.isCaseClause(node)||ts.isCatchClause(node)||ts.isForStatement(node)||ts.isForInStatement(node)||ts.isForOfStatement(node)||ts.isWhileStatement(node)||ts.isDoStatement(node)) branches++;
    if (ts.isImportDeclaration(node)||ts.isExportDeclaration(node)) {
      const s=node.moduleSpecifier;
      if (s && ts.isStringLiteral(s)) specs.push(s.text);
    }
    if (ts.isCallExpression(node) && node.expression.kind===ts.SyntaxKind.ImportKeyword && node.arguments.length === 1 && ts.isStringLiteral(node.arguments[0])) specs.push(node.arguments[0].text);
    ts.forEachChild(node,visit);
  };
  visit(sf);
  const canonical=raw.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,"").replace(/\s+/g," ").trim();
  const hash=crypto.createHash("sha256").update(canonical).digest("hex");
  (hashes.get(hash) ?? hashes.set(hash,[]).get(hash)).push(p);
  totalFunctions+=funcs; totalConditionals+=branches; totalLines+=lines; totalBytes+=Buffer.byteLength(raw);
  sourceInfo.set(p,{path:p,lines,bytes:Buffer.byteLength(raw),functions:funcs,branchNodes:branches,staticImports:specs.length});
  imports.set(p,specs);
}
const normalizedPaths=new Set(files);
const adjacency=new Map();
for (const [src, specs] of imports) {
  const edges=[];
  for (const spec of specs) {
    if (!(spec.startsWith(".") || spec.startsWith("@/") || spec.startsWith("@shared/"))) continue;
    const base=spec.startsWith("@/") ? "client/src/"+spec.slice(2) : spec.startsWith("@shared/") ? "shared/"+spec.slice(8) : path.posix.normalize(path.posix.join(path.posix.dirname(src),spec));
    const target=[base,base+".ts",base+".tsx",base+"/index.ts",base+"/index.tsx"].find(x=>normalizedPaths.has(x));
    if (target) edges.push(target);
    else unresolvedRelative++;
  }
  adjacency.set(src,edges);
}
// Tarjan SCC: reports real cyclic static imports, not a vague count of graph back-edges.
let index=0;const indices=new Map(),low=new Map(),stack=[],onStack=new Set(),cycles=[];
function strong(v) {
  indices.set(v,index); low.set(v,index); index++; stack.push(v); onStack.add(v);
  for (const w of adjacency.get(v)||[]) {
    if (!indices.has(w)) {strong(w);low.set(v,Math.min(low.get(v),low.get(w)));}
    else if(onStack.has(w)) low.set(v,Math.min(low.get(v),indices.get(w)));
  }
  if(low.get(v)===indices.get(v)){
    const group=[]; let w;
    do {w=stack.pop();onStack.delete(w);group.push(w);} while(w!==v);
    if(group.length>1 || (adjacency.get(v)||[]).includes(v)) cycles.push(group.sort());
  }
}
for(const p of files) if(!indices.has(p)) strong(p);
const roots={};for(const p of paths){const k=p.split("/")[0];roots[k]=(roots[k]||0)+1;}
const pkg=JSON.parse(fs.readFileSync(path.join(root,"package.json"),"utf8"));
const exactDuplicateGroups=[...hashes.values()].filter(x=>x.length>1 && x.length<=20);
const sorted=o=>Object.entries(o).sort((a,b)=>b[1]-a[1]);
const ranked=(key)=>[...sourceInfo.values()].sort((a,b)=>b[key]-a[key]).slice(0,40);
const report={
  method:"source AST/static imports; git-tracked checkout",revision,generatedAt:new Date().toISOString(),
  scope:"Static measurement only; excludes generated build output and runtime/database profiling",
  summary:{trackedFiles:paths.length,sourceFiles:files.length,sourceLines:totalLines,sourceBytes:totalBytes,functionLikeNodes:totalFunctions,branchNodes:totalConditionals,resolvedImportEdges:[...adjacency.values()].reduce((n,a)=>n+a.length,0),unresolvedInternalImportSpecifiers:unresolvedRelative,staticImportCycleGroups:cycles.length,normalizedIdenticalSourceGroups:exactDuplicateGroups.length,dependencies:Object.keys(pkg.dependencies||{}).length,devDependencies:Object.keys(pkg.devDependencies||{}).length,npmScripts:Object.keys(pkg.scripts||{}).length},
  byRoot:roots,byModule:Object.fromEntries(sorted(byModule)),topByLines:ranked("lines"),topByFunctionCount:ranked("functions"),topByBranchNodes:ranked("branchNodes"),
  importCycles:cycles.slice(0,100),normalizedIdenticalSourceGroups:exactDuplicateGroups.slice(0,100),
  limitations:["A syntax-tree function count is not call-graph complexity","Branch-node count is not cyclomatic or cognitive complexity","Normalized identical whole files do not detect equivalent algorithms in different files","Imports using dynamic string expressions and tsconfig resolver semantics may be missed","Test coverage and runtime/database/query performance require separate execution"]
};
const result=JSON.stringify(report,null,2)+"\n";
if(outputPath){fs.mkdirSync(path.dirname(outputPath),{recursive:true});fs.writeFileSync(outputPath,result);}
process.stdout.write(JSON.stringify({revision,summary:report.summary,output:outputAt!==-1?argv[outputAt+1]:null},null,2)+"\n");
