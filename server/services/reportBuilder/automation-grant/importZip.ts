import { crc32, inflateRawSync } from "node:zlib";
import { TextDecoder } from "node:util";
import { REPORT_IMPORT_LIMITS as L, invalid, limit, unsafe } from "../importLimits";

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

interface ZipDirectory {
  input: Buffer;
  /** Offset of the end-of-central-directory record. */
  end: number;
  /** Offset of the central directory; local entries must finish before it. */
  offset: number;
}

interface CentralEntry {
  flags: number;
  method: number;
  crc: number;
  compressed: number;
  expanded: number;
  nameLen: number;
  local: number;
  next: number;
}

interface ZipReadState {
  entries: Map<string, Buffer>;
  names: Set<string>;
  spans: [number, number][];
  total: number;
}

function findEndOfCentralDirectory(input: Buffer): number {
  for (let i = input.length - 22; i >= Math.max(0, input.length - 65557); i--) {
    if (input.readUInt32LE(i) === 0x06054b50 && i + 22 + input.readUInt16LE(i + 20) === input.length) return i;
  }
  return invalid();
}

function readCentralDirectory(input: Buffer): ZipDirectory & { count: number } {
  const end = findEndOfCentralDirectory(input);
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
  return { input, end, offset, count };
}

function readCentralEntry({ input, end }: ZipDirectory, p: number): CentralEntry {
  if (p + 46 > end || input.readUInt32LE(p) !== 0x02014b50) invalid();
  const flags = input.readUInt16LE(p + 8);
  const method = input.readUInt16LE(p + 10);
  const nameLen = input.readUInt16LE(p + 28);
  const next = p + 46 + nameLen + input.readUInt16LE(p + 30) + input.readUInt16LE(p + 32);
  if (next > end || input.readUInt16LE(p + 34) || flags & ~0x080e || ![0, 8].includes(method)) unsafe();
  return {
    flags,
    method,
    crc: input.readUInt32LE(p + 16),
    compressed: input.readUInt32LE(p + 20),
    expanded: input.readUInt32LE(p + 24),
    nameLen,
    local: input.readUInt32LE(p + 42),
    next,
  };
}

function assertZipEntryBounds(entry: CentralEntry, total: number): void {
  if (entry.expanded > L.entryBytes || total + entry.expanded > L.expandedBytes) limit();
}

function registerUniqueName(names: Set<string>, name: string): void {
  if (names.has(name.toLowerCase())) unsafe();
  names.add(name.toLowerCase());
}

/** Validates the local header against the central record; returns the data span. */
function readLocalHeader({ input, offset }: ZipDirectory, entry: CentralEntry, nameStart: number) {
  const { local, flags, method, nameLen } = entry;
  if (
    local + 30 > offset ||
    input.readUInt32LE(local) !== 0x04034b50 ||
    input.readUInt16LE(local + 6) !== flags ||
    input.readUInt16LE(local + 8) !== method
  )
    invalid();
  const localNameLen = input.readUInt16LE(local + 26);
  const start = local + 30 + localNameLen + input.readUInt16LE(local + 28);
  const finish = start + entry.compressed;
  if (
    finish > offset ||
    localNameLen !== nameLen ||
    !input.subarray(local + 30, local + 30 + localNameLen).equals(input.subarray(nameStart, nameStart + nameLen))
  )
    invalid();
  return { start, finish };
}

function sizesMatch(input: Buffer, at: number, entry: CentralEntry): boolean {
  return (
    input.readUInt32LE(at) === entry.crc &&
    input.readUInt32LE(at + 4) === entry.compressed &&
    input.readUInt32LE(at + 8) === entry.expanded
  );
}

/** Verifies CRC/size metadata (data descriptor or local header) and returns where the entry's bytes end. */
function verifiedSpanEnd({ input, offset }: ZipDirectory, entry: CentralEntry, finish: number): number {
  if (!(entry.flags & 8)) {
    if (!sizesMatch(input, entry.local + 14, entry)) invalid();
    return finish;
  }
  // The optional signature may precede a 12-byte ZIP32 descriptor.
  const signed = finish + 4 <= offset && input.readUInt32LE(finish) === 0x08074b50;
  const descriptor = finish + (signed ? 4 : 0);
  if (descriptor + 12 > offset || !sizesMatch(input, descriptor, entry)) invalid();
  return descriptor + 12;
}

function claimSpan(spans: [number, number][], local: number, spanEnd: number): void {
  if (spans.some(([a, b]) => local < b && spanEnd > a)) invalid();
  spans.push([local, spanEnd]);
}

function inflateEntry(input: Buffer, entry: CentralEntry, start: number, finish: number): Buffer {
  let data: Buffer;
  try {
    data =
      entry.method === 0
        ? Buffer.from(input.subarray(start, finish))
        : inflateRawSync(input.subarray(start, finish), { maxOutputLength: Math.max(1, entry.expanded) });
  } catch {
    return invalid();
  }
  if (data.length !== entry.expanded || crc32(data) !== entry.crc) invalid();
  return data;
}

function readZipEntry(directory: ZipDirectory, state: ZipReadState, p: number): number {
  const entry = readCentralEntry(directory, p);
  assertZipEntryBounds(entry, state.total);
  const name = safeName(directory.input.subarray(p + 46, p + 46 + entry.nameLen));
  registerUniqueName(state.names, name);
  const { start, finish } = readLocalHeader(directory, entry, p + 46);
  claimSpan(state.spans, entry.local, verifiedSpanEnd(directory, entry, finish));
  const data = inflateEntry(directory.input, entry, start, finish);
  state.total += data.length;
  if (!name.endsWith("/")) state.entries.set(name, data);
  else if (data.length) invalid();
  return entry.next;
}

function assertNoActiveContent(entries: Map<string, Buffer>): void {
  for (const name of entries.keys()) {
    if (/vbaProject|activeX|embeddings\/|externalLinks\/|connections\.xml|queryTables\//i.test(name)) unsafe();
  }
}

/** Strict ZIP32 reader. Inflate with an actual output ceiling, verify CRC and
 * local/central metadata; never extract files to disk or trust claimed sizes. */
export function readBoundedWorkbookZip(input: Buffer): Map<string, Buffer> {
  if (!Buffer.isBuffer(input) || input.length < 22) invalid();
  if (input.length > L.uploadBytes) limit();
  const directory = readCentralDirectory(input);
  const state: ZipReadState = { entries: new Map(), names: new Set(), spans: [], total: 0 };
  let p = directory.offset;
  for (let i = 0; i < directory.count; i++) p = readZipEntry(directory, state, p);
  if (p !== directory.end || !state.entries.has("[Content_Types].xml") || !state.entries.has("xl/workbook.xml"))
    invalid();
  assertNoActiveContent(state.entries);
  return state.entries;
}
