// The diagram: blocks, connections, their geometry and their drawing as SVG. Nothing in here touches the page, except
// for measuring text. The sizes follow desktop/block_diagram.py, so a file looks the same in both programs.
"use strict";

const FORMAT = "piclab-block-diagram", PROJECT = FORMAT + "-project", VERSION = 1, GRID = 10;
const SIDE_VEC = { L: [-1, 0], R: [1, 0], T: [0, -1], B: [0, 1] };
const PORT_COLOUR = { opt: "#C0392B", rf: "#1F5FA8", dc: "#557A2B", any: "#555555" };
const SELECT = "#E08A00", INK = "#1E1E1E", INK_LINE = "#000000";
const FONT_FAMILY = "'Segoe UI', 'Open Sans', 'Helvetica Neue', Arial, sans-serif";
/** Looks of a diagram. The chosen one is stored in the file as "theme"; files without it use the standard one.
 *  fonts: size, bold, height of a line and of its part above the baseline (standard: as the desktop program measures Segoe UI). */
const THEMES = {
  standard: {
    label: "Standard", family: FONT_FAMILY, port: PORT_COLOUR,
    fonts: {
      title: [12, true, 15, 12], note: [11, false, 13, 11], port: [9, false, 12, 10], label: [10, false, 12, 10],
      text: [13, true, 17, 14], head: [20, true, 28, 23], desc: [12, false, 15, 12],
    },
  },
  line: {
    label: "Line drawing", family: "'Helvetica Neue', Arial, Helvetica, 'Liberation Sans', sans-serif",
    port: { opt: "#D0312D", rf: "#000000", dc: "#000000", any: "#000000" },
    fonts: {
      title: [15, false, 18, 14], note: [12, false, 14, 11], port: [9, false, 12, 10], label: [12, false, 14, 11],
      text: [15, false, 18, 14], head: [20, true, 24, 19], desc: [12, false, 15, 12],
    },
  },
};
let theme = THEMES.standard;                                   // of the diagram that is open
const lineTheme = () => theme === THEMES.line;
let jumpLines = false;                                         // of the diagram that is open: small arcs where lines cross

// ---------------------------------------------------------------- helpers

const has = (table, key) => Object.prototype.hasOwnProperty.call(table, key);
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), v => v.toString(16).padStart(2, "0")).join("");
const snap = (v, step = GRID) => Math.floor(v / step + 0.5) * step;
const ceil20 = v => Math.ceil(v / 20 - 1e-9) * 20, ceil10 = v => Math.ceil(v / 10 - 1e-9) * 10;
const esc = text => String(text).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const n2 = v => String(Math.round(v * 100) / 100);
const clone = data => JSON.parse(JSON.stringify(data));
const unite = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
const grow = (b, m) => [b[0] - m, b[1] - m, b[2] + m, b[3] + m];
const inBox = (b, x, y) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];

