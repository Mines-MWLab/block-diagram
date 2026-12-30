// Parts for electrical circuits (web version only: the desktop program shows them as plain boxes). A block with d.part is
// drawn as one of these symbols, on a grid of 10 with its ports at the ends of the leads. A block with d.circuit has a sheet
// of its own inside, and every input or output terminal on that sheet is one of its ports.
"use strict";

const CIRCUIT_PEN = 1.5;
const PARTS = (() => {
  const line = points => `<polyline points="${points}"/>`, shape = points => `<polygon points="${points}"/>`;
  const curve = d => `<path d="${d}"/>`, circle = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
  const box = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`;
  const num = v => +v.toFixed(2);
  /** Arrow from (x, y) to (u, v) with a filled head; `bare` leaves the shaft out. */
  const arrow = (x, y, u, v, size = 6, bare = false) => {
    const long = Math.hypot(u - x, v - y), dx = (u - x) / long, dy = (v - y) / long, at = (back, side) =>
      `${num(u - back * dx - side * dy)},${num(v - back * dy + side * dx)}`;
    return (bare ? "" : line(`${x},${y} ${at(size * .6, 0)}`))
      + `<polygon points="${at(0, 0)} ${at(size, size * .42)} ${at(size, -size * .42)}" fill="currentColor" stroke="none"/>`;
  };

  const ENDS = [[-30, 0], [30, 0]], SLANT = arrow(-13, 14, 13, -14);
  const ZIGZAG = line("-30,0 -18,0 -15,-7 -9,7 -3,-7 3,7 9,-7 15,7 18,0 30,0");
  const PLATES = line("-30,0 -4,0") + line("-4,-11 -4,11") + line("4,-11 4,11") + line("4,0 30,0");
  const COIL = curve("M-30 0H-20A5 5 0 0 1 -10 0A5 5 0 0 1 0 0A5 5 0 0 1 10 0A5 5 0 0 1 20 0H30");
  const ROUND = circle(0, 0, 14) + line("-30,0 -14,0") + line("14,0 30,0");
  const RHOMB = shape("-15,0 0,-15 15,0 0,15") + line("-30,0 -15,0") + line("15,0 30,0");
  const DIODE = line("-30,0 -8,0") + shape("-8,-9 -8,9 8,0") + line("8,0 30,0"), BAR = line("8,-9 8,9");
  const CASE = circle(2, 0, 20), THREE = [[-30, 0], [10, -30], [10, 30]];
  const BIPOLAR = CASE + line("-30,0 -6,0") + line("-6,-12 -6,12"), UP = line("-6,-5 10,-15 10,-30"), DOWN = line("-6,5 10,15 10,30");
  const MOS = CASE + line("-30,0 -9,0") + line("-9,-11 -9,11") + line("-4,-13 -4,-7") + line("-4,-3 -4,3") + line("-4,7 -4,13")
    + line("-4,-10 10,-10 10,-30") + line("-4,10 10,10 10,30");
  const JFET = CASE + line("-5,-13 -5,13") + line("-5,-8 10,-8 10,-30") + line("-5,8 10,8 10,30");
  const AMP = shape("-24,-28 -24,28 28,0") + line("-40,-10 -24,-10") + line("-40,10 -24,10") + line("28,0 40,0");
  const GATE = [[-30, -10, "A"], [-30, 10, "B"], [30, 0, "out"]], BUBBLE = circle(18, 0, 3) + line("21,0 30,0");
  const AND = line("-30,-10 -14,-10") + line("-30,10 -14,10") + curve("M-14 -15H0A15 15 0 0 1 0 15H-14Z");
  const OR = line("-30,-10 -12.5,-10") + line("-30,10 -12.5,10") + curve("M-16 -15Q6 -15 15 0Q6 15 -16 15Q-7 0 -16 -15Z");
  const LEAD = line("15,0 30,0"), CONTACTS = circle(-10, 0, 2) + circle(10, 0, 2) + line("-30,0 -12,0") + line("12,0 30,0");

  // [w, h, reference, ports [x, y, name], drawing, marks [text, x, y]]. Marks stay upright when the part is turned.
  const table = {
    // connections
    terminal: [40, 20, "", [[20, 0]], circle(-8, 0, 3) + line("-5,0 20,0")],
    node: [20, 20, "", [[-10, 0], [10, 0], [0, -10], [0, 10]], '<circle r="3.4" fill="currentColor" stroke="none"/>'],
    tap: [40, 40, "", [[-20, 0], [20, 0], [0, 20, "tap"]], line("-20,0 20,0") + curve("M-13 0C-4 0 0 6 0 20")],
    ground: [40, 20, "", [[0, -10]], line("0,-10 0,-2") + line("-10,-2 10,-2") + line("-6,3 6,3") + line("-2,8 2,8")],
    chassis: [40, 20, "", [[0, -10]], line("0,-10 0,-2") + line("-10,-2 10,-2") + line("-10,-2 -14,7") + line("0,-2 -4,7") + line("10,-2 6,7")],
    signalground: [40, 20, "", [[0, -10]], line("0,-10 0,-2") + shape("-9,-2 9,-2 0,8")],
    vpos: [40, 20, "", [[0, 10]], line("0,10 0,-6") + line("-10,-6 10,-6")],
    vneg: [40, 20, "", [[0, -10]], line("0,-10 0,6") + line("-10,6 10,6")],
    connector: [40, 40, "J", [[20, 0, "signal"], [0, 20, "shield"]], circle(0, 0, 10) + '<circle r="2.4" fill="currentColor" stroke="none"/>'
      + line("0,0 20,0") + line("0,10 0,20")],
    // sources
    battery: [60, 20, "BT", [[-30, 0, "+"], [30, 0, "−"]], line("-30,0 -9,0") + line("-9,-11 -9,11") + line("-3,-5 -3,5") + line("3,-11 3,11")
      + line("9,-5 9,5") + line("9,0 30,0"), [["+", -16, -8]]],
    vdc: [60, 40, "V", [[-30, 0, "+"], [30, 0, "−"]], ROUND, [["+", -7, 0], ["-", 7, 0]]],
    vvar: [60, 40, "V", [[-30, 0, "+"], [30, 0, "−"]], ROUND + arrow(-17, 18, 17, -18), [["+", -8, -1], ["-", 8, 1]]],
    vac: [60, 40, "V", ENDS, ROUND, [["~", 0, 0]]],
    vpulse: [60, 40, "V", ENDS, ROUND, [["pulse", 0, 0]]],
    idc: [60, 40, "I", ENDS, ROUND + arrow(-9, 0, 9, 0, 7)],
    vcontrolled: [60, 40, "V", [[-30, 0, "+"], [30, 0, "−"]], RHOMB, [["+", -7, 0], ["-", 7, 0]]],
    icontrolled: [60, 40, "I", ENDS, RHOMB + arrow(-9, 0, 9, 0, 7)],
    // resistors, capacitors, inductors
    resistor: [60, 20, "R", ENDS, ZIGZAG],
    potentiometer: [60, 40, "RV", [[-30, 0], [30, 0], [0, -20, "wiper"]], ZIGZAG + arrow(0, -20, 0, -7, 7)],
    rheostat: [60, 40, "R", ENDS, ZIGZAG + SLANT],
    thermistor: [60, 40, "TH", ENDS, box(-18, -7, 36, 14) + line("-30,0 -18,0") + line("18,0 30,0") + line("-19,14 -13,14 13,-14")],
    photoresistor: [60, 40, "R", ENDS, ZIGZAG + arrow(-15, -20, -7, -11, 5) + arrow(-4, -20, 4, -11, 5)],
    impedance: [60, 20, "Z", ENDS, box(-18, -9, 36, 18) + line("-30,0 -18,0") + line("18,0 30,0"), [["Z", 0, 0]]],
    capacitor: [60, 20, "C", ENDS, PLATES],
    electrolytic: [60, 20, "C", [[-30, 0, "+"], [30, 0, "−"]], line("-30,0 -4,0") + line("-4,-11 -4,11") + curve("M9 -11Q1 0 9 11")
      + line("5,0 30,0"), [["+", -11, -7]]],
    varicap: [60, 40, "C", ENDS, PLATES + SLANT],
    inductor: [60, 20, "L", ENDS, COIL],
    core: [60, 20, "L", ENDS, COIL + line("-20,-8 20,-8") + line("-20,-11 20,-11")],
    transformer: [60, 60, "T", [[-30, -20], [-30, 20], [30, -20], [30, 20]],
      curve("M-30 -20H-10A5 5 0 0 1 -10 -10A5 5 0 0 1 -10 0A5 5 0 0 1 -10 10A5 5 0 0 1 -10 20H-30")
      + curve("M30 -20H10A5 5 0 0 0 10 -10A5 5 0 0 0 10 0A5 5 0 0 0 10 10A5 5 0 0 0 10 20H30") + line("-1.5,-20 -1.5,20") + line("1.5,-20 1.5,20")],
    crystal: [60, 40, "X", ENDS, line("-30,0 -10,0") + line("-10,-9 -10,9") + box(-5, -12, 10, 24) + line("10,-9 10,9") + line("10,0 30,0")],
    // loads
    piezo: [60, 40, "PZ", ENDS, line("-30,0 -12,0") + line("12,0 30,0") + box(-12, -15, 24, 30) + line("-12,-9 12,-9") + line("-12,-3 12,-3")
      + line("-12,3 12,3") + line("-12,9 12,9")],
    heater: [60, 20, "H", ENDS, box(-18, -8, 36, 16) + line("-30,0 -18,0") + line("18,0 30,0") + line("-9,-8 -9,8") + line("0,-8 0,8") + line("9,-8 9,8")],
    lamp: [60, 40, "LA", ENDS, ROUND + line("-9.9,-9.9 9.9,9.9") + line("-9.9,9.9 9.9,-9.9")],
    motor: [60, 40, "M", ENDS, ROUND, [["M", 0, 0]]],
    // diodes
    diode: [60, 20, "D", [[-30, 0, "anode"], [30, 0, "cathode"]], DIODE + BAR],
    zener: [60, 20, "D", [[-30, 0, "anode"], [30, 0, "cathode"]], DIODE + line("13,-12 8,-9 8,9 3,12")],
    schottky: [60, 20, "D", [[-30, 0, "anode"], [30, 0, "cathode"]], DIODE + line("13,-5 13,-9 8,-9 8,9 3,9 3,5")],
    led: [60, 40, "D", [[-30, 0, "anode"], [30, 0, "cathode"]], DIODE + BAR + arrow(-4, -10, 3, -19, 5) + arrow(4, -10, 11, -19, 5)],
    photodiode: [60, 40, "D", [[-30, 0, "anode"], [30, 0, "cathode"]], DIODE + BAR + arrow(3, -19, -4, -10, 5) + arrow(11, -19, 4, -10, 5)],
    varactor: [60, 20, "D", [[-30, 0, "anode"], [30, 0, "cathode"]], line("-30,0 -8,0") + shape("-8,-9 -8,9 8,0") + BAR + line("12,-9 12,9")
      + line("12,0 30,0")],
    tvs: [60, 20, "D", ENDS, line("-30,0 -15,0") + shape("-15,-8 -15,8 0,0") + shape("15,-8 15,8 0,0") + line("15,0 30,0") + line("5,-12 0,-9 0,9 -5,12")],
    bridge: [80, 80, "D", [[-40, 0, "−"], [40, 0, "+"], [0, -40, "AC"], [0, 40, "AC"]], shape("-31,0 0,-31 31,0 0,31") + line("-40,0 -31,0")
      + line("31,0 40,0") + line("0,-40 0,-31") + line("0,40 0,31") + line("-13,0 -6,0") + shape("-6,-7 -6,7 6,0") + line("6,-7 6,7") + line("6,0 13,0"),
      [["-", -21, 0], ["+", 21, 0], ["~", 0, -20], ["~", 0, 20]]],
    // transistors
    npn: [60, 60, "Q", [[-30, 0, "base"], [10, -30, "collector"], [10, 30, "emitter"]], BIPOLAR + UP + DOWN + arrow(-6, 5, 8, 13.75, 7, true)],
    pnp: [60, 60, "Q", [[-30, 0, "base"], [10, -30, "emitter"], [10, 30, "collector"]], BIPOLAR + UP + DOWN + arrow(10, -15, -4, -6.25, 7, true)],
    nmos: [60, 60, "Q", [[-30, 0, "gate"], [10, -30, "drain"], [10, 30, "source"]], MOS + line("10,0 10,10") + arrow(10, 0, -3, 0)],
    pmos: [60, 60, "Q", [[-30, 0, "gate"], [10, -30, "source"], [10, 30, "drain"]], MOS + line("10,0 10,-10") + line("-4,0 10,0") + arrow(-4, 0, 7, 0, 6, true)],
    njfet: [60, 60, "Q", [[-30, 0, "gate"], [10, -30, "drain"], [10, 30, "source"]], JFET + arrow(-30, 0, -6, 0)],
    pjfet: [60, 60, "Q", [[-30, 0, "gate"], [10, -30, "source"], [10, 30, "drain"]], JFET + line("-30,0 -5,0") + arrow(-5, 0, -16, 0, 6, true)],
    igbt: [60, 60, "Q", [[-30, 0, "gate"], [10, -30, "collector"], [10, 30, "emitter"]], CASE + line("-30,0 -10,0") + line("-10,-11 -10,11")
      + line("-5,-13 -5,13") + line("-5,-5 10,-15 10,-30") + line("-5,5 10,15 10,30") + arrow(-5, 5, 8, 13.67, 7, true)],
    phototransistor: [60, 60, "Q", [[10, -30, "collector"], [10, 30, "emitter"]], CASE + line("-6,-12 -6,12") + UP + DOWN
      + arrow(-6, 5, 8, 13.75, 7, true) + arrow(-27, -12, -18, -6, 5) + arrow(-27, -2, -18, 4, 5)],
    optocoupler: [80, 60, "U", [[-40, -20, "anode"], [-40, 20, "cathode"], [40, -20, "collector"], [40, 20, "emitter"]],
      '<rect x="-29" y="-27" width="58" height="54" stroke-dasharray="4 3"/>' + line("-40,-20 -16,-20 -16,-6") + shape("-22,-6 -10,-6 -16,5")
      + line("-22,5 -10,5") + line("-16,5 -16,20 -40,20") + line("8,-10 8,10") + line("8,-4 19,-11 19,-20 40,-20") + line("8,4 19,11 19,20 40,20")
      + arrow(8, 4, 17.5, 10, 6, true) + arrow(-6, -3, 4, -3, 5) + arrow(-6, 3, 4, 3, 5)],
    // integrated circuits
    opamp: [80, 60, "U", [[-40, -10, "−"], [-40, 10, "+"], [40, 0, "out"]], AMP, [["-", -17, -10], ["+", -17, 10]]],
    opamp5: [80, 60, "U", [[-40, -10, "−"], [-40, 10, "+"], [40, 0, "out"], [0, -30, "V+"], [0, 30, "V−"]], AMP + line("0,-30 0,-15") + line("0,30 0,15"),
      [["-", -17, -10], ["+", -17, 10]]],
    regulator: [80, 40, "U", [[-40, 0, "in"], [40, 0, "out"], [0, 20, "ground"]], box(-28, -15, 56, 27) + line("-40,0 -28,0") + line("28,0 40,0")
      + line("0,12 0,20"), [["REG", 0, -1]]],
    not: [60, 40, "U", [[-30, 0, "in"], [30, 0, "out"]], line("-30,0 -13,0") + shape("-13,-12 -13,12 9,0") + circle(12, 0, 3) + LEAD],
    and: [60, 40, "U", GATE, AND + LEAD],
    nand: [60, 40, "U", GATE, AND + BUBBLE],
    or: [60, 40, "U", GATE, OR + LEAD],
    nor: [60, 40, "U", GATE, OR + BUBBLE],
    xor: [60, 40, "U", GATE, OR + curve("M-21 -15Q-12 0 -21 15") + LEAD],
    // switches and protection
    switch: [60, 20, "S", ENDS, CONTACTS + line("-8.3,-1.1 9,-11")],
    button: [60, 20, "S", ENDS, CONTACTS + line("-12,-5 12,-5") + line("0,-5 0,-12") + line("-5,-12 5,-12")],
    changeover: [60, 40, "S", [[-30, 0, "common"], [30, -10], [30, 10]], circle(-10, 0, 2) + circle(10, -10, 2) + circle(10, 10, 2)
      + line("-30,0 -12,0") + line("12,-10 30,-10") + line("12,10 30,10") + line("-8.2,-.9 8.2,-9.1")],
    relay: [80, 60, "K", [[-40, -20, "coil"], [-40, 20, "coil"], [40, -20, "contact"], [40, 20, "contact"]], box(-28, -9, 16, 18) + line("-28,9 -12,-9")
      + line("-40,-20 -20,-20 -20,-9") + line("-40,20 -20,20 -20,9") + line("40,-20 20,-20 20,-12") + circle(20, -10, 2) + circle(20, 10, 2)
      + line("40,20 20,20 20,12") + line("19,8 10,-9") + '<line x1="-12" y1="0" x2="13" y2="0" stroke-dasharray="3 3"/>'],
    fuse: [60, 20, "F", ENDS, box(-16, -6, 32, 12) + line("-30,0 30,0")],
    // instruments
    voltmeter: [60, 40, "", ENDS, ROUND, [["V", 0, 0]]],
    ammeter: [60, 40, "", ENDS, ROUND, [["A", 0, 0]]],
    // a box with text and any number of ports: drawn like every other block
    box: [80, 40, "", null, ""],
  };
  return Object.fromEntries(Object.entries(table).map(([key, [w, h, ref, ports, art, marks = []]]) => [key, { w, h, ref, ports, art, marks }]));
})();

/** Signs and letters inside a symbol, upright and centred on x, y. */
function partMark(text, x, y, ink) {
  const at = d => `<path transform="translate(${n2(x)} ${n2(y)})" d="${d}"/>`;
  const drawn = { "+": "M-3.5 0H3.5M0 -3.5V3.5", "-": "M-3.5 0H3.5", "~": "M-7 0C-4 -7 -3 -7 0 0C3 7 4 7 7 0", pulse: "M-8 4H-4V-4H1V4H6V-4H8" }[text];
  return drawn ? at(drawn) : `<text x="${n2(x)}" y="${n2(y + 4)}" font-size="11" text-anchor="middle" fill="${ink}" stroke="none">${esc(text)}</text>`;
}

/** Ports of a part as they are after turning and mirroring it: [{ d (data for the file), x, y }]. */
function partPorts(d) {
  const { w, h, ports } = PARTS[d.part], a = d.angle * Math.PI / 180, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a));
  const turned = (x, y) => [(d.mirror ? -1 : 1) * (x * c - y * s) + 0, x * s + y * c + 0];
  return ports.map(([x, y, name = ""], n) => {
    const out = x === -w / 2 ? [-1, 0] : x === w / 2 ? [1, 0] : [0, y < 0 ? -1 : 1], [vx, vy] = turned(...out), [px, py] = turned(x, y);
    const side = Object.keys(SIDE_VEC).find(key => SIDE_VEC[key][0] === vx && SIDE_VEC[key][1] === vy), old = d.ports?.[n];
    if (d.part === "tap") return { x: px, y: py, d: { id: "p" + (n + 1), name, kind: "opt", side, dir: n ? "out" : "in" } };
    const free = d.part === "terminal" && old;                 // only a terminal has a signal and direction of its own
    return { x: px, y: py, d: { id: "p" + (n + 1), name, kind: free && has(PORT_KINDS, old.kind) ? old.kind : "dc", side,
      dir: free && has(DIRECTIONS, old.dir) ? old.dir : "io" } };
  });
}

const OPPOSITE = { L: "R", R: "L", T: "B", B: "T" }, OTHER_WAY = { in: "out", out: "in", io: "io" };
/** Ports of a block with a circuit inside, one for each terminal: it sticks out on the side away from the circuit. */
const circuitPorts = circuit => circuit.blocks.filter(d => d.part === "terminal").sort((a, b) => a.y - b.y || a.x - b.x).map(d => {
  const [{ d: q }] = partPorts(d);
  return { id: d.id, name: d.title.replace(/\s+/g, " ").trim(), kind: q.kind, side: OPPOSITE[q.side], dir: OTHER_WAY[q.dir] };
});

/** Small picture for the list of components. */
function circuitIcon(name) {
  const b = new Block({ ...newCircuitBlock(name), id: "", title: "", note: "" }), w = Math.max(b.w + 4, (b.h + 4) * 44 / 30, 60), h = w * 30 / 44;
  return `<svg width="44" height="30" viewBox="${n2(-w / 2)} ${n2(-h / 2)} ${n2(w)} ${n2(h)}" font-family="${FONT_FAMILY}">`
    + `${b.svg({ used: () => true, exporting: true })}</svg>`;
}

/** Turn or mirror a circuit: the parts themselves and where they are. */
function turnSheet(sheet, change, move) {
  const { blocks, wires } = clone(sheet);
  for (const d of blocks) {
    const block = new Block(d);
    change(block);
    [d.x, d.y] = move(d.x, d.y).map(v => v + 0);
    if (d.place) d.place = Object.keys(SIDE_VEC).find(s => SIDE_VEC[s].join() === move(...SIDE_VEC[d.place]).map(v => v + 0).join());
  }
  for (const w of wires) {
    w.via = w.via.map(([x, y]) => move(x, y).map(v => v + 0));
    if (w.label) w.label = [w.label[0], ...move(w.label[1], w.label[2]).map(v => v + 0)];
  }
  return { blocks, wires };
}

/** The port of a node that a line to `other` ({ d: its port, at: [x, y] }) leaves from. All lines start in the middle of the node. */
function facing(node, other, block) {
  const dx = other.at[0] - node.d.x, dy = other.at[1] - node.d.y, across = dx > 0 ? "R" : "L", along = dy > 0 ? "B" : "T";
  let side = Math.abs(dx) >= Math.abs(dy) ? across : along;
  if (dx && dy && other.d.side && block?.d.part !== "node") side = "LR".includes(other.d.side) ? along : across;      // one corner, not two
  return { block: node, d: { side }, x: 0, y: 0 };
}

// ---------------------------------------------------------------- library

const sheetPart = (id, type, title, x, y, more = {}) => ({ id, type, title, x, y, ...more });
const sheetWire = (id, a, b) => ({ id, a: a.split("."), b: b.split("."), kind: "dc", arrow: "none" });

/** Blocks that come with a circuit. They may leave out what the type of their parts already says. */
const READY_CIRCUITS = {
  "Circuit block": { title: "Circuit", circuit: { blocks: [sheetPart("in", "Input terminal", "in", 0, 0), sheetPart("out", "Output terminal", "out", 200, 0)],
    wires: [] } },
  "Adjustable DC voltage (battery, potentiometer)": {
    title: "Adjustable voltage", circuit: {
      blocks: [sheetPart("bt", "Battery", "BT1", 0, 0, { angle: 90, note: "9 V" }), sheetPart("rv", "Potentiometer", "RV1", 120, 0, { angle: 90, note: "10 kΩ" }),
        sheetPart("plus", "Output terminal", "+", 210, 0), sheetPart("minus", "Output terminal", "−", 210, 50)],
      wires: [sheetWire("w1", "bt.p1", "rv.p1"), sheetWire("w2", "bt.p2", "rv.p2"), sheetWire("w3", "rv.p3", "plus.p1"), sheetWire("w4", "rv.p2", "minus.p1")],
    },
  },
};

// Name in the list, part, and what differs from a plain part.
const CIRCUIT_TYPES = {
  "Input terminal": ["terminal", { title: "in", dir: "out" }], "Output terminal": ["terminal", { title: "out", dir: "in", mirror: true }],
  "Node (junction)": ["node"], "Box with text": ["box", { title: "Text" }],
  "Ground": ["ground"], "Chassis ground": ["chassis"], "Signal ground": ["signalground"], "Positive supply rail": ["vpos", { title: "V+" }],
  "Negative supply rail": ["vneg", { title: "V−" }], "Coaxial connector (BNC)": ["connector"],
  "Battery": ["battery"], "DC voltage source": ["vdc"], "Adjustable DC voltage source": ["vvar"], "AC voltage source": ["vac"], "Pulse source": ["vpulse"],
  "Current source": ["idc"], "Controlled voltage source": ["vcontrolled"], "Controlled current source": ["icontrolled"],
  "Resistor": ["resistor"], "Potentiometer": ["potentiometer"], "Variable resistor": ["rheostat"], "Thermistor": ["thermistor"],
  "Photoresistor (LDR)": ["photoresistor"], "Impedance": ["impedance"], "Capacitor": ["capacitor"], "Capacitor, polarized": ["electrolytic"],
  "Variable capacitor": ["varicap"], "Inductor": ["inductor"], "Inductor with core": ["core"], "Transformer": ["transformer"], "Crystal": ["crystal"],
  "Piezo actuator": ["piezo"], "Heater / Peltier element": ["heater"], "Lamp": ["lamp"], "Motor": ["motor"],
  "Diode": ["diode"], "Zener diode": ["zener"], "Schottky diode": ["schottky"], "LED": ["led"], "Photodiode": ["photodiode"], "Varactor diode": ["varactor"],
  "TVS diode": ["tvs"], "Bridge rectifier": ["bridge"],
  "NPN transistor": ["npn"], "PNP transistor": ["pnp"], "N-channel MOSFET": ["nmos"], "P-channel MOSFET": ["pmos"], "N-channel JFET": ["njfet"],
  "P-channel JFET": ["pjfet"], "IGBT": ["igbt"], "Phototransistor": ["phototransistor"], "Optocoupler": ["optocoupler"],
  "Operational amplifier": ["opamp"], "Operational amplifier with supply pins": ["opamp5"], "Voltage regulator": ["regulator"],
  "NOT gate": ["not"], "AND gate": ["and"], "NAND gate": ["nand"], "OR gate": ["or"], "NOR gate": ["nor"], "XOR gate": ["xor"],
  "Switch": ["switch"], "Push button": ["button"], "Changeover switch (SPDT)": ["changeover"], "Relay": ["relay"], "Fuse": ["fuse"],
  "Voltmeter": ["voltmeter"], "Ammeter": ["ammeter"],
};

/** Optical parts that are drawn on the line itself. They stand in the optical list. */
const LINE_PARTS = { "In-line optical tap": ["tap", { domain: "optical", glyph: "tap" }] };
LIBRARY.optical.splice(LIBRARY.optical.findIndex(([name]) => name === "Optical tap") + 1, 0, ...Object.keys(LINE_PARTS).map(name => [name, "tap", ""]));

LIBRARY.circuit = [...Object.keys(READY_CIRCUITS), ...Object.keys(CIRCUIT_TYPES)].map(name => [name, "", ""]);
/** Families of the component list. Circuit parts are "generic" in the file, which the desktop program knows. */
const FAMILIES = { ...DOMAINS, circuit: ["Circuit", "#FFF6DC", "#7A5A00"] };

/** Shown by the Example button next to the setup from the desktop program. */
const CIRCUIT_EXAMPLE = {
  format: FORMAT, version: VERSION, title: "Example: adjustable voltage for a piezo",
  description: "The potentiometer divides the battery voltage. Double-click the block to see or change its circuit.",
  blocks: [
    { id: "supply", type: "Adjustable DC voltage (battery, potentiometer)", x: 0, y: 0 },
    { id: "piezo", type: "Piezo actuator", title: "PZ1", note: "0 to 9 V", x: 260, y: 0, angle: 90 },
  ],
  wires: [{ id: "w1", a: ["supply", "plus"], b: ["piezo", "p1"] }, { id: "w2", a: ["supply", "minus"], b: ["piezo", "p2"] }],
};

/** A fresh circuit part or block with a circuit, without id and place. */
function newCircuitBlock(name) {
  const base = { type: name, title: "", note: "", show_note: true, domain: "generic", shape: "rect", glyph: "", x: 0, y: 0, w: 120, h: 60,
    angle: 0, mirror: false, ports: [] };
  if (has(READY_CIRCUITS, name)) {
    const { title, circuit } = READY_CIRCUITS[name], sheet = checkSheet(circuit);
    return { ...base, title, domain: "control", circuit: sheet, ports: circuitPorts(sheet) };
  }
  const [part, { dir, ...more } = {}] = CIRCUIT_TYPES[name] || LINE_PARTS[name], { w, h } = PARTS[part], block = { ...base, part, w, h, ...more };
  if (part === "box") {
    block.ports = ["L", "R"].map((side, n) => ({ id: "p" + (n + 1), name: "", kind: "dc", side, dir: "io" }));
  } else {
    if (dir) block.ports = [{ kind: "dc", dir }];
    block.ports = partPorts(block).map(q => q.d);
  }
  return block;
}
