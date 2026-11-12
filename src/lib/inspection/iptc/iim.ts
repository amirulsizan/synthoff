/**
 * Photoshop Image Resource Blocks (APP13) and IPTC-IIM record parsing and
 * serialisation.
 */
import { concatBytes, decodeText, latin1, startsWithAscii, u16be, u32be, writeU16be, writeU32be } from "@/lib/processing/bytes";

export interface IrbResource {
  id: number;
  name: string;
  data: Uint8Array;
}

export const IRB_IPTC = 0x0404;
export const IRB_IPTC_DIGEST = 0x0425;

export function parseIrb(b: Uint8Array): IrbResource[] {
  const out: IrbResource[] = [];
  let p = 0;
  while (p + 12 <= b.length) {
    if (!startsWithAscii(b, p, "8BIM")) break;
    const id = u16be(b, p + 4);
    const nameLen = b[p + 6];
    const name = latin1(b, p + 7, p + 7 + nameLen);
    let q = p + 7 + nameLen;
    if ((nameLen + 1) % 2) q += 1; // pascal string padded to even length
    if (q + 4 > b.length) break;
    const size = u32be(b, q);
    const start = q + 4;
    if (start + size > b.length) break;
    out.push({ id, name, data: b.subarray(start, start + size) });
    p = start + size + (size % 2);
  }
  return out;
}

export function serializeIrb(resources: IrbResource[]): Uint8Array {
  const parts: Uint8Array[] = [];
  for (const r of resources) {
    const nameBytes = new Uint8Array(r.name.length);
    for (let i = 0; i < r.name.length; i += 1) nameBytes[i] = r.name.charCodeAt(i) & 0xff;
    const namePad = (nameBytes.length + 1) % 2;
    const header = new Uint8Array(4 + 2 + 1 + nameBytes.length + namePad + 4);
    header.set([0x38, 0x42, 0x49, 0x4d], 0);
    writeU16be(header, 4, r.id);
    header[6] = nameBytes.length;
    header.set(nameBytes, 7);
    writeU32be(header, header.length - 4, r.data.length);
    parts.push(header, r.data);
    if (r.data.length % 2) parts.push(new Uint8Array(1));
  }
  return concatBytes(parts);
}

export interface IimDataset {
  record: number;
  dataset: number;
  data: Uint8Array;
}

export function parseIim(b: Uint8Array): IimDataset[] {
  const out: IimDataset[] = [];
  let p = 0;
  while (p + 5 <= b.length) {
    if (b[p] !== 0x1c) {
      p += 1;
      continue;
    }
    const record = b[p + 1];
    const dataset = b[p + 2];
    let size = u16be(b, p + 3);
    let start = p + 5;
    if (size & 0x8000) {
      // extended dataset: next (size & 0x7fff) bytes hold the length
      const n = size & 0x7fff;
      size = 0;
      for (let i = 0; i < n; i += 1) size = size * 256 + b[start + i];
      start += n;
    }
    if (start + size > b.length) break;
    out.push({ record, dataset, data: b.subarray(start, start + size) });
    p = start + size;
  }
  return out;
}

export function serializeIim(datasets: IimDataset[]): Uint8Array {
  const parts: Uint8Array[] = [];
  for (const d of datasets) {
    if (d.data.length > 0x7fff) {
      // Extended dataset (IIM §1.5.4): 0x8004 then a 4-byte length.
      const h = new Uint8Array(9);
      h[0] = 0x1c;
      h[1] = d.record;
      h[2] = d.dataset;
      writeU16be(h, 3, 0x8004);
      writeU32be(h, 5, d.data.length);
      parts.push(h, d.data);
      continue;
    }
    const h = new Uint8Array(5);
    h[0] = 0x1c;
    h[1] = d.record;
    h[2] = d.dataset;
    writeU16be(h, 3, d.data.length);
    parts.push(h, d.data);
  }
  return concatBytes(parts);
}

export const IIM_NAMES: Record<string, string> = {
  "1:90": "CodedCharacterSet",
  "2:0": "RecordVersion",
  "2:5": "ObjectName",
  "2:7": "EditStatus",
  "2:10": "Urgency",
  "2:15": "Category",
  "2:20": "SupplementalCategories",
  "2:25": "Keywords",
  "2:40": "SpecialInstructions",
  "2:55": "DateCreated",
  "2:60": "TimeCreated",
  "2:62": "DigitalCreationDate",
  "2:63": "DigitalCreationTime",
  "2:65": "OriginatingProgram",
  "2:70": "ProgramVersion",
  "2:80": "By-line",
  "2:85": "By-lineTitle",
  "2:90": "City",
  "2:92": "Sub-location",
  "2:95": "Province-State",
  "2:100": "Country-PrimaryLocationCode",
  "2:101": "Country-PrimaryLocationName",
  "2:103": "OriginalTransmissionReference",
  "2:105": "Headline",
  "2:110": "Credit",
  "2:115": "Source",
  "2:116": "CopyrightNotice",
  "2:118": "Contact",
  "2:120": "Caption-Abstract",
  "2:122": "Writer-Editor",
};

/** IIM datasets that identify a person (removed by the "author" cleaning option). */
export const IIM_PERSONAL = ["2:80", "2:85", "2:118", "2:122"];

export function iimName(d: IimDataset): string {
  return IIM_NAMES[`${d.record}:${d.dataset}`] ?? `Dataset ${d.record}:${d.dataset}`;
}

export interface IimRecord {
  name: string;
  key: string;
  value: string;
}

/**
 * Read record-2 datasets. Text is decoded as UTF-8 when valid (whether or not
 * 1:90 declares it, since many writers omit the declaration) and as Latin-1
 * otherwise.
 */
export function readIptcFromIrb(irb: Uint8Array): IimRecord[] {
  const res = parseIrb(irb).find((r) => r.id === IRB_IPTC);
  if (!res) return [];
  return parseIim(res.data)
    .filter((d) => d.record === 2 && d.dataset !== 0)
    .map((d) => ({ name: iimName(d), key: `${d.record}:${d.dataset}`, value: decodeText(d.data) }));
}