const lineHeight = key => theme.fonts[key][2];
const textWidth = (() => {
  const canvas = document.createElement("canvas").getContext("2d"), known = new Map();
  return (text, key) => {
    const id = theme.label + "|" + key + "|" + text, [size, bold] = theme.fonts[key];
    if (!known.has(id)) {
      if (known.size > 5000) known.clear();
      canvas.font = `${bold ? "bold " : ""}${size}px ${theme.family}`;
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
  const [size, bold, height, ascent] = theme.fonts[key], at = { start: x, middle: x + w / 2, end: x + w }[align];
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

/** Arrow of a new connection. Lines of circuits have none, and neither has a line that runs into an in-line tap. */
const firstArrow = (from, to) => ((from.part && from.part !== "tap") || to.part ? "none" : "forward");

function newBlock(family, name) {
  if (family === "circuit" || has(LINE_PARTS, name)) return newCircuitBlock(name);
  const [, glyph, ports] = LIBRARY[family].find(entry => entry[0] === name);
  const domain = GENERIC_DOMAIN[name] || family;
  const block = {
    type: name, title: name.replace(" (symbol only)", ""), note: "", show_note: true, domain, shape: DOMAIN_SHAPE[domain], glyph,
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

// ---------------------------------------------------------------- line drawing theme

// In this theme some components are drawn as the bare symbol, with the title next to it. The others are plain boxes: with
// a symbol inside the title goes next to the box, without one it goes inside. These symbols only repeat the title:
const NO_SYMBOL = new Set(["pid", "phase", "box"]);
const CIRCLES = new Set(["circulator", "mixer", "phase", "sine", "sum", "vphase"]), LOOPS = new Set(["polctrl", "spool"]);
const RAYS = [...Array(8).keys()].map(n => [Math.cos(n * Math.PI / 8), Math.sin(n * Math.PI / 8)])
  .map(([x, y]) => `<polyline points="${n2(-9 - 7 * x)},${n2(-7 * y)} ${n2(-9 + 7 * x)},${n2(7 * y)}"/>`).join("");
const PEAK = [...Array(33).keys()].map(n => n - 16).map(x => x + "," + n2(9 - 18 / (1 + (x / 2.2) ** 2))).join(" ");
const LINE_GLYPHS = { laser: RAYS + '<polyline points="-9,0 17,0"/>', cavity: `<polyline points="${PEAK}"/>`,
  ...Object.fromEntries(["phase", "vphase"].map(name => [name, GLYPHS[name].replace(' font-weight="700"', "")])) };      // thin like the lines
const OPTICAL_ISOLATOR = '<polyline points="-17,0 8,0"/><polygon points="17,0 6.5,-4 6.5,4" fill="currentColor"/>';   // just an arrow
const INNER_FRAME = '<rect x="-17" y="-11" width="34" height="22" rx="2" ry="2"/>';     // a box inside the box

// Parts of the signal path. In a box resized by hand they run along with it. In others they stay level, as in earlier versions.
const IN_LINE = new Set(["atten", "cap", "polctrl", "ring", "spool", "vatten"]);

/** The box around a symbol as it is drawn, with its centre: many are much flatter than their field. turned: by a quarter. */
const glyphBoxes = new Map();
function glyphBox(art, turned) {
  if (!glyphBoxes.has(art)) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.style.cssText = "position:absolute;visibility:hidden";
    svg.innerHTML = `<g>${art}</g>`;
    document.body.append(svg);
    const { x, y, width, height } = svg.firstChild.getBBox();
    svg.remove();
    glyphBoxes.set(art, [x, y, width, height].map(v => Math.round(v * 10) / 10));
  }
  const [x, y, w, h] = glyphBoxes.get(art);
  return { x: x + w / 2, y: y + h / 2, w: Math.max(turned ? h : w, 4), h: Math.max(turned ? w : h, 4) };
}

const QUARTER = { L: "T", T: "R", R: "B", B: "L" };            // where a quarter turn puts each side
/** Turn and mirror a point the way a block is. */
function turnPoint({ angle, mirror }, [x, y]) {
  const a = angle * Math.PI / 180, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a));
  return [(mirror ? -1 : 1) * (x * c - y * s), x * s + y * c];
}

/** The side where each port of a library block is at first. */
const HOME = Object.fromEntries(Object.values(LIBRARY).flat().filter(entry => entry[2]).map(([name, , ports]) => [name,
  Object.fromEntries(ports.split(";").map((entry, n) => ["p" + (n + 1), entry.trim().split(/\s+/)[2]]))]));

/**
 * How the symbol of a block has to stand to run along with its ports, as { angle, mirror }. That is the way the block was turned,
 * unless its ports were moved by hand from left and right to top and bottom, or back.
 */
function stand(d) {
  const on = sides => d.ports.filter(q => sides.includes(q.side)), turned = d.angle % 180 !== 0;
  const path = ([a, b]) => [[a, b], [b, a]].some(([from, to]) => on(from).some(q => q.dir !== "out") && on(to).some(q => q.dir !== "in"));
  const [own, other] = turned ? ["TB", "LR"] : ["LR", "TB"];
  if (!(path(other) ? !path(own) : on(other).length && !on(own).length)) return d;
  const pairs = d.ports.map(q => [(HOME[d.type] || {})[q.id] || { in: "L", out: "R" }[q.dir], q.side]).filter(([home]) => home);
  const rate = way => pairs.reduce((sum, [home, side]) => {     // how many ports it brings from their first side to where they are
    const [x, y] = turnPoint(way, SIDE_VEC[home]), [u, v] = SIDE_VEC[side];
    return sum + x * u + y * v;
  }, 0);
  return (turned ? [0, 180] : [90, 270]).flatMap(angle => [{ angle, mirror: false }, { angle, mirror: true }])
    .reduce((a, b) => (rate(b) > rate(a) ? b : a));
}

/** Room for the names of these ports, written along their lines. */
const nameRoom = ports => Math.max(0, ...ports.filter(q => q.name).map(q => textWidth(q.name, "port") + 5));

/** How the line drawing theme shows a block: "symbol", "boxed" (symbol in a box) or "" (box with the title inside). */
function lineLook(d) {
  if (!has(GLYPHS, d.glyph) || (NO_SYMBOL.has(d.glyph) && !(d.glyph === "phase" && d.domain === "rf"))) return "";   // an EOM stays a box
  const plain = d.shape === "rect" || d.shape === "rounded", bare = CIRCLES.has(d.glyph) || LOOPS.has(d.glyph)
    || d.glyph === "amp" || d.glyph === "pd" || (d.glyph === "term" && d.domain === "rf") || d.glyph === "dcblock";
  return plain && bare && !(d.glyph === "sine" && channels(d) > 1) ? "symbol" : "boxed";
}
const channels = d => d.ports.filter(q => q.dir === "out").length;

// ---------------------------------------------------------------- blocks

// Where a text label can sit next to the block it is snapped to; without a place it keeps its own distance.
const PLACES = { T: "Above", B: "Below", L: "Left", R: "Right" };

/** One block. `d` is the object that goes into the file; d.x, d.y is the block's centre. */
class Block {
  constructor(data) {
    this.d = data;
    this.rebuild();
  }

  /** Turn and mirror a point the way the symbol, the shape and the text area are. */
  turned(point) {
    return turnPoint(this.d, point);
  }

  /** Recompute size, text and ports after any change of the data. */
  rebuild() {
    const d = this.d, sides = {};
    for (const s in SIDES) sides[s] = d.ports.filter(q => q.side === s);
    this.way = null;
    this.upright = this.sideways = false;
    if (d.part && PARTS[d.part].ports) return this.sizePart();
    if (d.circuit && d.show_circuit !== false && d.circuit.blocks.length) return this.sizeCircuit();
    if (d.shape !== "frame" && d.shape !== "text") {
      const way = stand(d);
      this.plumb = way.angle % 180 !== 0;                      // the signal runs up or down
      this.way = d.along ? way : d;
      this.upright = this.way.angle % 180 !== 0;               // and so does the symbol
    }
    this.w = Math.max(Math.trunc(d.w), d.tight ? 20 : 40, 20 * Math.max(sides.T.length, sides.B.length));
    this.look = lineTheme() && d.shape !== "frame" && d.shape !== "text" ? lineLook(d) : "";
    this.caption = null;
    const note = d.show_note ? d.note.trim() : "";
    if (this.look) {
      this.sizeLine(sides);
      this.placeCaption(sides, note);
      this.shiftCaption();
    } else if (d.shape === "frame") {
      this.h = Math.max(Math.trunc(d.h), 40);
      this.titleLines = wrap(d.title, "title", this.w - 16);
      this.noteLines = note ? wrap(note, "note", this.w - 16) : [];
      this.hasGlyph = false;
    } else {
      this.sizeText(sides, note);
      if (d.along && this.upright) {
        this.orSideways(sideways => this.sizeText(sideways ? Object.fromEntries(Object.keys(sides).map(s => [QUARTER[s], sides[s]])) : sides, note, sideways));
      }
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

  /**
   * An upright block can be made as narrow as a lying one can be low: what is written in it then reads upwards. size(true) lays it out
   * that way, size(false) level, which it is already. It turns if that saves room, or width in a block meant to be at least as high as wide.
   */
  orSideways(size) {
    const { w, h, d } = this;
    size(true);
    const wider = this.w - w, higher = this.h - h;
    if (!(wider <= 0 && higher <= 0 && wider + higher < 0) && !(wider < 0 && d.h >= d.w)) size(false);
  }

  /** Size of a block with its title inside. sideways: laid out as if the block was lying, with its sides turned to match. */
  sizeText(sides, note, sideways = false) {
    const d = this.d, plain = d.shape === "text", key = plain ? "text" : "title", pad = plain ? 0 : 6;
    const box = TEXT_BOX[d.shape] || [-.5, -.5, .5, .5], [wide, high] = sideways ? [d.h, d.w] : [d.w, d.h];
    const [p, q] = [[box[0], box[1]], [box[2], box[3]]].map(c => this.turned(c)).map(c => (sideways ? turnPoint({ angle: 90 }, c) : c));
    const unit = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])];
    this.hasGlyph = has(GLYPHS, d.glyph) && !plain && !lineTheme();
    const sideRoom = Math.max(nameRoom(sides.L), nameRoom(sides.R));
    this.topRoom = sides.T.some(e => e.name) ? 10 : 0;
    this.bottomRoom = sides.B.some(e => e.name) ? 10 : 0;
    const word = Math.max(0, ...d.title.split(/\s+/).map(s => textWidth(s, key))) + 2;
    let w = Math.max(Math.trunc(wide), d.tight ? 20 : 40, 20 * Math.max(sides.T.length, sides.B.length),
      ceil20((Math.min(word, 300) + 2 * pad + 2 * sideRoom) / unit[2]));
    if (d.along) w = (sides.L.length + sides.R.length ? ceil20 : ceil10)(w);
    const inner = w * unit[2] - 2 * pad - 2 * sideRoom;
    this.titleLines = d.title.trim() ? wrap(d.title, key, inner) : [];
    this.noteLines = note ? wrap(note, "note", inner) : [];
    this.glyphH = d.tight && this.hasGlyph ? Math.ceil(glyphBox(GLYPHS[d.glyph], !sideways && this.turnsGlyph()).h) + 2 : GLYPH_H;
    this.textH = (this.hasGlyph ? this.glyphH + 4 : 0) + this.titleLines.length * lineHeight(key) + this.noteLines.length * lineHeight("note");
    const need = (this.textH + this.topRoom + this.bottomRoom + (plain ? 0 : 8)) / unit[3];
    const h = (d.tight && !sides.T.length && !sides.B.length ? ceil10 : ceil20)(Math.max(Math.trunc(high), need, 20 * Math.max(sides.L.length, sides.R.length), 20));
    this.textBox = [unit[0] * w, unit[1] * h, unit[2] * w, unit[3] * h];
    this.sideways = sideways;
    [this.w, this.h] = sideways ? [h, w] : [w, h];
  }

  /** SVG transform that turns the symbol along the signal path. Symbols with text or a curve stay level. */
  glyphTurn() {
    const { glyph, along } = this.d, { angle, mirror } = this.way, follows = along && this.upright && this.look === "boxed";
    if (DIRECTIONAL.has(glyph) || (follows && glyph === "probe")) return ` scale(${mirror ? -1 : 1} 1) rotate(${angle})`;
    return follows && IN_LINE.has(glyph) ? " scale(-1 1) rotate(270)" : "";                    // an arrow through it keeps pointing up
  }

  turnsGlyph() {
    return this.upright && this.glyphTurn() !== "";
  }

  /** The symbol that the line drawing theme puts into a box. */
  lineArt() {
    const { glyph, ports } = this.d, arrow = glyph === "isolator" && ports.some(q => q.kind === "opt");      // the RF one keeps its usual symbol
    return (arrow ? OPTICAL_ISOLATOR : LINE_GLYPHS[glyph] || GLYPHS[glyph]).replace(INNER_FRAME, "");
  }

  /** Size of a block of the line drawing theme that has its title outside. */
  sizeLine(sides) {
    const d = this.d, count = Math.max(...Object.values(sides).map(list => list.length));
    this.titleLines = [];
    this.noteLines = [];
    this.hasGlyph = true;
    this.topRoom = sides.T.some(e => e.name) ? 10 : 0;
    this.bottomRoom = sides.B.some(e => e.name) ? 10 : 0;
    if (this.look === "symbol") {
      const s = Math.max(d.tight ? 20 : 40, ceil20(Math.trunc(d.h)), 20 * count), long = d.glyph === "pd" ? ceil20(s * .6) : ceil20(s * 1.3);
      if (d.glyph === "term") this.w = this.h = ceil20(s * .6);
      else if (d.glyph === "dcblock") [this.w, this.h] = this.upright ? [Math.max(ceil20(s * .6), 20 * count), 20] : [20, Math.max(ceil20(s * .6), 20 * count)];
      else [this.w, this.h] = d.glyph !== "pd" && !LOOPS.has(d.glyph) ? [s, s] : this.upright ? [s, long] : [long, s];
    } else if (d.tight) {                                      // resized by hand
      this.sizeSnug(sides);
      if (d.along && this.upright) this.orSideways(sideways => this.sizeSnug(sides, sideways));
    } else {
      this.w = Math.max(this.w, ceil20(46 + 2 * Math.max(nameRoom(sides.L), nameRoom(sides.R))));
      this.h = ceil20(Math.max(Math.trunc(d.h), 40, 20 * Math.max(sides.L.length, sides.R.length)));
    }
    this.textH = 0;
    this.textBox = [-this.w / 2, -this.h / 2, this.w, this.h];
  }

  /** Size of a box around a symbol, as small as symbol and port names allow. sideways: that of the lying block, turned. */
  sizeSnug(sides, sideways = false) {
    const d = this.d, g = glyphBox(this.lineArt(), !sideways && this.turnsGlyph()), least = .6;     // smaller symbols are hard to read
    const strip = ports => (ports.some(q => q.name) ? 10 : 0), [beside, above] = sideways ? [strip, nameRoom] : [nameRoom, strip];
    const room = this.room = { L: beside(sides.L), R: beside(sides.R), T: above(sides.T), B: above(sides.B) };
    const wide = 8 + least * g.w, high = 8 + least * g.h, across = room.L + room.R, down = room.T + room.B;
    const [w, h] = sideways ? [Math.min(high + across, 40), wide + down]                             // a lying box never has to be higher than 40
      : d.along && this.upright ? [Math.max(wide + across, nameRoom([...sides.T, ...sides.B]) - 5), high + down]
        : [wide + across, Math.min(high + down, 40)];
    this.w = (sides.L.length + sides.R.length ? ceil20 : ceil10)(Math.max(Math.trunc(d.w), 20, 20 * Math.max(sides.T.length, sides.B.length), w));
    this.h = (sides.T.length + sides.B.length ? ceil20 : ceil10)(Math.max(Math.trunc(d.h), 20, 20 * Math.max(sides.L.length, sides.R.length), h));
    this.sideways = sideways;
  }

  /** Size and ports of a circuit part. */
  sizePart() {
    const d = this.d, { w, h } = PARTS[d.part], ports = partPorts(d), sides = { L: [], R: [], T: [], B: [] };
    [this.w, this.h] = d.angle % 180 ? [h, w] : [w, h];
    this.look = "part";
    d.ports = ports.map(q => q.d);
    this.ports = new Map(ports.map(q => [q.d.id, { block: this, d: q.d, x: q.x, y: q.y }]));
    for (const q of d.ports) sides[q.side].push(q);
    this.caption = null;
    this.placeCaption(sides, d.show_note ? d.note.trim() : "", "note");
    if (d.part === "potentiometer" && this.caption) {          // close to the symbol, not to the box around it
      const [vx, vy] = SIDE_VEC[d.ports[2].side];
      this.caption.x += 9 * vx;
      this.caption.y += 9 * vy;
    }
    if (d.part === "terminal" && this.caption) {               // the name continues the line, on the other side of the circle
      const c = this.caption, side = OPPOSITE[d.ports[0].side];
      [c.x, c.y, c.align] = { L: [-15 - c.w, -c.h / 2, "end"], R: [15, -c.h / 2, "start"], T: [-c.w / 2, -14 - c.h, "middle"],
        B: [-c.w / 2, 14, "middle"] }[side];
    }
    this.shiftCaption();
  }

  /** Size and ports of a block that shows the circuit inside it. The ports sit level with the terminals of the circuit. */
  sizeCircuit() {
    const d = this.d, note = d.show_note ? d.note.trim() : "", sides = { L: [], R: [], T: [], B: [] };
    if (this.sheet !== d.circuit) {
      this.sheet = d.circuit;
      this.inner = new Diagram({ blocks: clone(d.circuit.blocks), wires: clone(d.circuit.wires) }, true);
    }
    for (const q of d.ports) sides[q.side].push(q);
    const ends = new Map(), boxes = [];
    for (const b of this.inner.blocks.values()) {
      if (b.d.part === "terminal") {
        const q = b.ports.get("p1"), x = b.d.x + q.x, y = b.d.y + q.y;
        ends.set(b.d.id, [x, y]);
        boxes.push([x, y, x, y]);
      } else {
        boxes.push(b.reach(q => this.inner.portUsed(q)));
      }
    }
    for (const w of this.inner.wires.values()) {
      const xs = w.points.map(p => p[0]), ys = w.points.map(p => p[1]);
      boxes.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], ...(w.labelBox ? [w.labelBox] : []));
    }
    const scale = d.scale || 1, [l, t, r, b] = boxes.reduce(unite).map(v => v * scale), MARGIN = 8 * Math.max(1, scale);
    const names = Object.fromEntries(["L", "R"].map(e => [e, Math.max(0, ...sides[e].filter(q => q.name).map(q => textWidth(q.name, "port") + 10))]));
    const pad = { L: Math.max(names.L, MARGIN), R: Math.max(names.R, MARGIN), T: sides.T.length ? 24 : MARGIN, B: sides.B.length ? 24 : MARGIN };
    // Every port sits exactly level with its terminal, so that its line is straight at any scale. Only ports that would touch are moved apart.
    const along = {};
    for (const s in sides) {
      const v = sides[s].map(q => scale * ends.get(q.id)[SIDE_VEC[s][0] ? 1 : 0]);
      for (let n = 1; n < v.length; n++) v[n] = Math.max(v[n], v[n - 1] + 12);
      along[s] = v;
    }
    const level = [...along.L, ...along.R], upright = [...along.T, ...along.B];
    const named = [...sides.L, ...sides.R].map((q, n) => level[n] - (q.name ? 16 : MARGIN));     // room for the name above its line
    /** Length and offset for what reaches from low to high. The offset puts as many ports as it can on the grid of the sheet. */
    const fit = (low, high, ports, whole) => {
      const middle = -(low + high) / 2, off = v => Math.abs(v - snap(v)) > .01;
      const [offset] = ports.map(p => middle + snap(p + middle) - (p + middle)).map(o => [o, ports.filter(p => off(p + o)).length, Math.abs(o - middle)])
        .sort((a, b) => a[1] - b[1] || a[2] - b[2])[0] || [middle];
      const long = 2 * Math.max(high + offset, -low - offset);
      return [Math.max(whole ? ceil20(long) : 2 * Math.ceil(long / 2 - 1e-9), 40), offset];
    };
    const [w, dx] = fit(Math.min(l - pad.L, ...upright.map(v => v - 10)), Math.max(r + pad.R, ...upright.map(v => v + 10)), upright, level.length);
    const [h, dy] = fit(Math.min(t - pad.T, ...named), Math.max(b + pad.B, ...level.map(v => v + MARGIN)), level, upright.length);
    [this.w, this.h] = [w, h];
    this.frame = { dx, dy, scale, natural: (r - l) / scale, pad: pad.L + pad.R };
    this.look = "circuit";
    this.ports = new Map();
    this.leads = [];
    for (const s in sides) {
      const [vx, vy] = SIDE_VEC[s];
      sides[s].forEach((q, n) => {
        const x = vx ? vx * w / 2 : along[s][n] + dx, y = vx ? along[s][n] + dy : vy * h / 2;
        this.ports.set(q.id, { block: this, d: q, x, y });
        const [u, v] = [ends.get(q.id)[0] * scale + dx, ends.get(q.id)[1] * scale + dy];
        const mid = vx ? x - vx * (pad[s] - 3) : y - vy * 21;      // a step stays clear of the name
        this.leads.push([q.kind, vx ? [[u, v], [mid, v], [mid, y], [x, y]] : [[u, v], [u, mid], [x, mid], [x, y]]]);
      });
    }
    this.titleLines = [];
    this.noteLines = [];
    this.caption = null;
    this.placeCaption(sides, note);
    this.shiftCaption();
  }

  /** Give the block another circuit. Its terminals become the ports. */
  setCircuit(sheet) {
    this.d.circuit = sheet;
    this.d.ports = circuitPorts(sheet);
    this.rebuild();
  }

  /** Move the title to where the user put it: d.titleAt is its middle, seen from the middle of the block. */
  shiftCaption() {
    const c = this.caption, at = this.d.titleAt;
    if (c && at) [c.x, c.y] = [at[0] - c.w / 2, at[1] - c.h / 2];
  }

  /** Title and note next to the block, on a side without ports. */
  placeCaption(sides, note, key = "title") {
    const title = this.d.title.trim(), { w, h } = this;
    if (!title && !note) return;
    const width = Math.max(w + 20, 130), lines = title ? wrap(title, key, width) : [], notes = note ? wrap(note, "note", width) : [];
    const cw = Math.max(...lines.map(s => textWidth(s, key)), ...notes.map(s => textWidth(s, "note")));
    const ch = lines.length * lineHeight(key) + notes.length * lineHeight("note");
    const side = ["T", "B", "R", "L"].find(s => !sides[s].length) || "corner";
    let [x, y, align] = { T: [-cw / 2, -h / 2 - ch - 5, "middle"], B: [-cw / 2, h / 2 + 5, "middle"], R: [w / 2 + 7, -ch / 2, "start"],
      L: [-w / 2 - 7 - cw, -ch / 2, "end"], corner: [w / 2 + 4, -h / 2 - ch, "start"] }[side];
    if (side === "corner" && this.look === "symbol") {         // clear of the port names on top
      x = Math.max(x, ...[...sides.T].map((q, n) => (n - (sides.T.length - 1) / 2) * 20 + 13 + textWidth(q.name, "port")));
    }
    this.caption = { lines, notes, x, y, w: cw, h: ch, align, key };
  }

  /** Where the port name of a bare symbol goes: outside, beside the line and clear of its arrowhead. */
  nameBeside(q) {
    return { L: [q.x - 4, q.y - 17, "end"], R: [q.x + 4, q.y - 17, "start"], T: [q.x + 7, q.y - 15, "start"],
      B: [q.x + 7, q.y + 3, "start"] }[q.d.side];
  }

  /** Everything that is drawn: box, title and the port names outside. */
  reach(used = () => true) {
    const names = this.look === "symbol" ? [...this.ports.values()].filter(q => q.d.name && used(q)) : [];
    return names.map(q => {
      const [x, y, align] = this.nameBeside(q), left = this.d.x + x - (align === "end" ? textWidth(q.d.name, "port") : 0);
      return [left, this.d.y + y, left + textWidth(q.d.name, "port"), this.d.y + y + lineHeight("port")];
    }).reduce(unite, this.extent());
  }

  /** The box and the title next to it. */
  extent() {
    const c = this.caption, { x, y } = this.d;
    return c ? unite(this.box(), [x + c.x, y + c.y, x + c.x + c.w, y + c.y + c.h]) : this.box();
  }

  /** Outline and symbol in the line drawing theme. */
  lineSymbol() {
    const { w, h } = this, d = this.d, name = d.glyph, pen = `stroke="${INK_LINE}" stroke-width="1.5"`;
    const optical = d.ports.some(q => q.kind === "opt") ? theme.port.opt : INK_LINE;
    const turn = this.glyphTurn();
    if (this.look === "symbol") {
      if (name === "amp") {
        const points = CORNERS.triangle.map(c => turnPoint(this.way, c)).map(([x, y]) => n2(x * w) + "," + n2(y * h)).join(" ");
        return `<polygon points="${points}" fill="white" ${pen} stroke-linejoin="round"/>`;
      }
      if (name === "pd") {                                     // flat side towards the light
        const r = Math.max(w, h) * .43;
        return `<g transform="${turn.trim()}"><path d="M${n2(-r / 2)} ${n2(-r)}A${n2(r)} ${n2(r)} 0 0 1 `
          + `${n2(-r / 2)} ${n2(r)}Z" fill="${INK_LINE}"/></g>`;
      }
      if (name === "term") {                                   // without its own lead: the connection ends at the resistor
        const scale = w / 25, art = GLYPHS.term.replace('<polyline points="-17,0 -8,0"/><rect ', '<rect fill="white" ');
        return `<g transform="${turn.trim()} scale(${n2(scale)}) translate(-4.5 0)">${glyphSvg(art, INK_LINE, n2(1.5 / scale))}</g>`;
      }
      if (name === "dcblock") {                                // two plates in the line
        const r = Math.max(w, h) * .35;
        return `<g transform="${turn.trim()}">` + glyphSvg(`<path d="M-10 0H-3M3 0H10M-3 ${n2(-r)}V${n2(r)}M3 ${n2(-r)}V${n2(r)}"/>`, INK_LINE) + "</g>";
      }
      if (LOOPS.has(name)) {                                   // fiber loops standing on the line
        const s = Math.min(w, h), r = s * .22, [along, up] = w >= h ? [[1, 0], [0, -1]] : [[0, 1], [1, 0]];
        const loop = n => `<circle cx="${n2(n * r * 1.7 * along[0] + r * up[0])}" cy="${n2(n * r * 1.7 * along[1] + r * up[1])}" r="${n2(r)}"/>`;
        return `<g fill="none" stroke="${optical}" stroke-width="1.5"><line x1="${n2(-w / 2 * along[0])}" y1="${n2(-h / 2 * along[1])}" `
          + `x2="${n2(w / 2 * along[0])}" y2="${n2(h / 2 * along[1])}"/>${loop(-1)}${loop(0)}${loop(1)}</g>`;
      }
      const scale = w / 22;
      return `<circle r="${w / 2}" fill="white"/><g transform="scale(${n2(scale)})">${glyphSvg(LINE_GLYPHS[name] || name, INK_LINE, n2(1.5 / scale))}</g>`;
    }
    const box = TEXT_BOX[d.shape] || [-.5, -.5, .5, .5], many = name === "sine" ? Math.min(channels(d), 3) : 1;
    const [gw, gh] = DIRECTIONAL.has(name) && d.angle % 180 ? [24, 34] : [34, 24];
    const scale = Math.min(1.8, (w * (box[2] - box[0]) - 12) / (many * gw), (h * (box[3] - box[1]) - 12 - this.topRoom - this.bottomRoom) / gh);
    const art = this.lineArt(), colour = name === "laser" ? optical : INK_LINE;
    let out = this.outline(`fill="white" ${pen}`);
    if (d.tight) {                                             // fill the room between the port names
      const g = glyphBox(art, this.turnsGlyph()), { L, R, T, B } = this.room;
      const size = Math.max(.2, Math.min(1.8, (w * (box[2] - box[0]) - L - R - 8) / (g.w + (many - 1) * 30), (h * (box[3] - box[1]) - T - B - 8) / g.h));
      for (let n = 0; n < many; n++) {
        out += `<g transform="translate(${n2((L - R) / 2 + (n - (many - 1) / 2) * 30 * size)} ${n2((T - B) / 2)}) scale(${n2(size)})${turn} `
          + `translate(${n2(-g.x)} ${n2(-g.y)})">${glyphSvg(art, colour, n2(1.5 / size))}</g>`;
      }
      return out;
    }
    for (let n = 0; n < many; n++) {
      out += `<g transform="translate(${n2((n - (many - 1) / 2) * 30 * scale)} ${n2((this.topRoom - this.bottomRoom) / 2)}) scale(${n2(scale)})${turn}">`
        + `${glyphSvg(art, colour, n2(1.5 / scale))}</g>`;
    }
    return out;
  }

  box() {
    return [this.d.x - this.w / 2, this.d.y - this.h / 2, this.d.x + this.w / 2, this.d.y + this.h / 2];
  }

  turn() {
    if (this.d.titleAt) this.d.titleAt = [-this.d.titleAt[1] + 0, this.d.titleAt[0]];
    if (this.d.circuit) return this.setCircuit(turnSheet(this.d.circuit, b => b.turn(), (x, y) => [-y, x]));
    this.d.angle = (this.d.angle + (this.d.mirror ? 270 : 90)) % 360;
    this.movePorts(QUARTER);
  }

  flip() {
    if (this.d.titleAt) this.d.titleAt = [-this.d.titleAt[0] + 0, this.d.titleAt[1]];
    if (this.d.circuit) return this.setCircuit(turnSheet(this.d.circuit, b => b.flip(), (x, y) => [-x, y]));
    this.d.mirror = !this.d.mirror;
    this.movePorts({ L: "R", R: "L", T: "T", B: "B" });
  }

  movePorts(table) {
    for (const q of this.d.ports) q.side = table[q.side];
    this.portsMoved();
  }

  /** Width and height of a block that was resized by hand change places when its signal runs up or down from now on, or across again. */
  portsMoved() {
    const d = this.d;
    if (d.tight && this.way && (stand(d).angle % 180 !== 0) !== this.plumb) {
      if (this.look !== "symbol") [d.w, d.h] = d.along ? [d.h, d.w] : [this.h, this.w];
      d.along = true;
    }
    this.rebuild();
  }

  outline(attributes) {
    const { w, h } = this, shape = this.d.shape;
    if (shape === "ellipse") return `<ellipse rx="${w / 2}" ry="${h / 2}" ${attributes}/>`;
    if (CORNERS[shape]) {
      const points = CORNERS[shape].map(c => this.turned(c)).map(([x, y]) => n2(x * w) + "," + n2(y * h)).join(" ");
      return `<polygon points="${points}" ${attributes}/>`;
    }
    const r = lineTheme() ? 0 : { rounded: 12, frame: 8 }[shape] || 0;
    return `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${r}" ${attributes}/>`;
  }

  /** SVG of the block. used(port): is it connected; selected: draw the frame with the resize corner. */
  svg({ used, exporting = false, selected = false, colour }) {
    if (this.look === "part") return this.partSvg({ used, exporting, selected, colour });
    const d = this.d, { w, h } = this, line = lineTheme(), [, fill, edge] = line ? ["", "white", INK_LINE] : DOMAINS[d.domain];
    const ink = line ? INK_LINE : INK, portColour = theme.port;
    const left = -w / 2, top = -h / 2, out = [];
    const ports = [...this.ports.values()].filter(q => !exporting || used(q));
    if (d.shape === "frame") {                                 // grab a frame by its border or title, not its inside
      out.push(this.outline((line ? 'fill="none" stroke="#8C8C8C" stroke-width="1.4" stroke-dasharray="10 7"'
        : `fill="${fill}" fill-opacity=".27" stroke="${edge}" stroke-width="1.4" stroke-dasharray="5.6 2.8"`)
        + (exporting ? "" : ' pointer-events="none"')));
      if (!exporting) {
        out.push(this.outline('fill="none" stroke="transparent" stroke-width="10" pointer-events="stroke"'),
          `<rect x="${left}" y="${top}" width="${w}" height="${lineHeight("title") + 8}" fill="transparent"/>`);
      }
      out.push(drawLines(this.titleLines, "title", left + 8, top + 5, w - 16, "start", edge),
        drawLines(this.noteLines, "note", left + 8, top + 5 + this.titleLines.length * lineHeight("title"), w - 16,
          "start", ink));
    } else if (d.shape === "text") {
      if (!exporting) out.push(`<rect x="${left}" y="${top}" width="${w}" height="${h}" fill="transparent"/>`);
      const y = -this.textH / 2, align = { L: "end", R: "start" }[d.place] || "middle";
      out.push(drawLines(this.titleLines, "text", left, y, w, align, d.domain === "generic" ? ink : edge),
        drawLines(this.noteLines, "note", left, y + this.titleLines.length * lineHeight("text"), w, align, ink));
    } else {
      // Leads: on round or pointed shapes the port sits off the outline, so draw a short line towards it.
      const open = this.look === "symbol" && d.glyph === "dcblock";                         // nothing may bridge the gap
      if (open && !exporting) out.push(`<rect x="${left}" y="${top}" width="${w}" height="${h}" fill="transparent"/>`);
      for (const q of this.look === "circuit" || open ? [] : ports) {
        const [x, y] = "LR".includes(q.d.side) ? [0, q.y] : [q.x, 0];
        out.push(`<line x1="${q.x}" y1="${q.y}" x2="${x}" y2="${y}" stroke="${portColour[q.d.kind]}" stroke-width="${line ? 1.5 : 1.6}"/>`);
      }
      if (this.look === "circuit") {
        const { dx, dy, scale } = this.frame;
        out.push(this.outline(`fill="${d.domain === "eo" && !line ? "url(#half)" : fill}" stroke="${edge}" stroke-width="${line ? 1.5 : 1.6}"`),
          ...this.leads.map(([kind, points]) => `<polyline points="${Routing.simplify(points).map(p => p.map(n2).join(",")).join(" ")}" fill="none" `
            + `stroke="${kind === "opt" ? portColour.opt : ink}" stroke-width="${n2(CIRCUIT_PEN * Math.min(1, scale))}"/>`),
          `<g transform="translate(${n2(dx)} ${n2(dy)}) scale(${n2(scale)})"${exporting ? "" : ' pointer-events="none"'}>${this.inner.svg({ exporting: true, inside: true })}</g>`);
      } else if (this.look) out.push(this.lineSymbol());
      else out.push(this.outline(`fill="${d.domain === "eo" && !line ? "url(#half)" : fill}" stroke="${edge}" stroke-width="${line ? 1.5 : 1.6}"`));
      if (this.caption && !d.titleAt) out.push(this.captionSvg(exporting));
      if (this.sideways) out.push('<g transform="rotate(-90)">');                            // for all that is written, and the symbol above it
      const [tx, ty, tw, th] = this.look === "circuit" ? [0, 0, 0, 0] : this.textBox;
      let y = ty + this.topRoom + (th - this.topRoom - this.bottomRoom - this.textH) / 2;
      if (this.hasGlyph && !this.look) {
        const turn = this.glyphTurn() && (this.sideways ? " rotate(90)" : "") + this.glyphTurn();
        const at = d.tight ? glyphBox(GLYPHS[d.glyph]) : null;
        out.push(`<g transform="translate(${n2(tx + tw / 2)} ${n2(y + this.glyphH / 2)})${turn}${at ? ` translate(${n2(-at.x)} ${n2(-at.y)})` : ""}">${glyphSvg(d.glyph, edge)}</g>`);
        y += this.glyphH + 4;
      }
      out.push(drawLines(this.titleLines, "title", tx, y, tw, "middle", ink),
        drawLines(this.noteLines, "note", tx, y + this.titleLines.length * lineHeight("title"), tw, "middle", line ? ink : "#3C3C3C"));
      const lift = d.shape === "rect" || d.shape === "rounded" ? 0 : 7;            // keep clear of the lead line
      const named = this.look === "circuit" ? [...this.ports.values()] : ports;
      for (const port of named.filter(e => e.d.name)) {
        const q = this.sideways ? { d: { ...port.d, side: QUARTER[port.d.side] }, x: -port.y, y: port.x } : port;
        let [x, y0, align] = {
          L: [q.x + 5, q.y - 6 - lift, "start"], R: [q.x - 5, q.y - 6 - lift, "end"],
          T: [q.x, q.y + 3, "middle"], B: [q.x, q.y - 15, "middle"],
        }[q.d.side];
        if (this.look === "circuit") {                         // beside the line that comes from the circuit
          if ("TB".includes(q.d.side)) [x, align] = [q.x + 5, "start"];
          else y0 -= 7;
        }
        if (this.look === "symbol") [x, y0, align] = this.nameBeside(q);
        out.push(drawLines([q.d.name], "port", x, y0, 0, align, line ? ink : darker(portColour[q.d.kind], 115)));
      }
      if (this.sideways) out.push("</g>");
    }
    if (selected) out.push(this.selectionSvg());
    out.push(this.portsSvg(line && exporting ? [] : ports, used, exporting));
    return this.groupSvg(out, exporting);
  }

  /** A circuit part: the bare symbol with its name and value next to it. */
  /** Put the branch of an in-line tap on the other side of its line. */
  swapSide() {
    const d = this.d, flat = d.angle % 180 === 0;
    if (flat) d.angle = (d.angle + 180) % 360;
    d.mirror = !d.mirror;
    if (d.titleAt) d.titleAt = flat ? [d.titleAt[0], -d.titleAt[1] + 0] : [-d.titleAt[0] + 0, d.titleAt[1]];
    this.rebuild();
  }

  partSvg({ used, exporting, selected, colour }) {
    const d = this.d, { art, marks } = PARTS[d.part], { w, h } = this, out = [];
    const ink = this.partInk();
    if (!exporting) out.push(`<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" fill="transparent"/>`);
    out.push(`<g transform="scale(${d.mirror ? -1 : 1} 1) rotate(${d.angle})">${d.part === "tap"
      ? glyphSvg(art, colour || (lineTheme() ? theme.port.opt : WIRE_KINDS.fiber[1]), lineTheme() ? CIRCUIT_PEN : 1.8) : glyphSvg(art, ink, CIRCUIT_PEN)}</g>`);
    if (marks.length) out.push(glyphSvg(marks.map(([text, x, y]) => partMark(text, ...this.turned([x, y]), ink)).join(""), ink, 1.2));
    if (this.caption && !d.titleAt) out.push(this.captionSvg(exporting));
    if (selected) out.push(this.selectionSvg(false));
    if (!exporting) out.push(this.portsSvg([...this.ports.values()], used, false, true));
    return this.groupSvg(out, exporting, d.part === "node" ? " node" : "");
  }

  partInk() {
    return this.d.part === "terminal" && this.d.ports[0].kind === "opt" ? theme.port.opt : lineTheme() ? INK_LINE : INK;
  }

  captionSvg(exporting) {
    const c = this.caption, ink = this.partInk();
    return (exporting ? "" : `<rect x="${n2(c.x)}" y="${n2(c.y)}" width="${n2(c.w)}" height="${c.h}" fill="transparent" data-caption="1"/>`)
      + drawLines(c.lines, c.key, c.x, c.y, c.w, c.align, ink)
      + drawLines(c.notes, "note", c.x, c.y + c.lines.length * lineHeight(c.key), c.w, c.align, ink);
  }

  /** Dashed frame of a selected block, with the corner to resize it. */
  selectionSvg(corner = true) {
    const { w, h } = this;
    return `<rect x="${-w / 2 - 3}" y="${-h / 2 - 3}" width="${w + 6}" height="${h + 6}" fill="none" stroke="${SELECT}" `
      + 'stroke-width="1.6" stroke-dasharray="6.4 3.2" pointer-events="none"/>'
      + (corner ? `<rect class="corner" data-corner="1" x="${w / 2 - 6}" y="${h / 2 - 6}" width="10" height="10" fill="${SELECT}"/>` : "");
  }

  /** The markers of these ports. bare: only those without a connection stay visible. */
  portsSvg(ports, used, exporting, bare = lineTheme()) {
    const out = [];
    for (const q of ports) {
      const colour = PORT_COLOUR[q.d.kind], inside = used(q) ? colour : "white";
      const dot = q.d.kind === "opt" ? '<circle class="dot" r="3.2"' : '<rect class="dot" x="-3.2" y="-3.2" width="6.4" height="6.4"';
      const tip = `${q.d.name ? q.d.name + ": " : ""}${PORT_KINDS[q.d.kind]}, ${DIRECTIONS[q.d.dir].toLowerCase()}`;
      out.push(`<g transform="translate(${q.x} ${q.y})"${exporting ? "" : ` class="port${bare && used(q) ? " quiet" : ""}" data-port="${esc(q.d.id)}"`}>`,
        exporting ? "" : `<title>${esc(tip)}\nDrag to another port to connect</title><circle r="8" fill="transparent"/>`,
        `${dot} fill="${inside}" stroke="${colour}" stroke-width="1.4"/></g>`);
    }
    return out.join("");
  }

  groupSvg(out, exporting, more = "") {
    const d = this.d, id = `data-block="${esc(d.id)}"`;
    const tip = d.type + (d.note.trim() && !d.show_note ? "\n" + d.note.trim() : "");
    return `<g transform="translate(${d.x} ${d.y})" ${exporting ? `data-name="${esc(d.title || d.type)}"` : `class="block${more}" ${id}`}>`
      + (exporting ? "" : `<title>${esc(tip)}</title>`) + out.join("") + "</g>";
  }
}

