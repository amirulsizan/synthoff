/**
 * A small, namespace-aware XML parser for XMP packets.
 *
 * - Works in Web Workers (no DOMParser dependency).
 * - Never expands DTD entities (immune to entity-expansion attacks); only the
 *   five predefined entities and numeric character references are decoded.
 * - Records source ranges for every element and attribute so callers can
 *   remove properties with minimal, exact edits.
 */

export interface XmlAttr {
  name: string;
  prefix: string;
  local: string;
  ns: string;
  value: string;
  /** Range of `name="value"` in the source. */
  start: number;
  end: number;
}

export interface XmlText {
  type: "text";
  value: string;
  start: number;
  end: number;
}

export interface XmlElement {
  type: "element";
  name: string;
  prefix: string;
  local: string;
  ns: string;
  attrs: XmlAttr[];
  children: XmlNode[];
  /** Namespace declarations made on this element (prefix → URI). */
  nsDecls: Record<string, string>;
  /** Full range in source, from `<` of the start tag to `>` of the end tag. */
  start: number;
  end: number;
  parent: XmlElement | null;
}

export type XmlNode = XmlElement | XmlText;

export class XmlError extends Error {
  constructor(message: string, readonly position: number) {
    super(`${message} (at offset ${position})`);
  }
}

export const XML_NS = "http://www.w3.org/XML/1998/namespace";

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

