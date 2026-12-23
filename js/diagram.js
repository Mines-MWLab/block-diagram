// The diagram: blocks, connections, their geometry and their drawing as SVG. Nothing in here touches the page, except
// for measuring text. The sizes follow desktop/block_diagram.py, so a file looks the same in both programs.
"use strict";

const FORMAT = "piclab-block-diagram", VERSION = 1, GRID = 10;
const SIDE_VEC = { L: [-1, 0], R: [1, 0], T: [0, -1], B: [0, 1] };
const PORT_COLOUR = { opt: "#C0392B", rf: "#1F5FA8", dc: "#557A2B", any: "#555555" };
const SELECT = "#E08A00", INK = "#1E1E1E";
const FONT_FAMILY = "'Segoe UI', 'Open Sans', 'Helvetica Neue', Arial, sans-serif";
// Size, bold, height of a line and of its part above the baseline, as the desktop program measures Segoe UI.
const FONTS = {
  title: [12, true, 15, 12], note: [11, false, 13, 11], port: [9, false, 12, 10], label: [10, false, 12, 10],
  text: [13, true, 17, 14], head: [20, true, 28, 23], desc: [12, false, 15, 12],
};

// ---------------------------------------------------------------- helpers

const has = (table, key) => Object.prototype.hasOwnProperty.call(table, key);
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), v => v.toString(16).padStart(2, "0")).join("");
const snap = (v, step = GRID) => Math.floor(v / step + 0.5) * step;
const ceil20 = v => Math.ceil(v / 20 - 1e-9) * 20;
const esc = text => String(text).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const n2 = v => String(Math.round(v * 100) / 100);
const clone = data => JSON.parse(JSON.stringify(data));
const unite = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
const grow = (b, m) => [b[0] - m, b[1] - m, b[2] + m, b[3] + m];
const inBox = (b, x, y) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];

const lineHeight = key => FONTS[key][2];
const textWidth = (() => {
  const canvas = document.createElement("canvas").getContext("2d"), known = new Map();
  return (text, key) => {
    const id = key + "|" + text;
    if (!known.has(id)) {
      if (known.size > 5000) known.clear();
      canvas.font = `${FONTS[key][1] ? "bold " : ""}${FONTS[key][0]}px ${FONT_FAMILY}`;
      known.set(id, canvas.measureText(text).width);
    }
    return known.get(id);
  };
})();

