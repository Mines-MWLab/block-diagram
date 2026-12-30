// The text that explains the file format to an AI agent, so that it can turn a sketch into a diagram file. The lists in it are
// made from js/library.js, so they always match the program.
"use strict";

const HANDOFF_EXAMPLE = {
  format: FORMAT, version: VERSION, theme: "line", title: "", description: "",
  blocks: [
    { id: "laser", type: "Laser", title: "Laser 1550 nm", x: 0, y: 0, ports: [{ id: "out", kind: "opt", side: "R", dir: "out" }] },
    { id: "eom", type: "Phase modulator (EOM)", title: "EOM", x: 200, y: 0, ports: [{ id: "in", kind: "opt", side: "L", dir: "in" },
      { id: "out", kind: "opt", side: "R", dir: "out" }, { id: "rf", kind: "rf", side: "B", dir: "in" }] },
    { id: "pd", type: "Photodetector", title: "PD", x: 380, y: 0, ports: [{ id: "in", kind: "opt", side: "L", dir: "in" },
      { id: "rf", kind: "rf", side: "R", dir: "out" }] },
    { id: "lo", type: "Local oscillator", title: "LO", x: 200, y: 160, ports: [{ id: "out", kind: "rf", side: "T", dir: "out" }] },
    { id: "lo_model", type: "Text label", title: "10 MHz", x: 280, y: 160, follow: "lo", place: "R" },
  ],
  wires: [
    { id: "w1", a: ["laser", "out"], b: ["eom", "in"], kind: "fiber" },
    { id: "w2", a: ["eom", "out"], b: ["pd", "in"], kind: "fiber" },
    { id: "w3", a: ["lo", "out"], b: ["eom", "rf"], kind: "rf", note: "+10 dBm" },
  ],
};

/** An electrical circuit, and a block that has it inside. */
const HANDOFF_CIRCUIT = {
  id: "supply", type: "Circuit block", title: "Adjustable voltage", x: 0, y: 0,
  circuit: {
    blocks: [
      { id: "bt", type: "Battery", title: "BT1", note: "9 V", x: 0, y: 0, angle: 90 },
      { id: "rv", type: "Potentiometer", title: "RV1", note: "10 kΩ", x: 120, y: 0, angle: 90 },
      { id: "plus", type: "Output terminal", title: "+", x: 210, y: 0 },
      { id: "minus", type: "Output terminal", title: "−", x: 210, y: 50 },
    ],
    wires: [{ id: "c1", a: ["bt", "p1"], b: ["rv", "p1"] }, { id: "c2", a: ["bt", "p2"], b: ["rv", "p2"] },
      { id: "c3", a: ["rv", "p3"], b: ["plus", "p1"] }, { id: "c4", a: ["rv", "p2"], b: ["minus", "p1"] }],
  },
};