/** name: one of GLYPHS, or the drawing itself. */
function glyphSvg(name, colour, width = 1.5) {
  return `<g fill="none" stroke="${colour}" color="${colour}" stroke-width="${width}" stroke-linejoin="round" `
    + `stroke-linecap="round">${GLYPHS[name] || name}</g>`;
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
    let [a, b] = this.ends();
    const at = q => [q.block.d.x + q.x, q.block.d.y + q.y];
    const { via } = this.d;
    if (a.block.d.part === "node") a = facing(a.block, via.length ? { d: {}, at: via[0] } : { d: b.d, at: at(b) }, b.block);
    if (b.block.d.part === "node") b = facing(b.block, via.length ? { d: {}, at: via[via.length - 1] } : { d: a.d, at: at(a) }, null);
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

  /** Is this a line of a circuit, between two of its parts? Those are plain black lines. */
  inCircuit() {
    return this.ends().every(q => q?.block.d.part && q.block.d.part !== "tap");
  }

  /** The user's own colour, else the one of the connection type. */
  colour() {
    const kind = this.d.kind;
    if (!this.d.colour && kind !== "fiber" && kind !== "beam" && this.inCircuit()) return lineTheme() ? INK_LINE : INK;
    return this.d.colour || (lineTheme() ? (kind === "fiber" || kind === "beam" ? theme.port.opt : INK_LINE) : WIRE_KINDS[kind][1]);
  }

  segments() {
    return this.points.slice(1).map((q, n) => [this.points[n], q]);
  }

  /** The point of the line closest to [x, y], as the part of its length before it (0 to 1), and that point. */
  nearestPoint(x, y) {
    const total = this.segments().reduce((sum, [p, q]) => sum + Math.hypot(q[0] - p[0], q[1] - p[1]), 0);
    let before = 0, best = [Infinity, 0, this.points[0]];
    for (const [p, q] of this.segments()) {
      const u = Math.min(Math.max(x, Math.min(p[0], q[0])), Math.max(p[0], q[0]));
      const v = Math.min(Math.max(y, Math.min(p[1], q[1])), Math.max(p[1], q[1])), away = Math.hypot(u - x, v - y);
      if (away < best[0]) best = [away, (before + Math.hypot(u - p[0], v - p[1])) / (total || 1), [u, v]];
      before += Math.hypot(q[0] - p[0], q[1] - p[1]);
    }
    return best.slice(1);
  }

  /** The point after this part of the length of the line. */
  pointAt(part) {
    const long = ([p, q]) => Math.hypot(q[0] - p[0], q[1] - p[1]), pieces = this.segments();
    let rest = part * pieces.reduce((sum, s) => sum + long(s), 0);
    for (const s of pieces) {
      const [p, q] = s, k = long(s);
      if (rest <= k && k) return [p[0] + (q[0] - p[0]) * rest / k, p[1] + (q[1] - p[1]) * rest / k];
      rest -= k;
    }
    return this.points[this.points.length - 1];
  }

  /** Put the middle of the label here. It is kept relative to the line, so that it moves along with it. */
  moveLabel(x, y) {
    const [part, [u, v]] = this.nearestPoint(x, y);
    this.d.label = [Math.round(part * 1e4) / 1e4, Math.round(x - u), Math.round(y - v)];
    this.placeLabel();
  }

  /** Where the user put it, else above the longest horizontal piece or beside the longest vertical one. */
  placeLabel() {
    this.labelLines = [];
    this.labelBox = null;
    const note = this.d.note.trim();
    if (!note) return;
    const length = ([p, q]) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]);
    const [[x0, y0], [x1, y1]] = this.segments().reduce((s, t) => (length(t) > length(s) ? t : s));
    const horizontal = y0 === y1;
    this.labelLines = wrap(note, "label", horizontal === !this.d.labelTurn ? Math.max(50, length([[x0, y0], [x1, y1]]) - 16) : 120);
    let w = Math.max(...this.labelLines.map(s => textWidth(s, "label"))) + 6, h = lineHeight("label") * this.labelLines.length;
    if (this.d.labelTurn) [w, h] = [h, w];
    let x = horizontal ? (x0 + x1) / 2 - w / 2 : x0 + 5, y = horizontal ? y0 - h - 3 : (y0 + y1) / 2 - h / 2;
    if (this.d.label) {
      const [part, dx, dy] = this.d.label, [u, v] = this.pointAt(part);
      [x, y] = [u + dx - w / 2, v + dy - h / 2];
    }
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

  labelSvg({ exporting = false, selected = false }) {
    const [l, t, r, b] = this.labelBox, colour = selected ? SELECT : this.colour(), turn = this.d.labelTurn;
    const x = (l + r) / 2, y = (t + b) / 2, [w, h] = turn ? [b - t, r - l] : [r - l, b - t];
    const text = drawLines(this.labelLines, "label", x - w / 2, y - h / 2, w, "middle", lineTheme() && !selected ? INK_LINE : darker(colour, 120));
    return `<rect x="${n2(l)}" y="${n2(t)}" width="${n2(r - l)}" height="${n2(b - t)}" fill="white" fill-opacity=".84"${exporting ? "" : ' data-label="1"'}/>`
      + (turn ? `<g transform="rotate(${turn} ${n2(x)} ${n2(y)})">${text}</g>` : text);
  }

  /** The line as an SVG path with arcs: they go up on horizontal pieces and to the right on vertical ones. */
  jumpPath(ends, jumps) {
    let path = `M${n2(ends[0][0])} ${n2(ends[0][1])}`;
    for (let n = 1; n < ends.length; n++) {
      const [dx, dy] = Routing.direction(this.points[n - 1], this.points[n]), along = ([, x, y]) => x * dx + y * dy;
      for (const [, x, y, r] of jumps.filter(j => j[0] === n - 1).sort((a, b) => along(a) - along(b))) {
        path += `L${n2(x - r * dx)} ${n2(y - r * dy)}A${n2(r)} ${n2(r)} 0 0 ${dx + dy > 0 ? 1 : 0} ${n2(x + r * dx)} ${n2(y + r * dy)}`;
      }
      path += `L${n2(ends[n][0])} ${n2(ends[n][1])}`;
    }
    return path;
  }

  /** Arrowheads at the start and at the end: "into" the block, "out" of it, or "". The connection decides, unless the block has
   *  its own choice for that port in d.arrows: "hide", or "show", which draws the direction of the port. */
  heads() {
    const bare = lineTheme() && (this.d.kind === "fiber" || this.d.kind === "beam"), { arrow } = this.d;
    return this.ends().map((q, n) => {
      const choice = q.block.d.arrows?.[q.d.id], own = !bare && (arrow === "both" || arrow === (n ? "forward" : "back")) ? "into" : "";
      return choice === "hide" ? "" : choice === "show" ? own || (q.d.dir === "out" ? "out" : "into") : own;
    });
  }

  svg({ exporting = false, selected = false, jumps = [] }) {
    const [, , style] = WIRE_KINDS[this.d.kind], colour = selected ? SELECT : this.colour(), thin = lineTheme();
    const [first, last] = this.heads();
    const width = selected ? 2.4 : thin || this.inCircuit() ? CIRCUIT_PEN : 1.8, p = this.points, ends = p.map(q => [...q]), out = [];
    if (thin) {                                                // end the line inside the arrowhead, not at its tip
      const shorten = (tip, before, end) => {
        const [dx, dy] = Routing.direction(before, tip);
        end[0] -= 6 * dx;
        end[1] -= 6 * dy;
      };
      if (last === "into") shorten(p[p.length - 1], p[p.length - 2], ends[ends.length - 1]);
      if (first === "into") shorten(p[0], p[1], ends[0]);
    }
    const line = ends.map(q => n2(q[0]) + "," + n2(q[1])).join(" ");
    if (!exporting) out.push(`<polyline points="${line}" fill="none" stroke="transparent" stroke-width="10"/>`);
    out.push(`<${jumps.length ? `path d="${this.jumpPath(ends, jumps)}"` : `polyline points="${line}"`} fill="none" stroke="${colour}" stroke-width="${width}" stroke-linejoin="round"`
      + `${style === "dash" ? ` stroke-dasharray="${4 * width} ${3 * width}"` : ""}/>`);
    const head = (start, tip) => {
      const [dx, dy] = Routing.direction(start, tip);
      const at = (back, side) => `${n2(tip[0] - back * dx - side * dy)},${n2(tip[1] - back * dy + side * dx)}`;
      if (thin) {
        out.push(`<polygon points="${at(0, 0)} ${at(11, 4.2)} ${at(8, 0)} ${at(11, -4.2)}" fill="${colour}"/>`);
        return;
      }
      const x = tip[0] - 4 * dx, y = tip[1] - 4 * dy;          // stop at the port marker
      out.push(`<polygon points="${n2(x)},${n2(y)} ${n2(x - 9 * dx - 4 * dy)},${n2(y - 9 * dy + 4 * dx)} `
        + `${n2(x - 9 * dx + 4 * dy)},${n2(y - 9 * dy - 4 * dx)}" fill="${colour}"/>`);
    };
    const leaving = (port, next) => {                          // tip a little way down the line
      const [dx, dy] = Routing.direction(port, next), far = Math.min(thin ? 14 : 20, Math.hypot(next[0] - port[0], next[1] - port[1]));
      head(port, [port[0] + far * dx, port[1] + far * dy]);
    };
    if (last === "into") head(p[p.length - 2], p[p.length - 1]);
    else if (last) leaving(p[p.length - 1], p[p.length - 2]);
    if (first === "into") head(p[1], p[0]);
    else if (first) leaving(p[0], p[1]);
    if (this.labelBox && !this.d.label) out.push(this.labelSvg({ exporting, selected }));
    if (selected) {
      for (const [x, y] of this.d.via) {
        out.push(`<rect x="${x - 4}" y="${y - 4}" width="8" height="8" fill="white" stroke="${colour}" stroke-width="1.4"/>`);
      }
    }
    return `<g${exporting ? ` data-name="${esc(this.ends().map(q => q.block.d.title || q.block.d.type).join(" to "))}"` : ` class="wire" data-wire="${esc(this.d.id)}"`}>${out.join("")}</g>`;
  }
}