/** Split text into lines no wider than `width`, keeping the user's own line breaks. */
function wrap(text, key, width) {
  const lines = [];
  width = Math.max(width, 10);
  for (const part of text.split("\n")) {
    let line = "";
    for (const word of part.trim().split(/\s+/)) {
      if (line && textWidth(line + " " + word, key) <= width) {
        line += " " + word;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      for (const c of word) {                                  // a word wider than the line is cut anywhere
        if (line && textWidth(line + c, key) > width) {
          lines.push(line);
          line = "";
        }
        line += c;
      }
    }
    lines.push(line);
  }
  return lines;
}

/** Returns the SVG of the lines. align: start | middle | end inside x .. x + w. */
function drawLines(lines, key, x, y, w, align, fill) {
  const [size, bold, height, ascent] = FONTS[key], at = { start: x, middle: x + w / 2, end: x + w }[align];
  return lines.map((line, n) => line && `<text x="${n2(at)}" y="${n2(y + n * height + ascent)}" `
    + `font-size="${size}"${bold ? ' font-weight="700"' : ""} text-anchor="${align}" fill="${fill}">${esc(line)}</text>`)
    .join("");
}

function darker(colour, percent) {
  return "#" + [1, 3, 5].map(n => Math.round(parseInt(colour.slice(n, n + 2), 16) * 100 / percent)
    .toString(16).padStart(2, "0")).join("");
}

const isElectrical = kind => kind === "rf" || kind === "dc";
/** Optical ports only take optical ports. RF and control / DC may be mixed (both are electrical). */
const compatible = (a, b) => a === "any" || b === "any" || a === b || (isElectrical(a) && isElectrical(b));
const wireKind = (a, b) => ({ opt: "fiber", rf: "rf", dc: "dc", any: "any" })[a === "any" ? b : a];
/** True if the connection type chosen for a wire still agrees with its two ports. */
function wireFits(wire, a, b) {
  if (!compatible(a, b)) return false;
  const optical = wire === "fiber" || wire === "beam";
  return a === "opt" || b === "opt" ? optical : !(optical && (isElectrical(a) || isElectrical(b)));
}

function newBlock(family, name) {
  const [, glyph, ports] = LIBRARY[family].find(entry => entry[0] === name);
  const domain = GENERIC_DOMAIN[name] || family;
  const block = {
    type: name, title: name, note: "", show_note: true, domain, shape: DOMAIN_SHAPE[domain], glyph,
    x: 0, y: 0, w: 120, h: 60, angle: 0, mirror: false,
    ports: ports.split(";").filter(e => e.trim()).map((entry, n) => {
      const [label, kind, side, dir] = entry.trim().split(/\s+/);
      return { id: "p" + (n + 1), name: label === "-" ? "" : label, kind, side, dir };
    }),
  };
  if (block.ports.some(q => q.name && "LR".includes(q.side))) block.w = 160;  // room for the port names beside the title
  if (name === "Text label") Object.assign(block, { title: "Text", shape: "text", w: 160, h: 20 });
  if (name === "Frame") Object.assign(block, { title: "Group name", shape: "frame", w: 400, h: 240 });
  return block;
}

// ---------------------------------------------------------------- shapes (unit square, centred on 0, 0)

const CORNERS = {
  triangle: [[-.5, -.5], [.5, 0], [-.5, .5]],
  diamond: [[0, -.5], [.5, 0], [0, .5], [-.5, 0]],
  hexagon: [[-.35, -.5], [.35, -.5], [.5, 0], [.35, .5], [-.35, .5], [-.5, 0]],
  parallelogram: [[-.35, -.5], [.5, -.5], [.35, .5], [-.5, .5]],
  cylinder: [...Array(25).keys()].map(n => [-.5 * Math.cos(n * Math.PI / 24), -.41 - .09 * Math.sin(n * Math.PI / 24)])
    .concat([...Array(25).keys()].map(n => [.5 * Math.cos(n * Math.PI / 24), .41 + .09 * Math.sin(n * Math.PI / 24)])),
};
// Part of the unit box that text may fill: left, top, right, bottom.
const TEXT_BOX = {
  ellipse: [-.36, -.36, .36, .36], triangle: [-.48, -.26, .04, .26], diamond: [-.27, -.27, .27, .27],
  hexagon: [-.4, -.4, .4, .4], parallelogram: [-.37, -.5, .37, .5], cylinder: [-.5, -.3, .5, .42],
};

// ---------------------------------------------------------------- blocks

/** One block. `d` is the object that goes into the file; d.x, d.y is the block's centre. */
class Block {
  constructor(data) {
    this.d = data;
    this.rebuild();
  }

  /** Turn and mirror a point the way the symbol, the shape and the text area are. */
  turned([x, y]) {
    const a = this.d.angle * Math.PI / 180, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a));
    return [(this.d.mirror ? -1 : 1) * (x * c - y * s), x * s + y * c];
  }

  /** Recompute size, text and ports after any change of the data. */
  rebuild() {
    const d = this.d, sides = {};
    for (const s in SIDES) sides[s] = d.ports.filter(q => q.side === s);
    this.w = Math.max(Math.trunc(d.w), 40, 20 * Math.max(sides.T.length, sides.B.length));
    const note = d.show_note ? d.note.trim() : "", titleKey = d.shape === "text" ? "text" : "title";
    const labelRoom = s => Math.max(0, ...sides[s].filter(q => q.name).map(q => textWidth(q.name, "port") + 5));
    if (d.shape === "frame") {
      this.h = Math.max(Math.trunc(d.h), 40);
      this.titleLines = wrap(d.title, "title", this.w - 16);
      this.noteLines = note ? wrap(note, "note", this.w - 16) : [];
      this.hasGlyph = false;
    } else {
      const box = TEXT_BOX[d.shape] || [-.5, -.5, .5, .5];
      const [p, q] = [this.turned([box[0], box[1]]), this.turned([box[2], box[3]])];
      const unit = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])];
      this.hasGlyph = has(GLYPHS, d.glyph) && d.shape !== "text";
      const sideRoom = Math.max(labelRoom("L"), labelRoom("R")), pad = d.shape === "text" ? 0 : 6;
      this.topRoom = sides.T.some(e => e.name) ? 10 : 0;
      this.bottomRoom = sides.B.some(e => e.name) ? 10 : 0;
      const word = Math.max(0, ...d.title.split(/\s+/).map(s => textWidth(s, titleKey))) + 2;
      this.w = Math.max(this.w, ceil20((Math.min(word, 300) + 2 * pad + 2 * sideRoom) / unit[2]));
      const inner = this.w * unit[2] - 2 * pad - 2 * sideRoom;
      this.titleLines = d.title.trim() ? wrap(d.title, titleKey, inner) : [];
      this.noteLines = note ? wrap(note, "note", inner) : [];
      this.textH = (this.hasGlyph ? GLYPH_H + 4 : 0) + this.titleLines.length * lineHeight(titleKey)
        + this.noteLines.length * lineHeight("note");
      const need = (this.textH + this.topRoom + this.bottomRoom + (d.shape === "text" ? 0 : 8)) / unit[3];
      this.h = ceil20(Math.max(Math.trunc(d.h), need, 20 * Math.max(sides.L.length, sides.R.length), 20));
      this.textBox = [unit[0] * this.w, unit[1] * this.h, unit[2] * this.w, unit[3] * this.h];
    }
    this.ports = new Map();
    for (const s in sides) {
      const [vx, vy] = SIDE_VEC[s], count = sides[s].length, length = vx ? this.h : this.w;
      const step = Math.min(40, Math.max(20, Math.floor(Math.floor(length / Math.max(count, 1)) / 20) * 20));
      sides[s].forEach((q, n) => {
        const offset = (n - (count - 1) / 2) * step;
        this.ports.set(q.id, { block: this, d: q, x: vx * this.w / 2 + Math.abs(vy) * offset,
          y: vy * this.h / 2 + Math.abs(vx) * offset });
      });
    }
  }

  box() {
    return [this.d.x - this.w / 2, this.d.y - this.h / 2, this.d.x + this.w / 2, this.d.y + this.h / 2];
  }

  turn() {
    this.d.angle = (this.d.angle + (this.d.mirror ? 270 : 90)) % 360;
    this.movePorts({ L: "T", T: "R", R: "B", B: "L" });
  }

  flip() {
    this.d.mirror = !this.d.mirror;
    this.movePorts({ L: "R", R: "L", T: "T", B: "B" });
  }

  movePorts(table) {
    for (const q of this.d.ports) q.side = table[q.side];
    this.rebuild();
  }

  outline(attributes) {
    const { w, h } = this, shape = this.d.shape;
    if (shape === "ellipse") return `<ellipse rx="${w / 2}" ry="${h / 2}" ${attributes}/>`;
    if (CORNERS[shape]) {
      const points = CORNERS[shape].map(c => this.turned(c)).map(([x, y]) => n2(x * w) + "," + n2(y * h)).join(" ");
      return `<polygon points="${points}" ${attributes}/>`;
    }
    const r = { rounded: 12, frame: 8 }[shape] || 0;
    return `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${r}" ${attributes}/>`;
  }

  /** SVG of the block. used(port): is it connected; selected: draw the frame with the resize corner. */
  svg({ used, exporting = false, selected = false }) {
    const d = this.d, { w, h } = this, [, fill, edge] = DOMAINS[d.domain];
    const left = -w / 2, top = -h / 2, out = [];
    const ports = [...this.ports.values()].filter(q => !exporting || used(q));
    const id = `data-block="${esc(d.id)}"`;
    if (d.shape === "frame") {                                 // grab a frame by its border or title, not its inside
      out.push(this.outline(`fill="${fill}" fill-opacity=".27" stroke="${edge}" stroke-width="1.4" `
        + 'stroke-dasharray="5.6 2.8" pointer-events="none"'));
      if (!exporting) {
        out.push(this.outline('fill="none" stroke="transparent" stroke-width="10" pointer-events="stroke"'),
          `<rect x="${left}" y="${top}" width="${w}" height="${lineHeight("title") + 8}" fill="transparent"/>`);
      }
      out.push(drawLines(this.titleLines, "title", left + 8, top + 5, w - 16, "start", edge),
        drawLines(this.noteLines, "note", left + 8, top + 5 + this.titleLines.length * lineHeight("title"), w - 16,
          "start", INK));
    } else if (d.shape === "text") {
      if (!exporting) out.push(`<rect x="${left}" y="${top}" width="${w}" height="${h}" fill="transparent"/>`);
      const y = -this.textH / 2;
      out.push(drawLines(this.titleLines, "text", left, y, w, "middle", d.domain === "generic" ? INK : edge),
        drawLines(this.noteLines, "note", left, y + this.titleLines.length * lineHeight("text"), w, "middle", INK));
    } else {
      // Leads: on round or pointed shapes the port sits off the outline, so draw a short line towards it.
      for (const q of ports) {
        const [x, y] = "LR".includes(q.d.side) ? [0, q.y] : [q.x, 0];
        out.push(`<line x1="${q.x}" y1="${q.y}" x2="${x}" y2="${y}" stroke="${PORT_COLOUR[q.d.kind]}" stroke-width="1.6"/>`);
      }
      out.push(this.outline(`fill="${d.domain === "eo" ? "url(#half)" : fill}" stroke="${edge}" stroke-width="1.6"`));
      const [tx, ty, tw, th] = this.textBox;
      let y = ty + this.topRoom + (th - this.topRoom - this.bottomRoom - this.textH) / 2;
      if (this.hasGlyph) {
        const turn = DIRECTIONAL.has(d.glyph) ? ` scale(${d.mirror ? -1 : 1} 1) rotate(${d.angle})` : "";
        out.push(`<g transform="translate(${n2(tx + tw / 2)} ${n2(y + GLYPH_H / 2)})${turn}">${glyphSvg(d.glyph, edge)}</g>`);
        y += GLYPH_H + 4;
      }
      out.push(drawLines(this.titleLines, "title", tx, y, tw, "middle", INK),
        drawLines(this.noteLines, "note", tx, y + this.titleLines.length * lineHeight("title"), tw, "middle", "#3C3C3C"));
      const lift = d.shape === "rect" || d.shape === "rounded" ? 0 : 7;            // keep clear of the lead line
      for (const q of ports.filter(e => e.d.name)) {
        const [x, y0, align] = {
          L: [q.x + 5, q.y - 6 - lift, "start"], R: [q.x - 5, q.y - 6 - lift, "end"],
          T: [q.x, q.y + 3, "middle"], B: [q.x, q.y - 15, "middle"],
        }[q.d.side];
        out.push(drawLines([q.d.name], "port", x, y0, 0, align, darker(PORT_COLOUR[q.d.kind], 115)));
      }
    }
    if (selected) {
      out.push(`<rect x="${left - 3}" y="${top - 3}" width="${w + 6}" height="${h + 6}" fill="none" stroke="${SELECT}" `
        + 'stroke-width="1.6" stroke-dasharray="6.4 3.2" pointer-events="none"/>',
      `<rect class="corner" data-corner="1" x="${w / 2 - 6}" y="${h / 2 - 6}" width="10" height="10" fill="${SELECT}"/>`);
    }
    for (const q of ports) {
      const colour = PORT_COLOUR[q.d.kind], inside = used(q) ? colour : "white";
      const dot = q.d.kind === "opt" ? '<circle class="dot" r="3.2"' : '<rect class="dot" x="-3.2" y="-3.2" width="6.4" height="6.4"';
      const tip = `${q.d.name ? q.d.name + ": " : ""}${PORT_KINDS[q.d.kind]}, ${DIRECTIONS[q.d.dir].toLowerCase()}`;
      out.push(`<g transform="translate(${q.x} ${q.y})"${exporting ? "" : ` class="port" data-port="${esc(q.d.id)}"`}>`,
        exporting ? "" : `<title>${esc(tip)}\nDrag to another port to connect</title><circle r="8" fill="transparent"/>`,
        `${dot} fill="${inside}" stroke="${colour}" stroke-width="1.4"/></g>`);
    }
    const tip = d.type + (d.note.trim() && !d.show_note ? "\n" + d.note.trim() : "");
    return `<g transform="translate(${d.x} ${d.y})" ${exporting ? "" : `class="block" ${id}`}>`
      + (exporting ? "" : `<title>${esc(tip)}</title>`) + out.join("") + "</g>";
  }
}