function handoffText() {
  const table = entries => Object.entries(entries).map(([key, label]) => `\`${key}\` ${Array.isArray(label) ? label[0] : label}`).join(", ");
  const ports = list => list.map(q => `${q.id}${q.name ? ` "${q.name}"` : ""} ${q.kind} ${q.side} ${q.dir}`).join("; ") || "no ports";
  const parts = LIBRARY.circuit.map(([name]) => newBlock("circuit", name)).filter(b => b.part && PARTS[b.part].ports).map(b =>
    `- \`${b.type}\` (${b.w} x ${b.h}): ` + partPorts(b).map(q => `${q.d.id}${q.d.name ? ` "${q.d.name}"` : ""} at ${q.x}, ${q.y}`).join("; ")).join("\n");
  const library = Object.entries(LIBRARY).filter(([family]) => family !== "circuit").map(([family, entries]) => `### ${FAMILIES[family][0]}\n\n` + entries.map(([name]) => {
    const b = newBlock(family, name);
    return `- \`${name}\` (symbol \`${b.glyph || "none"}\`, ${b.w} x ${b.h}): ${ports(b.ports)}${b.part ? ". Drawn as part of the line, with fixed ports and no title" : ""}`;
  }).join("\n")).join("\n\n");
  return `# Task: turn a sketch into a Block Diagram file

You get one or more images of a sketch, whiteboard, slide or screenshot of an optical, RF, control or electrical setup. Redraw it as **one JSON
file** that the program Block Diagram (https://mines-mwlab.github.io/block-diagram/) can open. If no image is attached, ask for it.

## What to deliver

- One file whose name ends in \`.bdg\`. It is plain UTF-8 JSON. If you cannot make files, answer with the whole JSON in one code block.
- Strict JSON: no comments, no trailing commas, nothing left out with "...".
- Outside the JSON, list briefly what you could not read, what is cut off at the edge of the image, and what you assumed.
- Draw what is in the image. Do not add components, values or model numbers that are not there. Ignore spell-check marks, cursors,
  photos and other things that are not part of the diagram.

## How to work

1. List every component, every text and every line in the image, with the two ends of each line and its arrowheads.
2. Pick the closest component type from the list below for each one. Use a generic block if nothing fits.
3. Decide which side of each block every line leaves from, and give the block exactly those ports.
4. Choose coordinates that keep the arrangement of the image. Put blocks on a common line exactly in line, so connections are straight.
5. Write the JSON, then go through the checks at the end.

## File

\`\`\`
{ "format": "${FORMAT}", "version": ${VERSION}, "theme": "line", "title": "", "description": "", "blocks": [ ... ], "wires": [ ... ] }
\`\`\`

- \`format\` and \`version\` must be exactly these.
- \`jumps\`: set it to \`true\` if the image draws small arcs where lines cross without a connection. Otherwise leave it out.
- \`theme\`: \`"line"\` is a plain black line drawing with red optical paths. Leave the key out for the standard look with coloured blocks.
- \`title\`, \`description\`: printed above the diagram. Leave them empty unless the image has a heading.

## Blocks

| Key | Meaning |
|---|---|
| \`id\` | Required. Any text, unique among all blocks **and** wires. |
| \`type\` | Name from the component list, spelled exactly the same. It supplies every key that you leave out. |
| \`x\`, \`y\` | Required. **Centre** of the block. x grows to the right, y grows **downwards**. Whole multiples of 20. |
| \`title\` | Text of the block. \`\\n\` starts a new line. Use \`""\` if the image shows no text. |
| \`note\` | Smaller text under the title: make, model, settings. |
| \`w\`, \`h\` | Smallest width and height, multiples of 20. A block grows by itself if its text needs room. |
| \`ports\` | List of the points where lines connect, see below. If you give it, it replaces all ports of the type. |
| \`glyph\` | Symbol. \`""\` is a plain box with the title inside. |
| \`domain\` | Family (colour): ${table(DOMAINS)}. |
| \`shape\` | ${table(SHAPES)}. |
| \`arrows\` | Left out. Only if the arrowhead at one port differs from the connection: \`{ "port id": "hide" }\` or \`"show"\`. |
| \`angle\`, \`mirror\` | Turn the symbol clockwise by 0, 90, 180 or 270, or flip it left to right (true). They do **not** move the ports: give each port its final side. |
| \`follow\`, \`place\` | Only for text labels, see below. |

Symbols that exist: ${Object.keys(GLYPHS).map(k => `\`${k}\``).join(", ")}.

### Ports