// ---------------------------------------------------------------- diagram

class Diagram {
  /** inside: this is the circuit of a block, drawn in the theme of the diagram around it. */
  constructor(content, inside = false) {
    if (!inside) {
      this.info = { title: content.title, description: content.description, ...(content.theme && { theme: content.theme }),
        ...(content.jumps && { jumps: true }) };
      jumpLines = Boolean(content.jumps);
      theme = THEMES[content.theme] || THEMES.standard;
    }
    this.blocks = new Map(content.blocks.map(d => [d.id, new Block(d)]));
    this.wires = new Map(content.wires.map(d => [d.id, new Wire(d, this)]));
    this.routeAll();
  }

  toData() {
    return { ...this.info, ...this.toSheet() };
  }

  toSheet() {
    return { blocks: [...this.blocks.values()].map(b => b.d), wires: [...this.wires.values()].map(w => w.d) };
  }

  /** Title for a new circuit part, with the next free number: R1, R2 ... */
  freshTitle(d) {
    const { ref } = PARTS[d.part], base = d.title.replace(/\d+$/, "") || ref;
    const taken = new Set([...this.blocks.values()].filter(b => b.d.part).map(b => b.d.title));
    if ((!ref && d.part !== "terminal") || (d.title && !taken.has(d.title))) return d.title;
    for (let n = base === ref ? 1 : 2; ; n++) if (!taken.has(base + n)) return base + n;
  }