function glyphSvg(name, colour) {
  return `<g fill="none" stroke="${colour}" color="${colour}" stroke-width="1.5" stroke-linejoin="round" `
    + `stroke-linecap="round">${GLYPHS[name]}</g>`;
}

// ---------------------------------------------------------------- connections

/** One connection. Bend points added by the user are in d.via; without them the route is automatic. */
class Wire {
  constructor(data, diagram) {
    this.d = data;
    this.diagram = diagram;
    this.legs = [];
    this.points = [];
  }

  ends() {
    return [this.d.a, this.d.b].map(([block, port]) => this.diagram.blocks.get(block)?.ports.get(port));
  }

  reroute(obstacles = [], lanes = [], thorough = false) {
    const [a, b] = this.ends();
    const at = q => [q.block.d.x + q.x, q.block.d.y + q.y];
    const args = [at(a), SIDE_VEC[a.d.side], at(b), SIDE_VEC[b.d.side]];
    if (this.d.via.length) {
      this.legs = Routing.routeVia(...args, this.d.via);
    } else {
      const others = obstacles.filter(o => o !== a.block && o !== b.block).map(o => o.box());
      this.legs = [Routing.route(...args, a.block.box(), b.block.box(), others, lanes, thorough)];
    }
    this.points = Routing.simplify(this.legs.flat());
    this.placeLabel();
  }

