#!/usr/bin/env node
/**
 * Read-only frontend maintainability census. Pattern hits identify review
 * candidates, not unsafe behavior or exact operation counts.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args=process.argv.slice(2);
if(args.length && (args.length!==2 || args[0]!=="--output" || path.isAbsolute(args[1]) || args[1].startsWith(".."))) {
  throw new Error("Usage: node scripts/audit-frontend-surface.mjs [--output repo/relative.json]");
}
const files=execFileSync("git",["ls-files","-z","--","client/src"],{cwd:root,encoding:"utf8",maxBuffer:25*1024*1024})
  .split("\0").filter(p=>/\.tsx?$/.test(p)&&!p.endsWith(".d.ts"));
const patterns={
  rawFetchCalls:/\bfetch\s*\(/g,
  intervalSchedules:/\bsetInterval\s*\(/g,
  timeoutSchedules:/\bsetTimeout\s*\(/g,
  localStorageAccess:/\blocalStorage\s*(?:\.|\[)/g,
  queryInvalidations:/\binvalidateQueries\s*\(/g,
  queryHookCalls:/\buseQuery\s*(?:<[^;]+?>)?\s*\(/g,
  componentStateHooks:/\buseState\s*(?:<[^;]+?>)?\s*\(/g,
};
const byDirectory={},totals=Object.fromEntries(Object.keys(patterns).map(k=>[k,0]));
const details=[];
for (const p of files) {
  const src=fs.readFileSync(path.join(root,p),"utf8");
  const lines=src.split(/\r?\n/).length-Number(src.endsWith("\n"));
  const area=p.split("/").slice(0,4).join("/");
  byDirectory[area]=(byDirectory[area]||0)+1;
  const counts={};
  for (const [key,re] of Object.entries(patterns)) {
    re.lastIndex=0;
    counts[key]=[...src.matchAll(re)].length;
    totals[key]+=counts[key];
  }
  details.push({path:p,lines,bytes:Buffer.byteLength(src),...counts});
}
const by=(key)=>[...details].sort((a,b)=>b[key]-a[key] || a.path.localeCompare(b.path)).slice(0,40);
const report={
  method:"git-tracked frontend TypeScript/TSX static textual pattern census",
  generatedAt:new Date().toISOString(),
  revision:execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim(),
  summary:{files:files.length,lines:details.reduce((n,x)=>n+x.lines,0),filesAbove300Lines:details.filter(x=>x.lines>300).length,filesAbove500Lines:details.filter(x=>x.lines>500).length,...totals},
  byDirectory:Object.fromEntries(Object.entries(byDirectory).sort((a,b)=>b[1]-a[1])),
  largestFiles:by("lines"),
  rawFetchHotspots:by("rawFetchCalls").filter(x=>x.rawFetchCalls),
  stateHookHotspots:by("componentStateHooks").filter(x=>x.componentStateHooks),
  intervalHotspots:by("intervalSchedules").filter(x=>x.intervalSchedules),
  invalidationHotspots:by("queryInvalidations").filter(x=>x.queryInvalidations),
  caveats:[
    "Textual matches can include comments, strings and aliases; they are review leads, not exact live counts.",
    "Oversized files may be grandfathered by an independent source-size policy.",
    "Not all raw fetch calls are unsafe: central global interception handles security and company scope.",
    "No claims about UI behavior, test coverage, request latency or rendering performance follow from this static census."
  ]
};
if(args.length){const dest=path.resolve(root,args[1]);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,JSON.stringify(report,null,2)+"\n");}
console.log(JSON.stringify({revision:report.revision,summary:report.summary},null,2));
