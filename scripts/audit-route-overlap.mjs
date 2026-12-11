#!/usr/bin/env node
/**
 * Audits exact, ordered Express method/path registrations from the *already
 * committed* manifest. Duplicates are not presumed bugs: guard middleware,
 * earlier deny handlers and intentional aliases can share a method/path.
 *
 * Usage: node scripts/audit-route-overlap.mjs [--json]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const MANIFEST="config/route-manifest.json";
const BASELINE="artifacts/engineering/phase-3-route-overlap-baseline.json";

export function measureRouteOverlap(manifest) {
  if (!Array.isArray(manifest.routes)) throw new Error("Missing route manifest routes");
  if (manifest.routes.length !== manifest.routeCount) throw new Error("Route manifest count mismatch");
  const instances=new Map();
  for (const row of manifest.routes) {
    if (typeof row !== "string") throw new Error("Invalid route manifest entry");
    const i=row.indexOf(" [");
    if(i<1 || !row.endsWith("]")) throw new Error("Invalid route manifest row: "+row);
    const key=row.slice(0,i), guards=row.slice(i+2,-1);
    if(!instances.has(key)) instances.set(key,[]);
    instances.get(key).push(guards);
  }
  const repeated={};
  for(const [key,guards] of [...instances].sort((a,b)=>a[0].localeCompare(b[0]))) {
    if(guards.length>1) repeated[key]={count:guards.length,guardChains:guards};
  }
  return {
    routeCount:manifest.routes.length,
    uniqueMethodPaths:instances.size,
    repeatedMethodPathCount:Object.keys(repeated).length,
    excessRegistrations:manifest.routes.length-instances.size,
    repeated
  };
}

export function compareRouteOverlap(measurement,baseline) {
  const previous=baseline.repeatedMethodPaths??{};
  const newlyRepeated=[];
  const grown=[];
  for(const [key,entry] of Object.entries(measurement.repeated)) {
    if(!(key in previous)) newlyRepeated.push(key);
    else if(entry.count>previous[key]) grown.push({methodPath:key,previous:previous[key],current:entry.count});
  }
  return {newlyRepeated, grown, passed:!newlyRepeated.length&&!grown.length};
}

if(process.argv[1] === fileURLToPath(import.meta.url)) {
  const manifest=JSON.parse(fs.readFileSync(path.join(ROOT,MANIFEST),"utf8"));
  const baseline=JSON.parse(fs.readFileSync(path.join(ROOT,BASELINE),"utf8"));
  const measurements=measureRouteOverlap(manifest),comparison=compareRouteOverlap(measurements,baseline);
  const result={...measurements,comparison};
  if(process.argv.includes("--json")) console.log(JSON.stringify(result,null,2));
  else console.log(JSON.stringify({routeCount:result.routeCount,uniqueMethodPaths:result.uniqueMethodPaths,repeatedMethodPathCount:result.repeatedMethodPathCount,excessRegistrations:result.excessRegistrations,...comparison},null,2));
  if(!comparison.passed){console.error("Unreviewed new/growing duplicate registrations; review middleware ordering and update baseline deliberately.");process.exitCode=1;}
}