  segments() {
    return this.points.slice(1).map((q, n) => [this.points[n], q]);
  }

  /** Text above the longest horizontal piece, or beside the longest vertical one. */
  placeLabel() {
    this.labelLines = [];
    this.labelBox = null;
    const note = this.d.note.trim();
    if (!note) return;
    const length = ([p, q]) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]);
    const [[x0, y0], [x1, y1]] = this.segments().reduce((s, t) => (length(t) > length(s) ? t : s));
    const horizontal = y0 === y1;
    this.labelLines = wrap(note, "label", horizontal ? Math.max(50, Math.abs(x1 - x0) - 16) : 120);
    const w = Math.max(...this.labelLines.map(s => textWidth(s, "label"))) + 6;
    const h = lineHeight("label") * this.labelLines.length;
    const x = horizontal ? (x0 + x1) / 2 - w / 2 : x0 + 5, y = horizontal ? y0 - h - 3 : (y0 + y1) / 2 - h / 2;
    this.labelBox = [x, y, x + w, y + h];
  }

  box() {
    const xs = this.points.map(p => p[0]), ys = this.points.map(p => p[1]);
    const box = grow([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], 10);
    return this.labelBox ? unite(box, this.labelBox) : box;
  }

  viaAt(x, y) {
    return this.d.via.findIndex(v => Math.abs(v[0] - x) <= 7 && Math.abs(v[1] - y) <= 7);
  }

  legAt(x, y) {
    const near = (v, p, q) => v - Math.min(Math.max(v, Math.min(p, q)), Math.max(p, q));
    const distances = this.legs.map(leg => Math.min(1e9, ...leg.slice(1).map((q, n) =>
      Math.hypot(near(x, leg[n][0], q[0]), near(y, leg[n][1], q[1])))));
    return distances.indexOf(Math.min(...distances));
  }

  svg({ exporting = false, selected = false }) {
    const [, plain, style] = WIRE_KINDS[this.d.kind], colour = selected ? SELECT : plain, width = selected ? 2.4 : 1.8;
    const line = this.points.map(p => n2(p[0]) + "," + n2(p[1])).join(" "), out = [];
    if (!exporting) out.push(`<polyline points="${line}" fill="none" stroke="transparent" stroke-width="10"/>`);
    out.push(`<polyline points="${line}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linejoin="round"`
      + `${style === "dash" ? ` stroke-dasharray="${4 * width} ${3 * width}"` : ""}/>`);
    const head = (start, tip) => {
      const [dx, dy] = Routing.direction(start, tip);
      const x = tip[0] - 4 * dx, y = tip[1] - 4 * dy;          // stop at the port marker
      out.push(`<polygon points="${n2(x)},${n2(y)} ${n2(x - 9 * dx - 4 * dy)},${n2(y - 9 * dy + 4 * dx)} `
        + `${n2(x - 9 * dx + 4 * dy)},${n2(y - 9 * dy - 4 * dx)}" fill="${colour}"/>`);
    };
    const p = this.points, arrow = this.d.arrow;
    if (arrow === "forward" || arrow === "both") head(p[p.length - 2], p[p.length - 1]);
    if (arrow === "back" || arrow === "both") head(p[1], p[0]);
    if (this.labelBox) {
      const [l, t, r, b] = this.labelBox;
      out.push(`<rect x="${n2(l)}" y="${n2(t)}" width="${n2(r - l)}" height="${n2(b - t)}" fill="white" fill-opacity=".84"/>`,
        drawLines(this.labelLines, "label", l, t, r - l, "middle", darker(colour, 120)));
    }
    if (selected) {
      for (const [x, y] of this.d.via) {
        out.push(`<rect x="${x - 4}" y="${y - 4}" width="8" height="8" fill="white" stroke="${colour}" stroke-width="1.4"/>`);
      }
    }
    return `<g${exporting ? "" : ` class="wire" data-wire="${esc(this.d.id)}"`}>${out.join("")}</g>`;
  }
}

