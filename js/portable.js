// Makes an exported picture independent of this computer: plain Arial instead of the fonts of the screen, the used letters
// embedded in the file, or the text turned into shapes. Reads the Arial that is installed (Chrome and Edge only).
"use strict";

const Portable = (() => {
  const NAMES = { regular: "ArialMT", bold: "Arial-BoldMT" };

  /** A TrueType font file: outlines, widths, and a copy with only some of its letters. */
  class Font {
    constructor(buffer) {
      const v = this.v = new DataView(buffer), tag = at => String.fromCharCode(...new Uint8Array(buffer, at, 4));
      this.tables = {};
      for (let n = 0; n < v.getUint16(4); n++) {
        const at = 12 + 16 * n;
        this.tables[tag(at)] = [v.getUint32(at + 8), v.getUint32(at + 12)];
      }
      const { head, hhea, cmap, glyf } = this.tables;
      if (!glyf) throw new Error("The Arial font on this computer has an unknown format.");
      this.em = v.getUint16(head[0] + 18);
      this.longLoca = v.getInt16(head[0] + 50) === 1;
      this.metrics = v.getUint16(hhea[0] + 34);
      this.chars = new Map();
      for (let n = 0; n < v.getUint16(cmap[0] + 2); n++) {
        const at = cmap[0] + 4 + 8 * n, sub = cmap[0] + v.getUint32(at + 4);
        if (v.getUint16(at) === 3 && v.getUint16(at + 2) === 1 && v.getUint16(sub) === 4) this.readCmap(sub);
      }
    }

    readCmap(at) {
      const v = this.v, size = v.getUint16(at + 6), end = at + 14, start = end + size + 2;
      for (let n = 0; n < size; n += 2) {
        const delta = v.getUint16(start + size + n), slot = start + 2 * size + n, offset = v.getUint16(slot);
        for (let c = v.getUint16(start + n); c <= v.getUint16(end + n) && c < 0xFFFF; c++) {
          const raw = offset ? v.getUint16(slot + offset + 2 * (c - v.getUint16(start + n))) : c;
          const id = raw || !offset ? (raw + delta) & 0xFFFF : 0;
          if (id) this.chars.set(c, id);
        }
      }
    }

    metric(id) {                                               // advance width, left side bearing
      const at = this.tables.hmtx[0], n = Math.min(id, this.metrics - 1);
      return [this.v.getUint16(at + 4 * n), this.v.getInt16(id < this.metrics ? at + 4 * id + 2
        : at + 4 * this.metrics + 2 * (id - this.metrics))];
    }

    /** Position and length of a glyph in the file. */
    where(id) {
      const [loca] = this.tables.loca, offset = n => (this.longLoca ? this.v.getUint32(loca + 4 * n) : 2 * this.v.getUint16(loca + 2 * n));
      return [this.tables.glyf[0] + offset(id), offset(id + 1) - offset(id)];
    }

    /** The glyphs an accented letter is made of: { id, at (position of the id), move: [a, b, c, d, x, y] }. */
    parts(id) {
      const v = this.v, [start, length] = this.where(id), out = [];
      if (!length || v.getInt16(start) >= 0) return out;
      for (let at = start + 10, more = true; more;) {
        const flags = v.getUint16(at), part = { at: at + 2 - start, id: v.getUint16(at + 2) }, small = i => v.getInt16(i) / 16384;
        at += 4;
        const xy = flags & 1 ? [v.getInt16(at), v.getInt16(at + 2)] : [v.getInt8(at), v.getInt8(at + 1)];
        at += flags & 1 ? 4 : 2;
        let m = [1, 0, 0, 1];
        if (flags & 8) m = [small(at), 0, 0, small(at)];
        else if (flags & 0x40) m = [small(at), 0, 0, small(at + 2)];
        else if (flags & 0x80) m = [small(at), small(at + 2), small(at + 4), small(at + 6)];
        at += flags & 8 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0;
        part.move = [...m, ...(flags & 2 ? xy : [0, 0])];
        out.push(part);
        more = flags & 0x20;
      }
      return out;
    }

    /** Closed curves of a glyph, each a list of [x, y, on the curve]. */
    contours(id) {
      const v = this.v, [start, length] = this.where(id);
      if (!length) return [];
      const count = v.getInt16(start);
      if (count < 0) {
        return this.parts(id).flatMap(({ id: part, move: [a, b, c, d, e, f] }) => this.contours(part)
          .map(curve => curve.map(([x, y, on]) => [a * x + c * y + e, b * x + d * y + f, on])));
      }
      const ends = [...Array(count).keys()].map(n => v.getUint16(start + 10 + 2 * n)), total = count ? ends[count - 1] + 1 : 0;
      let at = start + 10 + 2 * count;
      at += 2 + v.getUint16(at);
      const flags = [];
      while (flags.length < total) {
        const flag = v.getUint8(at++);
        flags.push(flag);
        if (flag & 8) for (let n = v.getUint8(at++); n; n--) flags.push(flag);
      }
      const axis = (short, same) => {
        let value = 0;
        return flags.map(flag => {
          if (flag & short) value += (flag & same ? 1 : -1) * v.getUint8(at++);
          else if (!(flag & same)) {
            value += v.getInt16(at);
            at += 2;
          }
          return value;
        });
      };
      const xs = axis(2, 16), ys = axis(4, 32);
      return ends.map((end, n) => {
        const out = [];
        for (let i = n ? ends[n - 1] + 1 : 0; i <= end; i++) out.push([xs[i], ys[i], flags[i] & 1]);
        return out;
      });
    }

    knows(text) {
      return [...text].every(c => this.chars.has(c.codePointAt(0)));
    }

    /** SVG path of a line of text. align: start | middle | end. */
    path(text, x, y, size, align) {
      const scale = size / this.em, ids = [...text].map(c => this.chars.get(c.codePointAt(0)));
      x -= ids.reduce((sum, id) => sum + this.metric(id)[0], 0) * scale * { start: 0, middle: .5, end: 1 }[align];
      let out = "";
      for (const id of ids) {
        const put = p => `${+(x + p[0] * scale).toFixed(3)} ${+(y - p[1] * scale).toFixed(3)}`;
        const half = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 1];
        for (const curve of this.contours(id).filter(c => c.length > 1)) {
          const first = curve.findIndex(p => p[2]), all = first < 0 ? [half(curve[0], curve[curve.length - 1]), ...curve]
            : [...curve.slice(first), ...curve.slice(0, first)];
          out += "M" + put(all[0]);
          for (let n = 1; n <= all.length; n++) {
            const p = all[n % all.length], next = all[(n + 1) % all.length];
            if (n === all.length) break;
            if (p[2]) out += "L" + put(p);
            else {
              const to = next[2] ? next : half(p, next);
              out += `Q${put(p)} ${put(to)}`;
              if (next[2]) n++;
            }
          }
          out += "Z";
        }
        x += this.metric(id)[0] * scale;
      }
      return out;
    }

    /** A font file with only these characters, as base64. */
    subset(characters) {
      const codes = [...characters].map(c => c.codePointAt(0)).filter(c => this.chars.has(c)).sort((a, b) => a - b);
      const ids = [0, ...new Set(codes.map(c => this.chars.get(c)))].filter((id, n, all) => all.indexOf(id) === n);
      for (let n = 0; n < ids.length; n++) for (const p of this.parts(ids[n])) if (!ids.includes(p.id)) ids.push(p.id);
      const copy = (at, length) => new Uint8Array(this.v.buffer.slice(at, at + length));
      const words = list => {
        const out = new DataView(new ArrayBuffer(2 * list.length));
        list.forEach((w, n) => out.setUint16(2 * n, w & 0xFFFF));
        return new Uint8Array(out.buffer);
      };
      const wide = n => [n >>> 16, n & 0xFFFF];
      const glyphs = [], loca = [];
      let size = 0;
      for (const id of ids) {
        const [at, length] = this.where(id), bytes = new Uint8Array(length + 3 & ~3);
        bytes.set(copy(at, length));
        for (const p of this.parts(id)) new DataView(bytes.buffer).setUint16(p.at, ids.indexOf(p.id));
        loca.push(...wide(size));
        glyphs.push(bytes);
        size += bytes.length;
      }
      loca.push(...wide(size));
      const glyf = new Uint8Array(size);
      glyphs.reduce((at, bytes) => (glyf.set(bytes, at), at + bytes.length), 0);
      const table = {};
      for (const name of ["OS/2", "cvt ", "fpgm", "head", "hhea", "maxp", "name", "prep"]) {
        if (this.tables[name]) table[name] = copy(...this.tables[name]);
      }
      const edit = (name, at, value) => new DataView(table[name].buffer).setUint16(at, value);
      edit("head", 50, 1);
      edit("head", 8, 0);
      edit("head", 10, 0);
      edit("hhea", 34, ids.length);
      edit("maxp", 4, ids.length);
      const n = codes.length + 1, power = 2 ** Math.floor(Math.log2(n)), last = 0xFFFF;
      const map = [4, 16 + 8 * n, 0, 2 * n, 2 * power, Math.log2(power), 2 * (n - power), ...codes, last, 0, ...codes, last,
        ...codes.map(c => ids.indexOf(this.chars.get(c)) - c), 1, ...Array(n).fill(0)];
      Object.assign(table, { glyf, loca: words(loca), hmtx: words(ids.flatMap(id => this.metric(id))),
        cmap: words([0, 1, 3, 1, 0, 12, ...map]), post: words([3, ...Array(15).fill(0)]) });
      const names = Object.keys(table).sort(), high = 2 ** Math.floor(Math.log2(names.length));
      const sum = bytes => {
        let total = 0;
        for (let i = 0; i < bytes.length; i++) total = (total + (bytes[i] << 24 - 8 * (i % 4))) >>> 0;
        return total;
      };
      const header = [1, 0, names.length, 16 * high, Math.log2(high), 16 * (names.length - high)];
      let at = 12 + 16 * names.length;
      const starts = [];
      for (const name of names) {
        const code = i => name.charCodeAt(i), bytes = table[name];
        header.push(code(0) << 8 | code(1), code(2) << 8 | code(3), ...wide(sum(bytes)), ...wide(at), ...wide(bytes.length));
        starts.push(at);
        at += bytes.length + 3 & ~3;
      }
      const file = new Uint8Array(at);
      file.set(words(header));
      names.forEach((name, i) => file.set(table[name], starts[i]));
      new DataView(file.buffer).setUint32(starts[names.indexOf("head")] + 8, (0xB1B0AFBA - sum(file)) >>> 0);
      let text = "";
      for (const byte of file) text += String.fromCharCode(byte);
      return btoa(text);
    }
  }

  let known = null;

  /** { regular, bold }: the Arial of this computer. The browser asks the user for permission the first time. */
  async function loadFonts() {
    if (known) return known;
    if (!window.queryLocalFonts) throw new Error("Only Chrome and Edge can read the fonts of this computer.");
    const list = await window.queryLocalFonts({ postscriptNames: Object.values(NAMES) }).catch(() => []);
    const out = {};
    for (const [weight, name] of Object.entries(NAMES)) {
      const found = list.find(f => f.postscriptName === name);
      if (!found) throw new Error("The browser was not allowed to read the fonts of this computer, or Arial is not installed.");
      out[weight] = new Font(await (await found.blob()).arrayBuffer());
    }
    return known = out;
  }

  /** Rewrite an exported SVG. Returns { svg, left }, left: lines that could not become shapes. */
  function convert(source, { fonts = null, shapes = false } = {}) {
    const doc = new DOMParser().parseFromString(source, "image/svg+xml"), root = doc.documentElement;
    const used = { regular: new Set(), bold: new Set() }, ids = new Set(["half"]);
    let left = 0;
    root.removeAttribute("font-family");
    for (const e of [...root.querySelectorAll('[fill="currentColor"]')]) {               // Illustrator does not know it
      e.setAttribute("fill", e.closest("[color]").getAttribute("color"));
    }
    for (const e of root.querySelectorAll("[color]")) e.removeAttribute("color");
    for (const e of root.querySelectorAll("[data-name]")) {                               // Illustrator shows ids as layer names
      const name = e.getAttribute("data-name").trim().replace(/[^\p{L}\p{N}.-]+/gu, "_").replace(/^(?!\p{L})/u, "_");
      let id = name;
      for (let n = 2; ids.has(id); n++) id = `${name}_${n}`;
      ids.add(id);
      e.id = id;
      e.removeAttribute("data-name");
    }
    for (const e of root.querySelectorAll("text")) {
      const weight = e.getAttribute("font-weight") ? "bold" : "regular", text = e.textContent;
      if (shapes && fonts[weight].knows(text)) {
        const path = doc.createElementNS(root.namespaceURI, "path"), at = key => Number(e.getAttribute(key));
        path.setAttribute("d", fonts[weight].path(text, at("x"), at("y"), at("font-size"), e.getAttribute("text-anchor")));
        path.setAttribute("fill", e.getAttribute("fill"));
        path.setAttribute("stroke", "none");
        e.replaceWith(path);
        continue;
      }
      if (shapes) left++;
      for (const c of text) used[weight].add(c);
      // The first name is the one Illustrator itself writes, the second one is for browsers.
      e.setAttribute("font-family", `${NAMES[weight]}, Arial, Helvetica, sans-serif`);
    }
    if (fonts) {
      const faces = Object.keys(used).filter(w => used[w].size).map(w => `@font-face{font-family:Arial;font-weight:${w === "bold" ? 700 : 400};`
        + `src:url("data:font/ttf;base64,${fonts[w].subset(used[w])}") format("truetype")}`);
      if (faces.length) {
        const style = doc.createElementNS(root.namespaceURI, "style");
        style.textContent = faces.join("");
        root.prepend(style);
      }
    }
    return { svg: new XMLSerializer().serializeToString(doc), left };
  }

  return { Font, loadFonts, convert };
})();