  /** The line of a circuit within reach of this point, and the nearest point on it: [wire, x, y] or null. */
  wireAt(x, y, reach = 8, tap = 0) {
    let best = null;
    for (const w of this.wires.values()) {
      const optical = w.d.kind === "fiber" || w.d.kind === "beam";
      if (tap ? !optical : optical || !w.ends().some(q => q.block.d.part)) continue;
      const tips = [w.points[0], w.points[w.points.length - 1]];
      for (const [p, q] of w.segments()) {
        if (tap && Math.hypot(q[0] - p[0], q[1] - p[1]) < tap) continue;
        const u = Math.min(Math.max(snap(x), Math.min(p[0], q[0])), Math.max(p[0], q[0]));
        const v = Math.min(Math.max(snap(y), Math.min(p[1], q[1])), Math.max(p[1], q[1]));
        const away = Math.max(Math.abs(u - x), Math.abs(v - y));
        if (!tap && tips.some(p => Math.hypot(p[0] - u, p[1] - v) < 10)) continue;             // there is a port to connect to
        if (away <= reach && (!best || away < best[3])) best = [w, u, v, away];
      }
    }
    return best && best.slice(0, 3);
  }

  /** Put a tap into an optical line, on a straight piece long enough for it, in the direction of the light. Returns the tap or null. */
  insertTap(name, x, y) {
    const room = 60, found = this.wireAt(x, y, 14, room);
    if (!found) return null;
    let [wire, u, v] = found;
    const [p, q] = wire.segments().find(([p, q]) => Math.hypot(q[0] - p[0], q[1] - p[1]) >= room && Math.min(p[0], q[0]) <= u
      && u <= Math.max(p[0], q[0]) && Math.min(p[1], q[1]) <= v && v <= Math.max(p[1], q[1]));
    const [dx, dy] = Routing.direction(p, q), back = wire.d.arrow === "back";
    const clamp = (value, a, b) => Math.min(Math.max(value, Math.min(a, b) + room / 2), Math.max(a, b) - room / 2);
    if (dx) u = clamp(u, p[0], q[0]);
    else v = clamp(v, p[1], q[1]);
    const angle = ({ "1,0": 0, "0,1": 90, "-1,0": 180, "0,-1": 270 }[[Math.sign(dx), Math.sign(dy)].map(n => n + 0).join()] + (back ? 180 : 0)) % 360;
    const data = { ...newBlock("optical", name), angle };
    return this.splitWire(wire, u, v, data, back ? ["p2", "p1"] : ["p1", "p2"]);
  }