// ---------------------------------------------------------------- diagram

class Diagram {
  constructor(content) {
    this.info = { title: content.title, description: content.description };
    this.blocks = new Map(content.blocks.map(d => [d.id, new Block(d)]));
    this.wires = new Map(content.wires.map(d => [d.id, new Wire(d, this)]));
    this.routeAll();
  }

  toData() {
    return { ...this.info, blocks: [...this.blocks.values()].map(b => b.d), wires: [...this.wires.values()].map(w => w.d) };
  }

  obstacles() {
    return [...this.blocks.values()].filter(b => b.d.shape !== "frame");
  }

  routeAll() {
    const ends = w => [w.d.a.join("\n"), w.d.b.join("\n")];
    this.used = new Set([...this.wires.values()].flatMap(ends));
    const obstacles = this.obstacles(), done = [];
    for (const w of [...this.wires.values()].sort((v, u) => !v.d.via.length - !u.d.via.length)) {
      const mine = ends(w);
      const lanes = done.filter(o => !ends(o).some(e => mine.includes(e))).flatMap(o => o.segments());
      w.reroute(obstacles, lanes, true);
      done.push(w);
    }
  }

  /** Quick update while the mouse is moving: only the wires of these blocks. */
  routeBlocks(ids) {
    const obstacles = this.obstacles();
    for (const w of this.wires.values()) if (ids.has(w.d.a[0]) || ids.has(w.d.b[0])) w.reroute(obstacles);
  }