\`{ "id": "p1", "name": "", "kind": "opt", "side": "L", "dir": "in" }\`

- \`id\`: unique within the block. \`name\`: short text printed at the port, or \`""\`.
- \`kind\`: ${table(PORT_KINDS)}.
- \`side\`: ${table(SIDES)}. \`dir\`: ${table(DIRECTIONS)}.
- One port on a side sits in its middle. Several are spread evenly around the middle in the order of the list, 20 to 40 apart, from
  top to bottom or from left to right. A connection is straight if its two ports have the same x or the same y.
- A block without a line on some side needs no port there. For a line that is cut off by the edge of the image, make the port and
  leave it unconnected.

### Text labels and frames

- Text that belongs to a block goes into its \`title\` or \`note\`. For extra text beside a block use a \`Text label\` with
  \`"follow": "<id of the block>"\` and \`"place"\`: ${table(PLACES)}. The program then positions it and moves it with the block.
- Other free text is a \`Text label\` without \`follow\`.
- A box drawn around several blocks is a \`Frame\`. Its \`w\` and \`h\` must cover the blocks inside and leave 30 or more around them.

### Electrical circuits

Draw resistors, batteries, transistors and the like with the circuit parts listed at the end.

- \`title\` is the name (\`R1\`) and \`note\` the value (\`10 kΩ\`), both printed next to the symbol. Leave out what the image does not show.
- Leave out \`ports\`, \`w\` and \`h\`. The ports of a part are fixed: \`p1\`, \`p2\` ... at the places in the list, counted from its centre.
- Unlike in other blocks, \`angle\` and \`mirror\` **do** move the ports. Most parts lie flat with \`p1\` on the left: \`"angle": 90\` puts \`p1\` on
  top, 180 on the right, 270 at the bottom.
- \`x\` and \`y\` are multiples of 10. Put parts about 100 to 120 apart.
- Lines have no arrows. Several lines may end on one port. Where a line branches elsewhere, use a \`Node (junction)\` and connect
  every line to its port \`p1\`.
- \`Box with text\` is a box with any text and with ports as in other blocks.

If the image shows a circuit inside a box, make one block of type \`Circuit block\` with the key \`"circuit": { "blocks": [ ... ], "wires": [ ... ] }\`.
The circuit has its own coordinates and its own ids. Every \`Input terminal\` and \`Output terminal\` in it is a port of the block: the id
of the terminal is the id of the port, its \`title\` the name. Input terminals point to the right and make a port on the left side of the block,
output terminals the other way round. The block gets its size from the circuit, about 40 wider and 30 higher than it. Example:

\`\`\`json
${JSON.stringify(HANDOFF_CIRCUIT, null, 1)}
\`\`\`

A wire outside connects to it with \`"a": ["supply", "plus"]\`.

### In the line drawing theme

- Amplifiers, mixers, RF phase shifters, RF terminations, \`DC block (symbol only)\`, circulators, single sources, summing junctions, photodetectors, fiber spools and polarization controllers are
  drawn as the bare symbol, about 60 x 60. Other blocks are boxes.
- A block with a symbol has its title outside: above it, or on another side if there are ports on top. Leave room for it.
  A block without a symbol, or with \`pid\`, \`phase\` (outside the RF family) or \`box\`, has its title inside.
- Amplifiers point to the right. For one that points up use \`"angle": 270\`, down \`"angle": 90\`, left \`"mirror": true\`.
- The flat side of a photodetector is on the left, towards the light. For light from above use \`"angle": 90\`.

## Wires

| Key | Meaning |
|---|---|
| \`id\` | Required, unique. |
| \`a\`, \`b\` | Required. \`["block id", "port id"]\` of the start and of the end. |
| \`kind\` | ${table(WIRE_KINDS)}. |
| \`arrow\` | \`"forward"\` (at b, the default), \`"back"\`, \`"both"\` or \`"none"\`. The line drawing theme shows no arrows on optical lines. |
| \`note\` | Text at the line, or left out. |
| \`colour\` | Only if the image uses a special colour, as \`"#RRGGBB"\`. |
| \`via\` | Leave it out. The program finds a route with right angles around the blocks. |

- An \`opt\` port only connects to an \`opt\` port (kind \`fiber\` or \`beam\`) or an \`any\` port. \`rf\` and \`dc\` ports may be mixed.
- A line that splits needs a block at the split (splitter, tap or coupler). A port may also have several electrical wires.

## Several diagrams

If the images show several independent diagrams, make one file per diagram, or one project file whose name ends in \`.bdproj\`:
\`{ "format": "${PROJECT}", "version": ${VERSION}, "tabs": [ { "name": "...", "diagram": { ... } } ] }\`. Each \`diagram\` is a complete
file as described above.

## Distances

Blocks are usually 120 x 60. Use about 180 to 200 from centre to centre in a row and 140 to 160 between rows. Blocks must not
overlap (frames may contain blocks).

## Component list

Each line: name (symbol, size): its ports as id "name" kind side dir.

${library}

### Circuit parts

Each line: name (width x height): its ports as id "name" at x, y from the centre, for \`"angle": 0\`. y grows downwards.

${parts}

## Example

A laser, a modulator driven by an oscillator below it, and a detector:

\`\`\`json
${JSON.stringify(HANDOFF_EXAMPLE, null, 1)}
\`\`\`

## Check before you answer

- The JSON parses. \`format\` and \`version\` are right.
- All ids are unique. Every \`a\` and \`b\` names a block and a port that exist. Every \`follow\` names a block that exists.
- Every \`type\` is in one of the lists, and every \`kind\`, \`side\`, \`dir\`, \`shape\`, \`domain\` and \`glyph\` is one of the listed values.
- No optical port is wired to an electrical one.
- Blocks do not overlap, and the arrangement matches the image.
- Every component and every line of the image is there once, and nothing else.

Tell the user how to open it: in Block Diagram press **Open** and choose the file, drop the file on the sheet, or copy the JSON and
press Ctrl+V on the sheet.
`;
}