  /** Put a node (or another part) into a line, which becomes two lines. Returns the part. */
  splitWire(wire, x, y, data = newCircuitBlock("Node (junction)"), [first, second] = ["p1", "p1"]) {
    const node = new Block({ ...data, id: newId(), x, y }), { d } = wire;
    const leg = wire.legAt(x, y), box = d.label && wire.labelBox;
    this.blocks.set(node.d.id, node);
    this.wires.delete(d.id);
    for (const half of [{ ...d, b: [node.d.id, first], via: d.via.slice(0, leg), arrow: ["back", "both"].includes(d.arrow) ? "back" : "none" },
      { ...d, id: newId(), a: [node.d.id, second], via: d.via.slice(leg), note: "", label: undefined, labelTurn: undefined, arrow: ["forward", "both"].includes(d.arrow) ? "forward" : "none" }]) {
      this.wires.set(half.id, new Wire(half, this));
    }
    this.routeAll();
    if (box) this.wires.get(d.id).moveLabel((box[0] + box[2]) / 2, (box[1] + box[3]) / 2);
    return node;
  }

  /** Where lines cross without being connected: for every line that jumps, its arcs as [piece, x, y, radius]. */
  jumps(dots) {
    const arcs = new Map(), flat = [], tall = [], EPS = .01, size = 5;
    for (const w of this.wires.values()) {
      const pieces = w.segments(), [start, end] = w.heads().map(e => (e === "out" ? 20 : e ? 13 : 4));
      pieces.forEach(([p, q], n) => {
        const along = Math.abs(p[1] - q[1]) < EPS ? 0 : Math.abs(p[0] - q[0]) < EPS ? 1 : -1;
        if (along < 0) return;
        // keep clear of the ports and arrowheads at the two ends of the line
        const first = n ? 0 : start, last = n < pieces.length - 1 ? 0 : end;
        const up = p[along] < q[along];
        (along ? tall : flat).push({ w, n, at: p[1 - along], from: up ? p[along] : q[along], to: up ? q[along] : p[along],
          low: up ? first : last, high: up ? last : first, hits: [] });
      });
    }
    const inside = (s, v) => v > s.from + EPS && v < s.to - EPS;
    for (const f of flat) {
      for (const t of tall) {
        if (!inside(f, t.at) || !inside(t, f.at) || dots.some(([x, y]) => Math.hypot(x - t.at, y - f.at) < 1)) continue;
        f.hits.push(t.at);
        t.hits.push(f.at);
      }
    }
    const room = (s, v) => Math.min(size, v - s.from - s.low, s.to - s.high - v, ...s.hits.filter(h => Math.abs(h - v) > EPS).map(h => Math.abs(h - v) / 2));
    const add = (s, x, y, r) => {
      const list = arcs.get(s.w) || [];
      arcs.set(s.w, list);
      if (!list.some(e => e[0] === s.n && Math.hypot(e[1] - x, e[2] - y) < 1)) list.push([s.n, x, y, r]);
    };
    for (const f of flat) {                                    // the horizontal line jumps, unless only the vertical one has room
      for (const x of f.hits) {
        const others = tall.filter(t => Math.abs(t.at - x) < EPS && inside(t, f.at)), a = room(f, x), b = Math.min(...others.map(t => room(t, f.at)));
        if (a >= 3 || a >= b) add(f, x, f.at, Math.max(a, 2));
        else others.forEach(t => add(t, x, f.at, Math.max(b, 2)));
      }
    }
    return arcs;
  }