  portUsed(q) {
    return this.used.has(q.block.d.id + "\n" + q.d.id);
  }

  /** Delete these blocks and wires, and every wire that ends on one of the blocks. */
  remove(ids) {
    for (const [id, w] of this.wires) if (ids.has(id) || ids.has(w.d.a[0]) || ids.has(w.d.b[0])) this.wires.delete(id);
    for (const id of ids) this.blocks.delete(id);
    this.routeAll();
  }

  /** After the ports of a block were edited: drop wires whose port is gone or no longer fits. Returns how many. */
  fixWires(block) {
    let dropped = 0;
    for (const [id, w] of this.wires) {
      if (w.d.a[0] !== block.d.id && w.d.b[0] !== block.d.id) continue;
      const [a, b] = w.ends();
      if (!a || !b || !compatible(a.d.kind, b.d.kind)) {
        this.wires.delete(id);
        dropped++;
      } else if (!wireFits(w.d.kind, a.d.kind, b.d.kind)) {
        w.d.kind = wireKind(a.d.kind, b.d.kind);
      }
    }
    this.routeAll();
    return dropped;
  }

  /** Connect two ports. Returns [wire or null, message]. */
  connect(a, b) {
    const same = (q, end) => q.block.d.id === end[0] && q.d.id === end[1];
    if (!compatible(a.d.kind, b.d.kind)) {
      return [null, "Not connected: one port is optical, the other is electrical. "
        + "Put a photodetector, modulator or generic optical + RF block in between."];
    }
    for (const w of this.wires.values()) {
      if ((same(a, w.d.a) && same(b, w.d.b)) || (same(b, w.d.a) && same(a, w.d.b))) {
        return [null, "These two ports are already connected."];
      }
    }
    const da = a.d.dir, db = b.d.dir;
    if ((da === "in" && db !== "in") || (db === "out" && da !== "out")) [a, b] = [b, a];  // from output to input
    const wire = new Wire({ id: newId(), a: [a.block.d.id, a.d.id], b: [b.block.d.id, b.d.id],
      kind: wireKind(a.d.kind, b.d.kind), arrow: "forward", note: "", via: [] }, this);
    this.wires.set(wire.d.id, wire);
    this.routeAll();
    return [wire, da === db && da !== "io" ? `Connected, but both ports are ${da === "in" ? "inputs" : "outputs"}.` : ""];
  }

