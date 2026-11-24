import { crc32, inflateRawSync } from "node:zlib";
import { TextDecoder } from "node:util";
import { REPORT_IMPORT_LIMITS as L, invalid, limit, unsafe } from "./importLimits";

const decoder = new TextDecoder("utf-8", { fatal: true });
function safeName(bytes: Buffer): string {
  let name: string;
  try {
    name = decoder.decode(bytes);
  } catch {
    return invalid();
  }
  if (
    !name ||
    name.length > 240 ||
    !/^[A-Za-z0-9_.[\]/-]+$/.test(name) ||
    name.startsWith("/") ||
    name.split("/").some((part, i, all) => part === "." || part === ".." || (!part && i !== all.length - 1))
  )
    unsafe();
  return name;
}

/** Strict ZIP32 reader. Inflate with an actual output ceiling, verify CRC and
 * local/central metadata; never extract files to disk or trust claimed sizes. */
export function readBoundedWorkbookZip(input: Buffer): Map<string, Buffer> {
  if (!Buffer.isBuffer(input) || input.length < 22) invalid();
  if (input.length > L.uploadBytes) limit();
  let end = -1;
  for (let i = input.length - 22; i >= Math.max(0, input.length - 65557); i--) {
    if (input.readUInt32LE(i) === 0x06054b50 && i + 22 + input.readUInt16LE(i + 20) === input.length) {
      end = i;
      break;
    }
  }
  if (end < 0) invalid();
  const count = input.readUInt16LE(end + 10);
  const size = input.readUInt32LE(end + 12);
  const offset = input.readUInt32LE(end + 16);
  if (
    input.readUInt16LE(end + 4) ||
    input.readUInt16LE(end + 6) ||
    input.readUInt16LE(end + 8) !== count ||
    offset + size !== end ||
    !count
  )
    invalid();
  if (count > L.entries) limit();
  const entries = new Map<string, Buffer>();
  const names = new Set<string>();
  const spans: [number, number][] = [];
  let total = 0;
  let p = offset;
  for (let i = 0; i < count; i++) {
    if (p + 46 > end || input.readUInt32LE(p) !== 0x02014b50) invalid();
    const flags = input.readUInt16LE(p + 8);
    const method = input.readUInt16LE(p + 10);
    const crc = input.readUInt32LE(p + 16);
    const compressed = input.readUInt32LE(p + 20);
    const expanded = input.readUInt32LE(p + 24);
    const nameLen = input.readUInt16LE(p + 28);
    const extra = input.readUInt16LE(p + 30);
    const comment = input.readUInt16LE(p + 32);
    const local = input.readUInt32LE(p + 42);
    const next = p + 46 + nameLen + extra + comment;
    if (next > end || input.readUInt16LE(p + 34) || flags & ~0x080e || ![0, 8].includes(method)) unsafe();
    if (expanded > L.entryBytes || total + expanded > L.expandedBytes) limit();
    const name = safeName(input.subarray(p + 46, p + 46 + nameLen));
    if (names.has(name.toLowerCase())) unsafe();
    names.add(name.toLowerCase());
    if (
      local + 30 > offset ||
      input.readUInt32LE(local) !== 0x04034b50 ||
      input.readUInt16LE(local + 6) !== flags ||
      input.readUInt16LE(local + 8) !== method
    )
      invalid();
    const localNameLen = input.readUInt16LE(local + 26);
    const start = local + 30 + localNameLen + input.readUInt16LE(local + 28);
    const finish = start + compressed;
    if (
      finish > offset ||
      localNameLen !== nameLen ||
      !input.subarray(local + 30, local + 30 + localNameLen).equals(input.subarray(p + 46, p + 46 + nameLen))
    )
      invalid();
    let spanEnd = finish;
    if (flags & 8) {
      // The optional signature may precede a 12-byte ZIP32 descriptor.
      const signed = finish + 4 <= offset && input.readUInt32LE(finish) === 0x08074b50;
      const descriptor = finish + (signed ? 4 : 0);
      if (
        descriptor + 12 > offset ||
        input.readUInt32LE(descriptor) !== crc ||
        input.readUInt32LE(descriptor + 4) !== compressed ||
        input.readUInt32LE(descriptor + 8) !== expanded
      )
        invalid();
      spanEnd = descriptor + 12;
    } else if (
      input.readUInt32LE(local + 14) !== crc ||
      input.readUInt32LE(local + 18) !== compressed ||
      input.readUInt32LE(local + 22) !== expanded
    )
      invalid();
    if (spans.some(([a, b]) => local < b && spanEnd > a)) invalid();
    spans.push([local, spanEnd]);
    let data: Buffer;
    try {
      data =
        method === 0
          ? Buffer.from(input.subarray(start, finish))
          : inflateRawSync(input.subarray(start, finish), { maxOutputLength: Math.max(1, expanded) });
    } catch {
      return invalid();
    }
    if (data.length !== expanded || crc32(data) !== crc) invalid();
    total += data.length;
    if (!name.endsWith("/")) entries.set(name, data);
    else if (data.length) invalid();
    p = next;
  }
  if (p !== end || !entries.has("[Content_Types].xml") || !entries.has("xl/workbook.xml")) invalid();
  for (const name of entries.keys()) {
    if (/vbaProject|activeX|embeddings\/|externalLinks\/|connections\.xml|queryTables\//i.test(name)) unsafe();
  }
  return entries;
}