  /** Points where three or more pieces of one circuit line meet: they get a dot. */
  junctions() {
    const nets = new Map(), find = key => {
      while (nets.get(key) !== key) key = nets.get(key);
      return key;
    };
    const lines = [...this.wires.values()].filter(w => w.inCircuit()), groups = new Map(), dots = [];
    for (const w of lines) {
      const [a, b] = [w.d.a, w.d.b].map(end => {
        const key = end.join("\n");
        if (!nets.has(key)) nets.set(key, key);
        return find(key);
      });
      nets.set(a, b);
    }
    for (const w of lines) {
      const key = find(w.d.a.join("\n")), group = groups.get(key) || { pieces: [], points: new Map() };
      groups.set(key, group);
      group.pieces.push(...w.segments());
      for (const p of w.points) group.points.set(p.join(), p);
      for (const q of w.ends()) {                              // the lead of the part itself
        if (q.block.d.part === "node") continue;
        const [vx, vy] = SIDE_VEC[q.d.side], x = q.block.d.x + q.x, y = q.block.d.y + q.y;
        group.pieces.push([[x, y], [x - 5 * vx, y - 5 * vy]]);
      }
    }
    for (const { pieces, points } of groups.values()) {
      for (const [x, y] of points.values()) {
        const ways = new Set();
        for (const [p, q] of pieces) {
          const [l, r] = [Math.min(p[0], q[0]), Math.max(p[0], q[0])], [t, b] = [Math.min(p[1], q[1]), Math.max(p[1], q[1])];
          if (t === b && t === y && l <= x && x <= r) {
            if (l < x) ways.add("L");
            if (r > x) ways.add("R");
          } else if (l === r && l === x && t <= y && y <= b) {
            if (t < y) ways.add("T");
            if (b > y) ways.add("B");
          }
        }
        if (ways.size > 2) dots.push([x, y]);
      }
    }
    return dots;
  }

  obstacles() {
    return [...this.blocks.values()].filter(b => b.d.shape !== "frame");
  }

  /** Is this a text label that may be snapped to a block? */
  static isLabel(block) {
    return block.d.shape === "text";
  }

  /** Put the snapped labels that have a side next to their block, and release those whose block is gone. */
  placeLabels() {
    const room = new Map();
    for (const label of this.blocks.values()) {
      const d = label.d, target = this.blocks.get(d.follow);
      if (d.follow !== undefined && (!target || Diagram.isLabel(target) || !Diagram.isLabel(label))) delete d.follow;
      if (d.follow === undefined || !has(PLACES, d.place)) {
        delete d.place;
        continue;
      }
      const key = d.follow + "\n" + d.place, taken = room.get(key) || 0;
      const [l, t, r, b] = target.d.titleAt ? target.box() : target.extent();
      const level = target.d.y + taken;
      [d.x, d.y] = { T: [target.d.x, t - 4 - taken - label.h / 2], B: [target.d.x, b + 4 + taken + label.h / 2],
        L: [l - 8 - label.w / 2, level], R: [r + 8 + label.w / 2, level] }[d.place].map(Math.round);
      room.set(key, taken + label.h);                          // several labels on one side are stacked
    }
  }

  /** Splits blocks that are about to move: labels whose block moves too are carried by it, selected or not. */
  moving(blocks) {
    const ids = new Set(blocks.filter(b => !Diagram.isLabel(b)).map(b => b.d.id));
    const carried = [...this.blocks.values()].filter(b => ids.has(b.d.follow));
    return { movers: blocks.filter(b => !carried.includes(b)), carried };
  }

  /** Move the blocks (and what is snapped to them) from where they were when this was called. Returns move(dx, dy). */
  mover(blocks) {
    const at = b => [b, b.d.x, b.d.y], { movers, carried } = this.moving(blocks);
    const own = movers.map(at), labels = carried.map(b => [...at(b), ...at(this.blocks.get(b.d.follow))]);
    return (dx, dy) => {
      for (const [b, x, y] of own) {
        delete b.d.place;                                      // a label moved by hand stays snapped at its new distance
        b.d.x = snap(x + dx);
        b.d.y = snap(y + dy);
      }
      for (const [b, x, y, target, tx, ty] of labels) {
        b.d.x = x + target.d.x - tx;
        b.d.y = y + target.d.y - ty;
      }
    };
  }

  /** The block closest to a label, or null. */
  nearest(label) {
    const { x, y } = label.d, gap = ([l, t, r, b]) => Math.hypot(Math.max(l - x, 0, x - r), Math.max(t - y, 0, y - b));
    return this.obstacles().filter(b => !Diagram.isLabel(b)).sort((a, b) => gap(a.box()) - gap(b.box()))[0] || null;
  }

  routeAll() {
    this.placeLabels();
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
    this.placeLabels();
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
    [a, b] = [a, b].map(q => (q.block.d.part === "node" ? q.block.ports.get("p1") : q));     // a node is one point
    if (a === b) return [null, "Not connected: both ends are the same point."];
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
      kind: wireKind(a.d.kind, b.d.kind), arrow: firstArrow(a.block.d, b.block.d), note: "", via: [] }, this);
    this.wires.set(wire.d.id, wire);
    this.routeAll();
    return [wire, da === db && da !== "io" ? `Connected, but both ports are ${da === "in" ? "inputs" : "outputs"}.` : ""];
  }

  /** Box around everything, or null for an empty sheet. */
  bounds() {
    const boxes = [...this.blocks.values()].map(b => grow(b.reach(q => this.portUsed(q)), 6)).concat([...this.wires.values()].map(w => w.box()));
    return boxes.length ? boxes.reduce(unite) : null;
  }

  /** inside: for the block around this circuit, which draws the terminals itself. */
  svg({ exporting = false, selection = new Set(), inside = false } = {}) {
    const used = q => this.portUsed(q), blocks = [...this.blocks.values()].filter(b => !inside || b.d.part !== "terminal");
    const joints = this.junctions(), jumps = jumpLines ? this.jumps(joints) : new Map();
    const dots = joints.map(([x, y]) => `<circle cx="${n2(x)}" cy="${n2(y)}" r="3.4" fill="${lineTheme() ? INK_LINE : INK}"`
      + `${exporting ? "" : ' pointer-events="none"'}/>`).join("");
    /** An in-line tap looks like a piece of the connection it sits in. */
    const lineColour = b => (b.d.part === "tap" ? ["p1", "p2"].map(port => [...this.wires.values()].find(w =>
      [w.d.a, w.d.b].some(end => end[0] === b.d.id && end[1] === port))).find(Boolean)?.colour() : undefined);
    const draw = b => b.svg({ used, exporting, selected: selection.has(b.d.id), colour: lineColour(b) });
    const ties = exporting ? [] : blocks.filter(b => selection.has(b.d.id) && b.d.follow !== undefined)
      .map(b => [b.d, this.blocks.get(b.d.follow).d]);         // shows which block a selected label is snapped to
    return blocks.filter(b => b.d.shape === "frame").map(draw).join("")
      + ties.map(([a, b]) => `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${SELECT}" stroke-dasharray="3 4"/>`).join("")
      + [...this.wires.values()].map(w => w.svg({ exporting, selected: selection.has(w.d.id), jumps: jumps.get(w) })).join("") + dots
      + blocks.filter(b => b.d.shape !== "frame").map(draw).join("")
      + blocks.filter(b => b.d.titleAt && b.caption).map(b => `<g transform="translate(${b.d.x} ${b.d.y})" `
        + `${exporting ? 'data-name="Title"' : `class="block" data-block="${esc(b.d.id)}"`}>${b.captionSvg(exporting)}</g>`).join("")
      // labels that were moved by hand lie on top, so that they can always be read and grabbed again
      + [...this.wires.values()].filter(w => w.d.label && w.labelBox).map(w =>
        `<g ${exporting ? 'data-name="Label"' : `class="wire" data-wire="${esc(w.d.id)}"`}>${w.labelSvg({ exporting, selected: selection.has(w.d.id) })}</g>`).join("");
  }
}