  /** Box around everything, or null for an empty sheet. */
  bounds() {
    const boxes = [...this.blocks.values()].map(b => grow(b.box(), 6)).concat([...this.wires.values()].map(w => w.box()));
    return boxes.length ? boxes.reduce(unite) : null;
  }

  svg({ exporting = false, selection = new Set() } = {}) {
    const used = q => this.portUsed(q), blocks = [...this.blocks.values()];
    const draw = b => b.svg({ used, exporting, selected: selection.has(b.d.id) });
    return blocks.filter(b => b.d.shape === "frame").map(draw).join("")
      + [...this.wires.values()].map(w => w.svg({ exporting, selected: selection.has(w.d.id) })).join("")
      + blocks.filter(b => b.d.shape !== "frame").map(draw).join("");
  }
}

// Fill of the blocks that are half optical and half RF.
const SVG_DEFS = `<defs><linearGradient id="half"><stop offset=".499" stop-color="${DOMAINS.optical[1]}"/>`
  + `<stop offset=".501" stop-color="${DOMAINS.rf[1]}"/></linearGradient></defs>`;

/** Title, diagram and legend as one SVG picture. Returns { svg, width, height }, in units of 1/96 inch. */
function exportSvg(diagram, footer) {
  const margin = 24, gap = 14, body = diagram.bounds(), bw = body[2] - body[0], bh = body[3] - body[1];
  const families = new Set([...diagram.blocks.values()].filter(b => b.d.shape !== "text").map(b => b.d.domain));
  const kinds = new Set([...diagram.wires.values()].map(w => w.d.kind));
  const legend = Object.entries(DOMAINS).filter(([key]) => key !== "generic" && families.has(key))
    .map(([key, [label, fill, edge]]) => [label + " block", edge, key === "eo" ? "url(#half)" : fill, true])
    .concat(Object.entries(WIRE_KINDS).filter(([key]) => kinds.has(key))
      .map(([, [label, colour, style]]) => [label, colour, style, false]));
  const legendW = legend.reduce((sum, e) => sum + 58 + textWidth(e[0], "label"), 0);
  const width = Math.max(bw, legendW + textWidth(footer, "label") + 20, 360);
  const { title, description } = diagram.info;
  const titleLines = title.trim() ? wrap(title, "head", width) : [];
  const textLines = description.trim() ? wrap(description.trim(), "desc", width) : [];
  let head = titleLines.length * lineHeight("head") + textLines.length * lineHeight("desc");
  head += head ? gap : 0;
  const W = Math.ceil(width + 2 * margin), H = Math.ceil(head + bh + gap + 18 + 2 * margin);
  const out = [`<rect width="${W}" height="${H}" fill="white"/>`,
    drawLines(titleLines, "head", margin, margin, width, "start", INK),
    drawLines(textLines, "desc", margin, margin + titleLines.length * lineHeight("head"), width, "start", INK),
    `<g transform="translate(${n2(margin + (width - bw) / 2 - body[0])} ${n2(margin + head - body[1])})">`,
    diagram.svg({ exporting: true }), "</g>"];
  let x = margin;
  const y = margin + head + bh + gap;
  for (const [label, colour, style, block] of legend) {
    out.push(block ? `<rect x="${n2(x)}" y="${n2(y + 2)}" width="32" height="12" fill="${style}" stroke="${colour}" stroke-width="1.8"/>`
      : `<line x1="${n2(x)}" y1="${n2(y + 8)}" x2="${n2(x + 32)}" y2="${n2(y + 8)}" stroke="${colour}" stroke-width="1.8"`
        + `${style === "dash" ? ' stroke-dasharray="7.2 5.4"' : ""}/>`,
    drawLines([label], "label", x + 40, y + 1, 0, "start", INK));
    x += 58 + textWidth(label, "label");
  }
  out.push(drawLines([footer], "label", margin, y + 1, width, "end", "#6B7280"));
  return { width: W, height: H, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" `
    + `viewBox="0 0 ${W} ${H}" font-family="${FONT_FAMILY}">${SVG_DEFS}${out.join("")}</svg>` };
}

