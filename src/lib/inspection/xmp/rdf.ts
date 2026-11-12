/**
 * Convert an XMP RDF/XML tree into a namespace-resolved property model.
 */
import { NS, nsPrefix } from "./namespaces";
import { elementChildren, parseXml, textContent, XML_NS, type XmlElement } from "./xml";

export type XmpValue =
  | { kind: "simple"; value: string; lang?: string }
  | { kind: "array"; arrayType: "Seq" | "Bag" | "Alt"; items: XmpValue[] }
  | { kind: "struct"; fields: XmpProperty[] };

export interface XmpProperty {
  ns: string;
  prefix: string;
  local: string;
  value: XmpValue;
  /** Source range (element or attribute), used by the cleaner. */
  range: { start: number; end: number };
  form: "attribute" | "element";
}

export interface ParsedXmp {
  xml: string;
  properties: XmpProperty[];
  /** Every namespace URI declared in the packet. */
  namespaces: Record<string, string>;
  toolkit?: string;
}

const RDF = NS.rdf;

export function parseXmp(xml: string): ParsedXmp {
  const doc = parseXml(xml);
  const namespaces: Record<string, string> = {};
  const collectNs = (el: XmlElement) => {
    for (const [p, uri] of Object.entries(el.nsDecls)) if (p !== "xml") namespaces[uri] = p;
    elementChildren(el).forEach(collectNs);
  };
  collectNs(doc);

  const rdfRoot = findRdf(doc);
  const properties: XmpProperty[] = [];
  if (rdfRoot) {
    for (const desc of elementChildren(rdfRoot)) {
      if (desc.ns === RDF && desc.local === "Description") properties.push(...descriptionProps(desc));
      else properties.push(...typedNode(desc));
    }
  }
  const xmpmeta = findEl(doc, NS.x, "xmpmeta");
  const toolkit = xmpmeta?.attrs.find((a) => a.local === "xmptk")?.value;
  return { xml, properties, namespaces, toolkit };
}

function findEl(el: XmlElement, ns: string, local: string): XmlElement | null {
  for (const c of elementChildren(el)) {
    if (c.ns === ns && c.local === local) return c;
    const f = findEl(c, ns, local);
    if (f) return f;
  }
  return null;
}

function findRdf(doc: XmlElement): XmlElement | null {
  return findEl(doc, RDF, "RDF");
}

function isRdfAttr(a: { ns: string; name: string }): boolean {
  return a.ns === RDF || a.ns === XML_NS || a.name === "xmlns" || a.name.startsWith("xmlns:");
}

function descriptionProps(desc: XmlElement): XmpProperty[] {
  const props: XmpProperty[] = [];
  for (const a of desc.attrs) {
    if (isRdfAttr(a)) continue;
    props.push({
      ns: a.ns, prefix: nsPrefix(a.ns, a.prefix), local: a.local,
      value: { kind: "simple", value: a.value },
      range: { start: a.start, end: a.end }, form: "attribute",
    });
  }
  for (const c of elementChildren(desc)) props.push(propertyElement(c));
  return props;
}

/** Typed node (e.g. <stRef:Foo rdf:about="">), treated like a description. */
function typedNode(el: XmlElement): XmpProperty[] {
  return descriptionProps(el);
}

function propertyElement(el: XmlElement): XmpProperty {
  return {
    ns: el.ns, prefix: nsPrefix(el.ns, el.prefix), local: el.local,
    value: elementValue(el),
    range: { start: el.start, end: el.end }, form: "element",
  };
}

function elementValue(el: XmlElement): XmpValue {
  const lang = el.attrs.find((a) => a.ns === XML_NS && a.local === "lang")?.value;
  const resource = el.attrs.find((a) => a.ns === RDF && a.local === "resource");
  if (resource) return { kind: "simple", value: resource.value, lang };

  const parseType = el.attrs.find((a) => a.ns === RDF && a.local === "parseType")?.value;
  const kids = elementChildren(el);
  if (parseType === "Resource") {
    return { kind: "struct", fields: kids.map(propertyElement) };
  }
  if (kids.length) {
    const first = kids[0];
    if (first.ns === RDF && (first.local === "Seq" || first.local === "Bag" || first.local === "Alt")) {
      const items = elementChildren(first)
        .filter((li) => li.ns === RDF && li.local === "li")
        .map(elementValue);
      return { kind: "array", arrayType: first.local, items };
    }
    if (first.ns === RDF && first.local === "Description") {
      return { kind: "struct", fields: descriptionProps(first) };
    }
    if (first.ns === RDF && first.local === "value") {
      return { kind: "simple", value: textContent(first).trim(), lang };
    }
    return { kind: "struct", fields: kids.map(propertyElement) };
  }
  // Shorthand struct: <ns:prop stRef:a="1" stRef:b="2"/>
  const fieldAttrs = el.attrs.filter((a) => !isRdfAttr(a));
  if (fieldAttrs.length) {
    return {
      kind: "struct",
      fields: fieldAttrs.map((a) => ({
        ns: a.ns, prefix: nsPrefix(a.ns, a.prefix), local: a.local,
        value: { kind: "simple", value: a.value },
        range: { start: a.start, end: a.end }, form: "attribute" as const,
      })),
    };
  }
  return { kind: "simple", value: textContent(el).trim(), lang };
}

/** Render a value as a single human-readable string. */
export function valueToString(v: XmpValue, depth = 0): string {
  if (v.kind === "simple") return v.value;
  if (v.kind === "array") {
    const items = v.items.map((i) => valueToString(i, depth + 1)).filter(Boolean);
    return v.arrayType === "Alt" ? (items[0] ?? "") : items.join(depth ? ", " : "; ");
  }
  return `{ ${v.fields.map((f) => `${f.prefix}:${f.local}: ${valueToString(f.value, depth + 1)}`).join(", ")} }`;
}

/** All simple string values in a value (flattened). */
export function valueStrings(v: XmpValue): string[] {
  if (v.kind === "simple") return [v.value];
  if (v.kind === "array") return v.items.flatMap(valueStrings);
  return v.fields.flatMap((f) => valueStrings(f.value));
}

export function findProps(xmp: ParsedXmp | null, ns: string, local: string): XmpProperty[] {
  if (!xmp) return [];
  return xmp.properties.filter((p) => p.ns === ns && p.local === local);
}

export function firstString(xmp: ParsedXmp | null, ns: string, local: string): string | undefined {
  const p = findProps(xmp, ns, local)[0];
  return p ? valueToString(p.value) : undefined;
}

export function structField(v: XmpValue, ns: string, local: string): string | undefined {
  if (v.kind !== "struct") return undefined;
  const f = v.fields.find((x) => x.ns === ns && x.local === local);
  return f ? valueToString(f.value) : undefined;
}

export interface HistoryEvent {
  action?: string;
  when?: string;
  softwareAgent?: string;
  changed?: string;
  parameters?: string;
}

export function readHistory(xmp: ParsedXmp | null): HistoryEvent[] {
  const h = findProps(xmp, NS.xmpMM, "History")[0];
  if (!h || h.value.kind !== "array") return [];
  return h.value.items.map((item) => ({
    action: structField(item, NS.stEvt, "action"),
    when: structField(item, NS.stEvt, "when"),
    softwareAgent: structField(item, NS.stEvt, "softwareAgent"),
    changed: structField(item, NS.stEvt, "changed"),
    parameters: structField(item, NS.stEvt, "parameters"),
  }));
}