// Fill of the blocks that are half optical and half RF.
const SVG_DEFS = `<defs><linearGradient id="half"><stop offset=".499" stop-color="${DOMAINS.optical[1]}"/>`
  + `<stop offset=".501" stop-color="${DOMAINS.rf[1]}"/></linearGradient></defs>`;

/** Title, diagram and legend as one SVG picture. Returns { svg, width, height }, in units of 1/96 inch. */
function exportSvg(diagram, footer) {
  const margin = 24, gap = 14, body = diagram.bounds(), bw = body[2] - body[0], bh = body[3] - body[1];
  const families = new Set([...diagram.blocks.values()].filter(b => b.d.shape !== "text").map(b => b.d.domain));
  const kinds = new Set([...diagram.wires.values()].filter(w => !w.inCircuit()).map(w => w.d.kind));
  const bare = lineTheme();                                    // a figure: no legend and no file name
  if (bare) footer = "";
  const legend = bare ? [] : Object.entries(DOMAINS).filter(([key]) => key !== "generic" && families.has(key))
    .map(([key, [label, fill, edge]]) => [label + " block", edge, key === "eo" ? "url(#half)" : fill, true])
    .concat(Object.entries(WIRE_KINDS).filter(([key]) => kinds.has(key))
      .map(([, [label, colour, style]]) => [label, colour, style, false]));
  const legendW = legend.reduce((sum, e) => sum + 58 + textWidth(e[0], "label"), 0);
  const width = Math.max(bw, legendW + textWidth(footer, "label") + 20, bare ? 0 : 360);
  const { title, description } = diagram.info;
  const titleLines = title.trim() ? wrap(title, "head", width) : [];
  const textLines = description.trim() ? wrap(description.trim(), "desc", width) : [];
  let head = titleLines.length * lineHeight("head") + textLines.length * lineHeight("desc");
  head += head ? gap : 0;
  const W = Math.ceil(width + 2 * margin), H = Math.ceil(head + bh + (bare ? 0 : gap + 18) + 2 * margin);
  const out = [`<rect data-name="Background" width="${W}" height="${H}" fill="white"/>`,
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
    + `viewBox="0 0 ${W} ${H}" font-family="${theme.family}">${SVG_DEFS}${out.join("")}</svg>` };
}

// ---------------------------------------------------------------- files

const isObject = v => v !== null && typeof v === "object" && !Array.isArray(v);

/** Read a diagram from parsed JSON. Throws an Error with a readable reason if it cannot be used. */
function checkContent(content) {
  if (!isObject(content) || content.format !== FORMAT) throw new Error("This is not a block diagram file.");
  if ((content.version || 0) > VERSION) throw new Error("This file was saved by a newer version of the program.");
  const out = { title: String(content.title ?? ""), description: String(content.description ?? ""), ...checkSheet(content) };
  if (has(THEMES, content.theme) && content.theme !== "standard") out.theme = content.theme;
  if (content.jumps === true) out.jumps = true;
  return out;
}

/** The blocks and connections of a diagram, or of the circuit in a block. */
function checkSheet(content) {
  const list = v => {
    if (v === undefined) return [];
    if (!Array.isArray(v) || !v.every(isObject)) throw new Error("The file is incomplete or damaged.");
    return v;
  };
  const whole = v => {
    if (v === null || v === "" || !Number.isFinite(Number(v))) throw new Error("The file has a position or size that is not a number.");
    return Math.trunc(Number(v));
  };
  const out = { blocks: [], wires: [] };
  const ports = new Map(), ids = new Set();
  const claim = id => {
    if (id === undefined || ids.has(String(id))) throw new Error("The file has a block or connection without its own id.");
    ids.add(String(id));
    return String(id);
  };
  for (const d of list(content.blocks)) {
    const family = Object.keys(LIBRARY).find(key => LIBRARY[key].some(([name]) => name === d.type));     // fills in what is left out
    const b = { ...(family ? newBlock(family, d.type) : newBlock("generic", "Generic block")), ...clone(d) };
    b.id = claim(b.id);
    for (const key of ["x", "y", "w", "h", "angle"]) b[key] = whole(b[key]);
    for (const key of ["type", "title", "note", "glyph"]) b[key] = String(b[key]);
    if (b.follow !== undefined) b.follow = String(b.follow);
    for (const key of ["show_note", "mirror"]) b[key] = Boolean(b[key]);
    if (b.part !== undefined && !has(PARTS, b.part)) delete b.part;                  // from a newer version: a plain box
    b.angle = (b.angle % 360 + 360) % 360;
    if (!(Array.isArray(b.titleAt) && b.titleAt.length === 2 && b.titleAt.every(Number.isFinite))) delete b.titleAt;
    if (b.tight !== true) delete b.tight;                      // resized by hand: may be as small as its content
    if (b.along !== true || !b.tight) delete b.along;          // its symbol and text may turn with the ports (since a day later than tight)
    if (b.angle % 90) throw new Error(`Block "${b.title}" has an unknown orientation.`);
    if (!has(SHAPES, b.shape) || !has(DOMAINS, b.domain)) throw new Error(`Block "${b.title}" has an unknown shape or family.`);
    if (isObject(b.circuit)) {
      b.circuit = checkSheet(b.circuit);
      b.ports = circuitPorts(b.circuit);
      if (!(b.scale >= .25 && b.scale <= 3)) delete b.scale;
    } else {
      delete b.circuit;
    }
    if (b.part && PARTS[b.part].ports) b.ports = partPorts(b).map(q => q.d);
    if (b.arrows !== undefined) {                               // left out in files from before, and for ports without a choice
      const kept = isObject(b.arrows) ? Object.entries(b.arrows).filter(([id, v]) => (v === "show" || v === "hide") && list(b.ports).some(q => String(q.id) === id)) : [];
      if (kept.length) b.arrows = Object.fromEntries(kept);
      else delete b.arrows;
    }
    for (const q of list(b.ports)) {
      if (!has(PORT_KINDS, q.kind) || !has(SIDES, q.side) || !has(DIRECTIONS, q.dir)) {
        throw new Error(`Block "${b.title}" has a port with an unknown signal, side or direction.`);
      }
      q.id = String(q.id);
      q.name = String(q.name ?? "");
      ports.set(b.id + "\n" + q.id, q.kind);
    }
    out.blocks.push(b);
  }
  for (const d of list(content.wires)) {
    const w = { arrow: "forward", note: "", via: [], ...clone(d) };
    w.id = claim(w.id);
    w.note = String(w.note);
    if (!/^#[0-9a-f]{6}$/i.test(w.colour)) delete w.colour;
    if (!(Array.isArray(w.label) && w.label.length === 3 && w.label.every(Number.isFinite) && w.label[0] >= 0 && w.label[0] <= 1)) delete w.label;
    if (w.labelTurn !== 90 && w.labelTurn !== 270) delete w.labelTurn;
    for (const end of ["a", "b"]) {
      if (!Array.isArray(w[end]) || !ports.has(w[end].join("\n"))) {
        throw new Error(`Connection "${w.id}" points to a block or port that is not in the file: ${[w[end]].flat().join(", ")}`);
      }
      w[end] = w[end].map(String);
    }
    const [from, to] = [w.a, w.b].map(end => ports.get(end.join("\n")));
    if (!has(d, "arrow")) w.arrow = firstArrow(...[w.a, w.b].map(end => out.blocks.find(b => b.id === end[0])));
    w.kind ??= wireKind(from, to);
    if (!has(WIRE_KINDS, w.kind)) throw new Error(`Connection "${w.id}" has an unknown type.`);
    if (!compatible(from, to)) throw new Error(`Connection "${w.id}" joins an optical and an electrical port.`);
    if (!Array.isArray(w.via) || !w.via.every(v => Array.isArray(v) && v.length === 2)) {
      throw new Error("A connection has a damaged bend point.");
    }
    w.via = w.via.map(v => v.map(whole));
    out.wires.push(w);
  }
  return out;
}

/** Read a file: { project, active, tabs: [{ name, content }] }. A single diagram is one tab. */
function checkFile(raw) {
  if (!isObject(raw) || raw.format !== PROJECT) return { project: false, active: 0, tabs: [{ name: "", content: checkContent(raw) }] };
  if ((raw.version || 0) > VERSION) throw new Error("This file was saved by a newer version of the program.");
  if (!Array.isArray(raw.tabs) || !raw.tabs.length || !raw.tabs.every(isObject)) throw new Error("The project has no diagrams in it.");
  const tabs = raw.tabs.map((tab, n) => {
    const name = String(tab.name ?? "");
    try {
      return { name, content: checkContent({ format: FORMAT, ...tab.diagram }) };
    } catch (error) {
      throw new Error(`Diagram ${n + 1}${name && ` "${name}"`}: ${error.message}`);
    }
  });
  return { project: true, active: Number.isInteger(raw.active) && tabs[raw.active] ? raw.active : 0, tabs };
}

function parseFile(text) {
  const fenced = text.match(/```\w*\s*([\s\S]*?)```/)?.[1];      // the answer of an AI agent may have words around the diagram
  for (const part of [text.replace(/^\uFEFF/, ""), fenced, text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)]) {
    let raw;
    try {
      raw = JSON.parse(part);
    } catch {
      continue;
    }
    return checkFile(raw);
  }
  throw new Error("The file is damaged or is not a block diagram.");
}

const twoDigits = v => String(v).padStart(2, "0");
const dateText = t => [t.getFullYear(), twoDigits(t.getMonth() + 1), twoDigits(t.getDate())].join("-");
const timeText = t => [t.getHours(), t.getMinutes(), t.getSeconds()].map(twoDigits).join(":");

function fileText(content, format = FORMAT) {
  const now = new Date();
  return JSON.stringify({ format, version: VERSION, saved: dateText(now) + " " + timeText(now), ...content }, null, 1);
}