// ---------------------------------------------------------------- files

/** Read a diagram from parsed JSON. Throws an Error with a readable reason if it cannot be used. */
function checkContent(content) {
  const isObject = v => v !== null && typeof v === "object" && !Array.isArray(v);
  const list = v => {
    if (v === undefined) return [];
    if (!Array.isArray(v) || !v.every(isObject)) throw new Error("The file is incomplete or damaged.");
    return v;
  };
  const whole = v => {
    if (v === null || v === "" || !Number.isFinite(Number(v))) throw new Error("The file has a position or size that is not a number.");
    return Math.trunc(Number(v));
  };
  if (!isObject(content) || content.format !== FORMAT) throw new Error("This is not a block diagram file.");
  if ((content.version || 0) > VERSION) throw new Error("This file was saved by a newer version of the program.");
  const out = { title: String(content.title ?? ""), description: String(content.description ?? ""), blocks: [], wires: [] };
  const ports = new Set(), ids = new Set();
  const claim = id => {
    if (id === undefined || ids.has(String(id))) throw new Error("The file has a block or connection without its own id.");
    ids.add(String(id));
    return String(id);
  };
  for (const d of list(content.blocks)) {
    const b = { ...newBlock("generic", "Generic block"), ...clone(d) };
    b.id = claim(b.id);
    for (const key of ["x", "y", "w", "h", "angle"]) b[key] = whole(b[key]);
    for (const key of ["type", "title", "note", "glyph"]) b[key] = String(b[key]);
    for (const key of ["show_note", "mirror"]) b[key] = Boolean(b[key]);
    if (b.angle % 90) throw new Error(`Block "${b.title}" has an unknown orientation.`);
    if (!has(SHAPES, b.shape) || !has(DOMAINS, b.domain)) throw new Error(`Block "${b.title}" has an unknown shape or family.`);
    for (const q of list(b.ports)) {
      if (!has(PORT_KINDS, q.kind) || !has(SIDES, q.side) || !has(DIRECTIONS, q.dir)) {
        throw new Error(`Block "${b.title}" has an unknown port type.`);
      }
      q.id = String(q.id);
      q.name = String(q.name);
      ports.add(b.id + "\n" + q.id);
    }
    out.blocks.push(b);
  }
  for (const d of list(content.wires)) {
    const w = { arrow: "forward", note: "", via: [], ...clone(d) };
    w.id = claim(w.id);
    w.note = String(w.note);
    for (const end of ["a", "b"]) {
      if (!Array.isArray(w[end]) || !ports.has(w[end].join("\n")) || !has(WIRE_KINDS, w.kind)) {
        throw new Error("A connection points to a block or port that is not in the file.");
      }
      w[end] = w[end].map(String);
    }
    if (!Array.isArray(w.via) || !w.via.every(v => Array.isArray(v) && v.length === 2)) {
      throw new Error("A connection has a damaged bend point.");
    }
    w.via = w.via.map(v => v.map(whole));
    out.wires.push(w);
  }
  return out;
}

function parseFile(text) {
  let raw;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("The file is damaged or is not a block diagram.");
  }
  return checkContent(raw);
}

const twoDigits = v => String(v).padStart(2, "0");
const dateText = t => [t.getFullYear(), twoDigits(t.getMonth() + 1), twoDigits(t.getDate())].join("-");
const timeText = t => [t.getHours(), t.getMinutes(), t.getSeconds()].map(twoDigits).join(":");

function fileText(content) {
  const now = new Date();
  return JSON.stringify({ format: FORMAT, version: VERSION, saved: dateText(now) + " " + timeText(now), ...content }, null, 1);
}