export function decodeEntities(s: string): string {
  if (s.indexOf("&") < 0) return s;
  return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (m, ent: string) => {
    if (ent[0] === "#") {
      const code = ent[1] === "x" ? Number.parseInt(ent.slice(2), 16) : Number.parseInt(ent.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[ent] ?? m;
  });
}

export function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const NAME_RE = /[A-Za-z_:À-￿][\w.:\-·À-￿]*/y;
const MAX_DEPTH = 256;
const MAX_LENGTH = 32 * 1024 * 1024;

export function parseXml(src: string): XmlElement {
  if (src.length > MAX_LENGTH) throw new XmlError("XML document too large", 0);
  let pos = 0;
  const len = src.length;
  // Synthetic document root so multiple top-level nodes are tolerated.
  const doc: XmlElement = {
    type: "element", name: "#document", prefix: "", local: "#document", ns: "",
    attrs: [], children: [], nsDecls: { xml: XML_NS }, start: 0, end: len, parent: null,
  };
  let current = doc;
  let depth = 0;

  const readName = (): string => {
    NAME_RE.lastIndex = pos;
    const m = NAME_RE.exec(src);
    if (!m) throw new XmlError("Expected a name", pos);
    pos += m[0].length;
    return m[0];
  };
  const skipWs = () => {
    while (pos < len && /\s/.test(src[pos])) pos += 1;
  };
  const resolve = (el: XmlElement | null, prefix: string): string => {
    for (let e = el; e; e = e.parent) {
      if (prefix in e.nsDecls) return e.nsDecls[prefix];
    }
    return prefix === "" ? "" : "";
  };
  const split = (name: string): [string, string] => {
    const i = name.indexOf(":");
    return i < 0 ? ["", name] : [name.slice(0, i), name.slice(i + 1)];
  };

  while (pos < len) {
    const lt = src.indexOf("<", pos);
    if (lt < 0) {
      if (src.slice(pos).trim()) current.children.push({ type: "text", value: decodeEntities(src.slice(pos)), start: pos, end: len });
      break;
    }
    if (lt > pos) {
      current.children.push({ type: "text", value: decodeEntities(src.slice(pos, lt)), start: pos, end: lt });
    }
    pos = lt;
    if (src.startsWith("<?", pos)) {
      const e = src.indexOf("?>", pos);
      if (e < 0) throw new XmlError("Unterminated processing instruction", pos);
      pos = e + 2;
      continue;
    }
    if (src.startsWith("<!--", pos)) {
      const e = src.indexOf("-->", pos);
      if (e < 0) throw new XmlError("Unterminated comment", pos);
      pos = e + 3;
      continue;
    }
    if (src.startsWith("<![CDATA[", pos)) {
      const e = src.indexOf("]]>", pos);
      if (e < 0) throw new XmlError("Unterminated CDATA section", pos);
      current.children.push({ type: "text", value: src.slice(pos + 9, e), start: pos, end: e + 3 });
      pos = e + 3;
      continue;
    }
    if (src.startsWith("<!", pos)) {
      // DOCTYPE or other declaration: skipped, never interpreted.
      let depthBr = 0;
      let i = pos + 2;
      for (; i < len; i += 1) {
        if (src[i] === "[") depthBr += 1;
        else if (src[i] === "]") depthBr -= 1;
        else if (src[i] === ">" && depthBr <= 0) break;
      }
      pos = i + 1;
      continue;
    }
    if (src.startsWith("</", pos)) {
      pos += 2;
      const name = readName();
      skipWs();
      if (src[pos] !== ">") throw new XmlError("Malformed end tag", pos);
      pos += 1;
      if (name !== current.name) throw new XmlError(`Mismatched end tag </${name}>, expected </${current.name}>`, pos);
      current.end = pos;
      current = current.parent ?? doc;
      depth -= 1;
      continue;
    }
    // Start tag
    const start = pos;
    pos += 1;
    const name = readName();
    const rawAttrs: { name: string; value: string; start: number; end: number }[] = [];
    for (;;) {
      skipWs();
      if (pos >= len) throw new XmlError("Unterminated start tag", start);
      if (src[pos] === ">" || src.startsWith("/>", pos)) break;
      const aStart = pos;
      const aName = readName();
      skipWs();
      if (src[pos] !== "=") throw new XmlError(`Expected '=' after attribute ${aName}`, pos);
      pos += 1;
      skipWs();
      const q = src[pos];
      if (q !== '"' && q !== "'") throw new XmlError("Expected quoted attribute value", pos);
      const vEnd = src.indexOf(q, pos + 1);
      if (vEnd < 0) throw new XmlError("Unterminated attribute value", pos);
      rawAttrs.push({ name: aName, value: decodeEntities(src.slice(pos + 1, vEnd)), start: aStart, end: vEnd + 1 });
      pos = vEnd + 1;
    }
    const selfClosing = src.startsWith("/>", pos);
    pos += selfClosing ? 2 : 1;

    const nsDecls: Record<string, string> = {};
    for (const a of rawAttrs) {
      if (a.name === "xmlns") nsDecls[""] = a.value;
      else if (a.name.startsWith("xmlns:")) nsDecls[a.name.slice(6)] = a.value;
    }
    const [prefix, local] = split(name);
    const el: XmlElement = {
      type: "element", name, prefix, local, ns: "", attrs: [], children: [], nsDecls,
      start, end: pos, parent: current,
    };
    el.ns = resolve(el, prefix);
    el.attrs = rawAttrs
      .filter((a) => a.name !== "xmlns" && !a.name.startsWith("xmlns:"))
      .map((a) => {
        const [ap, al] = split(a.name);
        // Unprefixed attributes have no namespace (XML Namespaces §6.2).
        return { ...a, prefix: ap, local: al, ns: ap ? resolve(el, ap) : "" };
      });
    current.children.push(el);
    if (!selfClosing) {
      depth += 1;
      if (depth > MAX_DEPTH) throw new XmlError("XML nesting too deep", pos);
      current = el;
    }
  }
  if (current !== doc) throw new XmlError(`Unclosed element <${current.name}>`, len);
  return doc;
}

export function elementChildren(el: XmlElement): XmlElement[] {
  return el.children.filter((c): c is XmlElement => c.type === "element");
}

export function textContent(el: XmlElement): string {
  let s = "";
  for (const c of el.children) s += c.type === "text" ? c.value : textContent(c);
  return s;
}

export function findFirst(el: XmlElement, ns: string, local: string): XmlElement | null {
  for (const c of elementChildren(el)) {
    if (c.ns === ns && c.local === local) return c;
    const found = findFirst(c, ns, local);
    if (found) return found;
  }
  return null;
}
