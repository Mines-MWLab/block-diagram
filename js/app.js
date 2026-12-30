// The editor: mouse, keyboard, side panels, undo, files. The diagram itself lives in diagram.js.
"use strict";

const $ = id => document.getElementById(id);
const EXT = ".bdg", MIME_NEW = "application/x-piclab-new-block", MIME_COPY = "application/x-piclab-blocks";
const EMPTY = { title: "", description: "", blocks: [], wires: [] };
const sheet = $("sheet"), stage = $("stage");

let diagram = new Diagram(clone(EMPTY));
let selection = new Set();                                     // ids of blocks and wires
let view = { x: 0, y: 0, scale: 1 };                           // screen = sheet * scale + (x, y)
let undoStack = [], redoStack = [], state = "", clean = "";    // snapshots of the diagram as text
let file = { name: "", handle: null, stamp: null, saved: null };
let drag = null;                                               // what the mouse is doing: { move(event), end(event) }
let typing = 0, spaceDown = false, clipboard = null;

const snapshot = () => JSON.stringify(diagram.toData());
const modified = () => snapshot() !== clean;
const selectedBlocks = () => [...selection].map(id => diagram.blocks.get(id)).filter(Boolean);
/** The one selected block or wire, or null. */
const single = () => (selection.size === 1 ? diagram.blocks.get([...selection][0]) || diagram.wires.get([...selection][0]) : null) || null;

function say(text) {
  $("status").textContent = text;
  clearTimeout(say.timer);
  say.timer = setTimeout(() => { $("status").textContent = ""; }, 8000);
}

// ---------------------------------------------------------------- drawing

sheet.insertAdjacentHTML("afterbegin", SVG_DEFS);

function render() {
  sheet.setAttribute("font-family", theme.family);
  $("content").innerHTML = diagram.svg({ selection });
  $("hint").hidden = diagram.blocks.size > 0;
}

function placeView() {
  $("view").setAttribute("transform", `translate(${view.x} ${view.y}) scale(${view.scale})`);
  const step = (view.scale > .6 ? 20 : 100) * view.scale;
  stage.style.backgroundImage = "radial-gradient(circle, #C9CED6 1px, transparent 1.4px)";
  stage.style.backgroundSize = `${step}px ${step}px`;
  stage.style.backgroundPosition = `${view.x - step / 2}px ${view.y - step / 2}px`;
}

function toSheet(event) {
  const r = sheet.getBoundingClientRect();
  return [(event.clientX - r.left - view.x) / view.scale, (event.clientY - r.top - view.y) / view.scale];
}

function zoom(factor, x = stage.clientWidth / 2, y = stage.clientHeight / 2) {
  const scale = Math.min(6, Math.max(.1, view.scale * factor)), f = scale / view.scale;
  view = { x: x - (x - view.x) * f, y: y - (y - view.y) * f, scale };
  placeView();
}

function fit() {
  const box = diagram.bounds(), W = stage.clientWidth, H = stage.clientHeight;
  if (box) {
    const [l, t, r, b] = grow(box, 30), scale = Math.max(.1, Math.min(1.3, W / (r - l), H / (b - t)));
    view = { x: W / 2 - (l + r) / 2 * scale, y: H / 2 - (t + b) / 2 * scale, scale };
  } else {
    view = { x: Math.round(W / 2), y: Math.round(H / 2), scale: 1 };
  }
  placeView();
}

function updateTitle() {
  $("theme").value = diagram.info.theme || "standard";
  const star = modified() ? "*" : "", name = file.name || "Untitled";
  $("name").textContent = star + name;
  $("name").title = name;
  document.title = `${star}${name} - Block Diagram`;
  const button = name_ => document.querySelector(`#toolbar [data-do=${name_}]`);
  button("undo").disabled = !undoStack.length && snapshot() === state;
  button("redo").disabled = !redoStack.length;
  for (const n of ["rotate", "flip"]) button(n).disabled = !selectedBlocks().length;
  button("remove").disabled = !selection.size;
}

// ---------------------------------------------------------------- undo

/** Call after every finished change: records an undo step if something changed. */
function commit() {
  clearTimeout(typing);
  typing = 0;
  const now = snapshot();
  if (now !== state) {
    undoStack.push(state);
    undoStack.splice(0, undoStack.length - 200);
    redoStack = [];
    state = now;
  }
  updateTitle();
}

/** Call while the user is typing: one undo step per pause. */
function commitSoon() {
  clearTimeout(typing);
  typing = setTimeout(commit, 700);
  updateTitle();
}

function step(source, target) {
  if (!source.length || drag) return;
  target.push(state);
  state = source.pop();
  diagram = new Diagram(JSON.parse(state));
  selection = new Set([...selection].filter(id => diagram.blocks.has(id) || diagram.wires.has(id)));
  render();
  showSelection();
  updateTitle();
}

function reset(content, newFile = { name: "", handle: null, stamp: null, saved: null }) {
  clearTimeout(typing);
  typing = 0;
  diagram = new Diagram(clone(content));
  selection = new Set();
  file = newFile;
  undoStack = [];
  redoStack = [];
  state = clean = snapshot();
  render();
  showSelection();
  updateTitle();
  fit();
}

// ---------------------------------------------------------------- editing

function select(ids) {
  if (typing) commit();
  selection = new Set(ids);
  render();
  showSelection();
  updateTitle();
}

function addComponent(family, name, x, y) {
  commit();
  const block = new Block({ ...newBlock(family, name), x: snap(x), y: snap(y), id: newId() });
  diagram.blocks.set(block.d.id, block);
  diagram.routeAll();
  select([block.d.id]);
  commit();
  return block;
}

/** Double-click in the list: to the right of the selected block, else in the middle of the view. */
function addNext(family, name) {
  const chosen = selectedBlocks();
  let x = (stage.clientWidth / 2 - view.x) / view.scale, y = (stage.clientHeight / 2 - view.y) / view.scale;
  if (chosen.length === 1 && chosen[0].d.shape !== "frame") [x, y] = [chosen[0].d.x + chosen[0].w / 2 + 120, chosen[0].d.y];
  while (diagram.obstacles().some(b => inBox(grow(b.box(), 6), x, y))) y += 100;
  const [l, t, r, b] = grow(addComponent(family, name, x, y).box(), 40).map(v => v * view.scale);
  const shift = (low, high, at, size) => (low + at < 0 ? -low : high + at > size ? size - high : at);
  view.x = shift(l, r, view.x, stage.clientWidth);
  view.y = shift(t, b, view.y, stage.clientHeight);
  placeView();
  sheet.focus();
}

function removeSelected() {
  if (!selection.size) return;
  commit();
  diagram.remove(selection);
  select([]);
  commit();
}

function eachBlock(change) {
  if (!selectedBlocks().length) return;
  commit();
  selectedBlocks().forEach(change);
  diagram.routeAll();
  render();
  showSelection();
  commit();
}

/** Wires with bend points between two selected blocks: their bend points travel along. */
function innerWires() {
  return [...diagram.wires.values()].filter(w => w.d.via.length && selection.has(w.d.a[0]) && selection.has(w.d.b[0]));
}

function nudge(dx, dy) {
  for (const w of innerWires()) w.d.via = w.d.via.map(([x, y]) => [x + dx, y + dy]);
  diagram.mover(selectedBlocks())(dx, dy);
  diagram.routeAll();
  render();
  showSelection();
  commit();
}

/** Snap the selected labels to the one other selected block, or each to the block nearest to it. */
function snapLabels() {
  const labels = selectedBlocks().filter(Diagram.isLabel), others = selectedBlocks().filter(b => !Diagram.isLabel(b));
  if (!labels.length || others.length > 1) return;
  commit();
  for (const label of labels) {
    const target = others[0] || diagram.nearest(label);
    if (!target) return say("There is no block to snap to yet.");
    if (label.d.follow !== target.d.id) delete label.d.place;
    label.d.follow = target.d.id;
  }
  finishChange();
  say(labels.length === 1 ? `Snapped to "${blockName(diagram.blocks.get(labels[0].d.follow))}". The label now moves with it.`
    : "The labels now move with their block.");
}

function releaseLabels() {
  for (const b of selectedBlocks()) {
    delete b.d.follow;
    delete b.d.place;
  }
  finishChange();
}

function setTheme(name) {
  commit();
  const data = diagram.toData();
  delete data.theme;
  diagram = new Diagram(name === "standard" ? data : { ...data, theme: name });
  render();
  showSelection();
  commit();
}

function selectionData() {
  const blocks = selectedBlocks().map(b => b.d), ids = new Set(blocks.map(d => d.id));
  const wires = [...diagram.wires.values()].map(w => w.d).filter(d => ids.has(d.a[0]) && ids.has(d.b[0]));
  return clone({ format: FORMAT, version: VERSION, blocks, wires });
}

function insert(data) {
  if (!data.blocks.length) return;
  commit();
  const ids = new Map(data.blocks.map(d => [d.id, newId()]));
  const taken = new Set([...diagram.blocks.values()].map(b => b.d.x + "," + b.d.y));
  let shift = 0;
  while (data.blocks.some(d => taken.has((d.x + shift) + "," + (d.y + shift)))) shift += 40;
  for (const d of data.blocks) {
    const block = new Block({ ...d, id: ids.get(d.id), x: d.x + shift, y: d.y + shift });
    if (ids.has(d.follow)) block.d.follow = ids.get(d.follow);
    else delete block.d.follow;
    diagram.blocks.set(block.d.id, block);
  }
  for (const d of data.wires) {
    const wire = new Wire({ ...d, id: newId(), a: [ids.get(d.a[0]), d.a[1]], b: [ids.get(d.b[0]), d.b[1]],
      via: d.via.map(([x, y]) => [x + shift, y + shift]) }, diagram);
    diagram.wires.set(wire.d.id, wire);
  }
  diagram.routeAll();
  select(ids.values());
  commit();
}

// ---------------------------------------------------------------- mouse on the sheet

const itemAt = target => {
  const element = target.closest?.("[data-block], [data-wire]");
  if (!element) return null;
  return diagram.blocks.get(element.dataset.block) || diagram.wires.get(element.dataset.wire) || null;
};

function startPan(event) {
  const x = view.x - event.clientX, y = view.y - event.clientY;
  sheet.classList.add("pan");
  return {
    move(e) {
      view.x = x + e.clientX;
      view.y = y + e.clientY;
      placeView();
    },
    end() { sheet.classList.toggle("pan", spaceDown); },
  };
}

function startRubberBand(event) {
  const [x, y] = toSheet(event), before = event.ctrlKey || event.metaKey || event.shiftKey ? new Set(selection) : new Set();
  select(before);
  return {
    move(e) {
      const [u, v] = toSheet(e), box = [Math.min(x, u), Math.min(y, v), Math.max(x, u), Math.max(y, v)];
      const meets = b => b[0] <= box[2] && b[2] >= box[0] && b[1] <= box[3] && b[3] >= box[1];
      const inside = b => box[0] > b[0] && box[1] > b[1] + 24 && box[2] < b[2] && box[3] < b[3];
      selection = new Set(before);
      for (const b of diagram.blocks.values()) {
        if (meets(b.box()) && !(b.d.shape === "frame" && inside(b.box()))) selection.add(b.d.id);
      }
      for (const w of diagram.wires.values()) {
        if (w.segments().some(([p, q]) => meets([Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]),
          Math.max(p[1], q[1])]))) selection.add(w.d.id);
      }
      render();
      $("overlay").innerHTML = `<rect x="${box[0]}" y="${box[1]}" width="${box[2] - box[0]}" height="${box[3] - box[1]}" `
        + `fill="${SELECT}" fill-opacity=".08" stroke="${SELECT}" stroke-width="${1 / view.scale}"/>`;
    },
    end() { select(selection); },
  };
}

function startMove(event, block) {
  const [x, y] = toSheet(event), toggle = event.ctrlKey || event.metaKey, was = selection.has(block.d.id);
  if (toggle) {
    select(was ? [...selection].filter(id => id !== block.d.id) : [...selection, block.d.id]);
    if (was) return null;
  } else if (!was) {
    select([block.d.id]);
  }
  const ids = new Set(selectedBlocks().map(b => b.d.id)), moveBy = diagram.mover(selectedBlocks());
  const wires = innerWires().map(w => [w, w.d.via]), { x: x0, y: y0 } = block.d;
  let moved = false;
  return {
    move(e) {
      const [u, v] = toSheet(e);
      if (!moved && Math.hypot(u - x, v - y) * view.scale < 4) return;
      moved = true;
      moveBy(u - x, v - y);
      const dx = block.d.x - x0, dy = block.d.y - y0;
      for (const [w, via] of wires) w.d.via = via.map(p => [Math.trunc(p[0] + dx), Math.trunc(p[1] + dy)]);
      diagram.routeBlocks(ids);
      render();
    },
    end() {
      if (moved) finishChange();
      else if (was && !toggle && selection.size > 1) select([block.d.id]);
    },
  };
}

function finishChange() {
  diagram.routeAll();
  render();
  showSelection();
  commit();
}

function startResize(block) {
  const [left, top] = block.box();
  return {
    move(e) {
      const [u, v] = toSheet(e);
      block.d.w = Math.max(40, snap(u - left, 20));
      block.d.h = Math.max(20, snap(v - top, 20));
      block.rebuild();
      block.d.x = Math.round(left + block.w / 2);
      block.d.y = Math.round(top + block.h / 2);
      diagram.routeBlocks(new Set([block.d.id]));
      render();
    },
    end: finishChange,
  };
}

function startBend(event, wire) {
  const [x, y] = toSheet(event);
  if (event.ctrlKey || event.metaKey) {
    const id = wire.d.id;
    select(selection.has(id) ? [...selection].filter(e => e !== id) : [...selection, id]);
    return null;
  }
  let n = wire.viaAt(x, y), moved = false;
  select([wire.d.id]);
  return {
    move(e) {
      const [u, v] = toSheet(e);
      if (!moved && Math.abs(u - x) + Math.abs(v - y) < 8) return;
      if (n < 0) {
        n = wire.legAt(x, y);
        wire.d.via.splice(n, 0, [0, 0]);
      }
      moved = true;
      wire.d.via[n] = [snap(u), snap(v)];
      wire.reroute();
      render();
    },
    end() { if (moved) finishChange(); },
  };
}

function startWire(port) {
  const at = q => [q.block.d.x + q.x, q.block.d.y + q.y], colour = PORT_COLOUR[port.d.kind], [x, y] = at(port);
  /** Port under the cursor, or the nearest free port of the block under the cursor. */
  const findTarget = (u, v) => {
    const distance = q => Math.abs(at(q)[0] - u) + Math.abs(at(q)[1] - v);
    const nearest = list => list.reduce((p, q) => (!p || distance(q) < distance(p) ? q : p), null);
    const ports = [...diagram.blocks.values()].filter(b => b !== port.block).flatMap(b => [...b.ports.values()]);
    return nearest(ports.filter(q => distance(q) < 16)) || nearest(ports.filter(q => inBox(q.block.box(), u, v)
      && !diagram.portUsed(q) && compatible(port.d.kind, q.d.kind)));
  };
  return {
    move(e) {
      let [u, v] = toSheet(e);
      const target = findTarget(u, v);
      if (target) [u, v] = at(target);
      $("overlay").innerHTML = `<path d="M${x} ${y}L${u} ${v}" stroke="${colour}" stroke-width="1.8" stroke-dasharray="7 4"/>`
        + (target ? `<circle cx="${u}" cy="${v}" r="7" fill="${PORT_COLOUR[target.d.kind]}"/>` : "");
    },
    end(e) {
      const target = findTarget(...toSheet(e));
      if (!target) return;
      commit();
      const [wire, message] = diagram.connect(port, target);
      if (message) say(message);
      if (wire) select([wire.d.id]);
      commit();
    },
  };
}

// Every redraw replaces what is under the mouse, and browsers send no dblclick event then: count the clicks here.
let lastClick = { time: -1e9, x: 0, y: 0 }, isDouble = false;

function doubleClick(event) {
  const item = itemAt(document.elementFromPoint(event.clientX, event.clientY));
  const n = item instanceof Wire ? item.viaAt(...toSheet(event)) : -1;
  if (n >= 0) {
    item.d.via.splice(n, 1);
    finishChange();
  } else if (item) {
    if (!selection.has(item.d.id) || selection.size > 1) select([item.d.id]);
    focusNote();
  }
}

sheet.addEventListener("pointerdown", event => {
  if (drag) return;
  isDouble = event.button === 0 && event.timeStamp - lastClick.time < 450
    && Math.hypot(event.clientX - lastClick.x, event.clientY - lastClick.y) < 5;
  lastClick = { time: isDouble || event.button ? -1e9 : event.timeStamp, x: event.clientX, y: event.clientY };
  hideMenu();
  sheet.focus();
  if (event.button === 1 || (event.button === 0 && spaceDown)) {
    event.preventDefault();
    drag = startPan(event);
  } else if (event.button === 0) {
    if (typing) commit();
    const item = itemAt(event.target), port = event.target.closest("[data-port]");
    if (event.target.dataset.corner) drag = startResize(item);
    else if (port) drag = startWire(item.ports.get(port.dataset.port));
    else if (item instanceof Block) drag = startMove(event, item);
    else if (item instanceof Wire) drag = startBend(event, item);
    else drag = startRubberBand(event);
  }
  if (drag) sheet.setPointerCapture(event.pointerId);
});
sheet.addEventListener("pointermove", event => drag?.move(event));
for (const name of ["pointerup", "pointercancel"]) {
  sheet.addEventListener(name, event => {
    const done = drag;
    drag = null;
    $("overlay").innerHTML = "";
    done?.end(event);
    if (isDouble && name === "pointerup" && Math.hypot(event.clientX - lastClick.x, event.clientY - lastClick.y) < 5) doubleClick(event);
    isDouble = false;
  });
}
sheet.addEventListener("mousedown", event => { if (event.button === 1) event.preventDefault(); });
sheet.addEventListener("wheel", event => {
  event.preventDefault();
  const r = sheet.getBoundingClientRect(), pixels = event.deltaY * (event.deltaMode ? 33 : 1);
  zoom(1.15 ** (-pixels / (event.ctrlKey ? 15 : 100)), event.clientX - r.left, event.clientY - r.top);
}, { passive: false });

// ---------------------------------------------------------------- components list

function glyphIcon(name, domain) {
  const [, fill, edge] = DOMAINS[domain];
  return `<svg width="44" height="30" viewBox="-22 -15 44 30" font-family="${FONT_FAMILY}">`
    + (name ? glyphSvg(name, edge) : `<rect x="-15" y="-9" width="30" height="18" fill="${fill}" stroke="${edge}" stroke-width="1.5"/>`)
    + "</svg>";
}

for (const [family, entries] of Object.entries(LIBRARY)) {
  const [label, fill, edge] = DOMAINS[family], section = document.createElement("section");
  section.innerHTML = `<h3 style="background:${fill};color:${edge}">${label}</h3>` + entries.map(([name, glyph]) =>
    `<div draggable="true" data-name="${esc(name)}" title="Drag onto the sheet, or double-click">`
    + `${glyphIcon(glyph, GENERIC_DOMAIN[name] || family)}${esc(name)}</div>`).join("");
  section.addEventListener("dragstart", event => {
    event.dataTransfer.setData(MIME_NEW, family + "|" + event.target.dataset.name);
    event.dataTransfer.effectAllowed = "copy";
  });
  section.addEventListener("dblclick", event => {
    const name = event.target.closest("div[data-name]")?.dataset.name;
    if (name) addNext(family, name);
  });
  $("library").append(section);
  const button = document.createElement("button");
  button.textContent = { eo: "Opt + RF", control: "Control" }[family] || label;
  button.title = `Show the ${label} components`;
  button.style.cssText = `background:${fill};color:${edge};border-color:${edge}`;
  button.onclick = () => {
    $("search").value = "";
    filterLibrary();
    $("library").scrollTop = section.offsetTop;
  };
  $("families").append(button);
}

function filterLibrary() {
  const words = $("search").value.toLowerCase().split(/\s+/);
  for (const section of $("library").children) {
    const family = section.firstChild.textContent;
    let shown = 0;
    for (const row of section.querySelectorAll("div")) {
      const text = (row.dataset.name + " " + family).toLowerCase();
      row.hidden = !words.every(w => text.includes(w));
      shown += !row.hidden;
    }
    section.hidden = !shown;
  }
}
$("search").addEventListener("input", filterLibrary);

document.addEventListener("dragover", event => {
  const types = event.dataTransfer.types;
  if (types.includes("Files") || (types.includes(MIME_NEW) && stage.contains(event.target))) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  }
});
document.addEventListener("drop", async event => {
  const key = event.dataTransfer.getData(MIME_NEW), dropped = [...event.dataTransfer.items].find(i => i.kind === "file");
  if (!key && !dropped) return;
  event.preventDefault();
  if (key) {
    addComponent(...key.split("|"), ...toSheet(event));
    sheet.focus();
    return;
  }
  const picked = dropped.getAsFile(), handle = dropped.getAsFileSystemHandle?.();  // both only work during the event
  if (picked) openFile(picked, await handle);
});

// ---------------------------------------------------------------- properties panel

const options = table => Object.entries(table).map(([key, label]) =>
  `<option value="${key}">${esc(Array.isArray(label) ? label[0] : label)}</option>`).join("");
$("block-domain").innerHTML = options(DOMAINS);
$("block-shape").innerHTML = options(SHAPES);
$("block-glyph").innerHTML = '<option value="">None</option>' + options(Object.fromEntries(Object.keys(GLYPHS).map(k => [k, k])));
$("block-place").innerHTML = options({ "": "Where it is now", ...PLACES });
$("wire-colour").innerHTML = options({ "": "Automatic", "#000000": "Black", "#D0312D": "Red", "#2F6EBA": "Blue", "#557A2B": "Green",
  "#D9730D": "Orange", "#7A3E9D": "Purple", "#8C8C8C": "Grey" });
$("theme").innerHTML = Object.entries(THEMES).map(([key, t]) => `<option value="${key}">${t.label}</option>`).join("");
$("wire-arrow").innerHTML = options({ forward: "Arrow at the end", back: "Arrow at the start", both: "Both ends", none: "No arrow" });

/** Set text only when it differs, so the cursor stays where the user is typing. */
function fill(field, text) {
  if (field.value !== text) field.value = text;
}

/** Small picture of a symbol as it would look on this block, in the theme of the diagram. "" is no symbol. */
function glyphThumbnail(block, name) {
  if (!lineTheme()) return name ? glyphIcon(name, block.d.domain) : '<svg width="44" height="30"></svg>';
  const sample = new Block({ ...block.d, glyph: name, shape: "rect", title: "", note: "", w: 80, h: 60, angle: 0, mirror: false,
    ports: block.d.ports.map(q => ({ ...q, name: "" })) });
  const art = sample.look ? sample.lineSymbol() : sample.outline(`fill="white" stroke="${INK_LINE}" stroke-width="1.5"`);
  const w = Math.max(sample.w + 4, (sample.h + 4) * 44 / 30), h = w * 30 / 44;
  return `<svg width="44" height="30" viewBox="${-w / 2} ${-h / 2} ${w} ${h}" font-family="${esc(theme.family)}">${art}</svg>`;
}

const glyphEntry = (block, name) => glyphThumbnail(block, name) + `<span>${esc(name || "None")}</span>`;

function showGlyph(block) {
  $("glyph-button").innerHTML = glyphEntry(block, $("block-glyph").value);
}

function openGlyphs() {
  const list = $("glyph-list"), block = single(), now = $("block-glyph").value, r = $("glyph-button").getBoundingClientRect();
  list.innerHTML = ["", ...Object.keys(GLYPHS)].map(name => `<button role="option" tabindex="-1" data-glyph="${name}" `
    + `aria-selected="${name === now}">${glyphEntry(block, name)}</button>`).join("");
  list.hidden = false;
  $("glyph-button").setAttribute("aria-expanded", "true");
  const below = innerHeight - r.bottom - 8, up = below < list.offsetHeight && r.top > below;
  list.style.maxHeight = Math.min(420, (up ? r.top : below) - 8) + "px";
  list.style.left = Math.max(4, r.right - list.offsetWidth) + "px";
  list.style.top = (up ? r.top - list.offsetHeight - 3 : r.bottom + 3) + "px";
  list.querySelector("[aria-selected=true]").focus();
}

function closeGlyphs(refocus = false) {
  if ($("glyph-list").hidden) return;
  $("glyph-list").hidden = true;
  $("glyph-button").setAttribute("aria-expanded", "false");
  if (refocus) $("glyph-button").focus();
}

const blockName = block => block.d.title.replace(/\s+/g, " ").trim() || block.d.type;

/** Snapping of a text label: the blocks it can follow, the nearest one first. */
function showSnapping(label) {
  $("label-snap").hidden = !Diagram.isLabel(label);
  if ($("label-snap").hidden) return;
  const { x, y, follow, place } = label.d, distance = b => Math.hypot(b.d.x - x, b.d.y - y);
  const targets = [...diagram.blocks.values()].filter(b => !Diagram.isLabel(b)).sort((a, b) => distance(a) - distance(b));
  $("block-follow").innerHTML = '<option value="">Nothing (stays where it is)</option>'
    + targets.map(b => `<option value="${esc(b.d.id)}">${esc(blockName(b))}</option>`).join("");
  $("block-follow").value = follow || "";
  $("block-place").value = place || "";
  $("block-place").disabled = !follow;
}

function showSelection() {
  closeGlyphs();
  const item = single();
  const page = !selection.size ? "diagram" : item instanceof Block ? "block" : item instanceof Wire ? "wire" : "many";
  for (const name of ["diagram", "block", "wire", "many"]) $("page-" + name).hidden = name !== page;
  if (page === "diagram") {
    fill($("info-title"), diagram.info.title);
    fill($("info-text"), diagram.info.description);
  } else if (page === "many") {
    $("many-count").textContent = `${selection.size} items selected`;
    $("snap-labels").hidden = !canSnapMany();
  } else if (page === "block") {
    const d = item.d;
    $("block-type").textContent = d.type;
    fill($("block-title"), d.title);
    fill($("block-note"), d.note);
    $("block-show").checked = d.show_note;
    $("block-domain").value = d.domain;
    $("block-shape").value = d.shape;
    $("block-glyph").value = has(GLYPHS, d.glyph) ? d.glyph : "";
    showGlyph(item);
    showPorts(d.ports);
    showSnapping(item);
  } else {
    const [a, b] = item.ends(), name = q => q.block.d.title.replace(/\n/g, " ") + (q.d.name ? ` (${q.d.name})` : "");
    $("wire-ends").textContent = `From: ${name(a)}\nTo: ${name(b)}`;
    fill($("wire-note"), item.d.note);
    $("wire-kind").innerHTML = options(Object.fromEntries(Object.entries(WIRE_KINDS)
      .filter(([key]) => wireFits(key, a.d.kind, b.d.kind))));
    $("wire-kind").value = item.d.kind;
    $("wire-arrow").value = item.d.arrow;
    $("wire-colour").value = item.d.colour || "";
  }
}

/** Labels and exactly one block that is not a label. */
function canSnapMany() {
  const labels = selectedBlocks().filter(Diagram.isLabel).length;
  return labels > 0 && selectedBlocks().length === labels + 1;
}

function showPorts(ports) {
  const body = $("ports").tBodies[0];
  body.innerHTML = ports.map((q, n) => `<tr data-row="${n}"><td><input data-key="name" aria-label="Port name" value="${esc(q.name)}"></td>`
    + `<td><select data-key="kind" aria-label="Signal">${options(PORT_KINDS)}</select></td>`
    + `<td><select data-key="side" aria-label="Side">${options(SIDES)}</select></td>`
    + `<td><select data-key="dir" aria-label="Direction">${options(DIRECTIONS)}</select></td>`
    + `<td><button data-port-do="up" title="Move up"${n ? "" : " disabled"}>↑</button>`
    + '<button data-port-do="remove" title="Remove port">×</button></td></tr>').join("");
  for (const box of body.querySelectorAll("select")) box.value = ports[box.closest("tr").dataset.row][box.dataset.key];
}

function focusNote() {
  if (!single()) return;
  const note = $(single() instanceof Block ? "block-note" : "wire-note");
  note.focus();
  note.select();
}

/** After a change of the block's data other than its text. */
function blockChanged() {
  const block = single();
  block.rebuild();
  const dropped = diagram.fixWires(block);
  if (dropped) say(`${dropped} connection(s) removed because the port was removed or changed type`);
  render();
  showGlyph(block);
  showSnapping(block);
  commit();
}

for (const id of ["info-title", "info-text"]) {
  $(id).addEventListener("input", () => {
    diagram.info = { ...diagram.info, title: $("info-title").value, description: $("info-text").value };
    commitSoon();
  });
}
for (const id of ["block-title", "block-note"]) {
  $(id).addEventListener("input", () => {
    const block = single(), { w, h } = block;
    block.d.title = $("block-title").value;
    block.d.note = $("block-note").value;
    block.rebuild();
    if (w !== block.w || h !== block.h) diagram.routeAll();
    render();
    commitSoon();
  });
}
for (const id of ["block-show", "block-domain", "block-shape", "block-glyph"]) {
  $(id).addEventListener("change", () => {
    Object.assign(single().d, { show_note: $("block-show").checked, domain: $("block-domain").value,
      shape: $("block-shape").value, glyph: $("block-glyph").value });
    blockChanged();
  });
}
$("glyph-button").addEventListener("click", () => { if ($("glyph-list").hidden) openGlyphs(); else closeGlyphs(); });
$("glyph-list").addEventListener("click", event => {
  const chosen = event.target.closest("[data-glyph]");
  if (!chosen) return;
  $("block-glyph").value = chosen.dataset.glyph;
  closeGlyphs(true);
  $("block-glyph").dispatchEvent(new Event("change"));
});
$("glyph-list").addEventListener("keydown", event => {
  event.stopPropagation();                                     // arrows and letters belong to the list here, not to the sheet
  const all = [...$("glyph-list").children], at = all.indexOf(document.activeElement), last = all.length - 1;
  const move = { ArrowLeft: at - 1, ArrowRight: at + 1, ArrowUp: at - 2, ArrowDown: at + 2, Home: 0, End: last }[event.key];
  if (event.key === "Escape" || event.key === "Tab") {
    event.preventDefault();
    closeGlyphs(true);
  } else if (move !== undefined) {
    event.preventDefault();
    all[Math.min(last, Math.max(0, move))].focus();
  } else if (/^[a-z]$/i.test(event.key) && !event.ctrlKey && !event.metaKey) {
    const fits = [...all.slice(at + 1), ...all.slice(0, at + 1)].find(b => b.dataset.glyph.startsWith(event.key.toLowerCase()));
    fits?.focus();
  }
});
document.addEventListener("pointerdown", event => {
  if (!$("glyph-list").contains(event.target) && !$("glyph-button").contains(event.target)) closeGlyphs();
});
$("block-follow").addEventListener("change", () => {
  const d = single().d;
  delete d.place;
  if ($("block-follow").value) d.follow = $("block-follow").value;
  else delete d.follow;
  finishChange();
});
$("block-place").addEventListener("change", () => {
  single().d.place = $("block-place").value;                   // "" is removed again when the labels are placed
  finishChange();
});
$("snap-labels").addEventListener("click", snapLabels);
$("theme").addEventListener("change", () => {
  setTheme($("theme").value);
  sheet.focus();
});
$("ports").addEventListener("change", event => {
  const row = event.target.closest("tr").dataset.row;
  single().d.ports[row][event.target.dataset.key] = event.target.value.trim();
  blockChanged();
});
$("ports").addEventListener("click", event => {
  const action = event.target.dataset.portDo;
  if (!action) return;
  const ports = single().d.ports, n = Number(event.target.closest("tr").dataset.row);
  if (action === "remove") ports.splice(n, 1);
  else ports.splice(n - 1, 2, ports[n], ports[n - 1]);
  blockChanged();
  showPorts(ports);
});
$("add-port").addEventListener("click", () => {
  const d = single().d, kind = { optical: "opt", rf: "rf", control: "dc" }[d.domain] || "any";
  d.ports.push({ id: newId(), name: "", kind, side: "R", dir: "io" });
  blockChanged();
  showPorts(d.ports);
});
$("wire-note").addEventListener("input", () => {
  single().d.note = $("wire-note").value;
  single().placeLabel();
  render();
  commitSoon();
});
for (const id of ["wire-kind", "wire-arrow"]) {
  $(id).addEventListener("change", () => {
    Object.assign(single().d, { kind: $("wire-kind").value, arrow: $("wire-arrow").value });
    render();
    commit();
  });
}
$("wire-colour").addEventListener("change", () => {
  if ($("wire-colour").value) single().d.colour = $("wire-colour").value;
  else delete single().d.colour;
  render();
  commit();
});
function resetRoute() {
  single().d.via = [];
  finishChange();
}
$("reset-route").addEventListener("click", resetRoute);

// ---------------------------------------------------------------- files

/** Ask a question. buttons: { value: label }, the first one is the default; Esc answers "". */
function ask(text, buttons) {
  const box = $("ask");
  box.firstElementChild.textContent = text;
  box.lastElementChild.innerHTML = Object.entries(buttons).map(([k, label]) => `<button value="${k}">${esc(label)}</button>`).join("");
  return new Promise(resolve => {
    box.returnValue = "";
    box.onclose = () => resolve(box.returnValue);
    box.onclick = event => { if (event.target.value) box.close(event.target.value); };
    box.showModal();
  });
}

/** Offer to save unsaved work. False means the user wants to stay. */
async function mayDiscard() {
  commit();
  if (!modified()) return true;
  const answer = await ask("Save the changes to this diagram?", { save: "Save", discard: "Discard", cancel: "Cancel" });
  return answer === "save" ? save() : answer === "discard";
}

async function openFile(picked, handle = null) {
  if (!await mayDiscard()) return;
  try {
    const content = parseFile(await picked.text());
    reset(content, { name: picked.name, handle, stamp: picked.lastModified, saved: new Date(picked.lastModified) });
  } catch (error) {
    await ask(`Could not open ${picked.name}\n\n${error.message}`, { ok: "OK" });
  }
}

const PICKER = { id: "bdg", types: [{ description: "Block diagrams", accept: { "application/json": [EXT, ".json"] } }] };
/** Runs a file picker; null if the user closed it. */
const pickFile = promise => promise.catch(error => {
  if (error.name === "AbortError") return null;
  throw error;
});

async function open() {
  if (!window.showOpenFilePicker) {
    $("file").value = "";
    $("file").click();
    return;
  }
  const picked = await pickFile(window.showOpenFilePicker(PICKER));
  if (picked) openFile(await picked[0].getFile(), picked[0]);
}
$("file").addEventListener("change", () => { if ($("file").files[0]) openFile($("file").files[0]); });

function download(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

async function save() {
  commit();
  if (!file.handle) return saveAs();
  try {
    const now = await file.handle.getFile().catch(() => null);
    if (now && now.lastModified !== file.stamp && await ask(`${file.name} was changed by someone else since you opened it.\n\n`
      + "Replace it with your version? Choose No and use Save as to keep both.", { no: "No", yes: "Yes" }) !== "yes") return false;
    return await saveTo(file.handle);
  } catch (error) {
    await ask(`The diagram was NOT saved to ${file.name}\n\n${error.message}`, { ok: "OK" });
    return false;
  }
}

async function saveTo(handle) {
  const text = fileText(diagram.toData()), saved = snapshot();
  const out = await handle.createWritable();
  await out.write(text);
  await out.close();
  file = { name: handle.name, handle, stamp: (await handle.getFile()).lastModified, saved: new Date() };
  clean = saved;
  updateTitle();
  say(`Saved ${file.name}`);
  return true;
}

async function saveAs() {
  commit();
  const suggestedName = file.name || "setup" + EXT;
  try {
    if (window.showSaveFilePicker) {
      const handle = await pickFile(window.showSaveFilePicker({ ...PICKER, suggestedName }));
      return handle ? await saveTo(handle) : false;
    }
    let name = prompt("Save as (goes to your downloads folder)", suggestedName);
    if (!name) return false;
    if (!name.toLowerCase().endsWith(EXT)) name += EXT;
    download(new Blob([fileText(diagram.toData())], { type: "application/json" }), name);
    file = { name, handle: null, stamp: null, saved: new Date() };
    clean = snapshot();
    updateTitle();
    say(`Downloaded ${name}`);
    return true;
  } catch (error) {
    await ask(`The diagram was NOT saved\n\n${error.message}`, { ok: "OK" });
    return false;
  }
}

function picture() {
  commit();
  if (!diagram.blocks.size) {
    say("Nothing to export yet.");
    return null;
  }
  const footer = !file.name ? "" : `${file.name}, ` + (modified() ? "changed since saving"
    : `saved ${dateText(file.saved)} ${timeText(file.saved).slice(0, 5)}`);
  return { ...exportSvg(diagram, footer), name: file.name.replace(/\.bdg$/i, "") || "setup" };
}

async function exportPng() {
  const p = picture();
  if (!p) return;
  const scale = Math.min(3, 12000 / Math.max(p.width, p.height)), image = new Image();
  const url = URL.createObjectURL(new Blob([p.svg], { type: "image/svg+xml" }));
  try {
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(p.width * scale);
    canvas.height = Math.round(p.height * scale);
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("The picture is too large for this browser.");
    download(blob, p.name + ".png");
    say(`Exported ${p.name}.png`);
  } catch (error) {
    await ask(`Could not export the picture\n\n${error.message}`, { ok: "OK" });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** SVG for Illustrator and other drawing programs. Those only use fonts that are installed, also when the file brings its
 *  own, so the user chooses: text to edit or text as shapes. */
async function exportSvgFile() {
  const p = picture();
  if (!p) return;
  let font = Portable.face();
  const note = font === Portable.FACES.arial ? "Uses Arial, which is on every Windows and Mac computer."
    : "Uses Helvetica Neue, which every Mac has. On a Windows computer without it, choose Text as shapes.";
  const mode = await ask("Export SVG\n\nEditable text: you can retype it in Illustrator. " + note + "\n\n"
    + "Text as shapes: looks the same everywhere and needs no font, but the words can no longer be retyped.\n\n"
    + "The browser may ask to see the fonts on this computer: allow it, so that the font can go into the file.",
  { text: "Editable text", shapes: "Text as shapes", cancel: "Cancel" });
  if (mode !== "text" && mode !== "shapes") return;
  let fonts = null, problem = "";
  const load = async () => {
    try {
      fonts = await Portable.loadFonts(font);
    } catch (error) {
      problem = error.message;
    }
  };
  await load();
  if (mode === "shapes" && !fonts && font !== Portable.FACES.arial) {
    font = Portable.FACES.arial;
    await load();
  }
  if (mode === "shapes" && !fonts) {
    await ask(`Could not turn the text into shapes\n\n${problem}\n\nExport it as editable text instead.`, { ok: "OK" });
    return;
  }
  const { svg, left } = Portable.convert(p.svg, { font, fonts, shapes: mode === "shapes" });
  download(new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n', svg], { type: "image/svg+xml" }), p.name + ".svg");
  say(`Exported ${p.name}.svg` + (left ? `. ${font.family} has no shape for some characters, so ${left} line(s) stayed text.`
    : problem ? `. The font was not put into the file: ${problem}` : ""));
}

/** The browser's own print window makes the PDF, on one page cut to the size of the diagram. */
function printPage(p) {
  return `<!DOCTYPE html><title>${esc(p.name)}</title><style>@page{size:${p.width}px ${p.height}px;margin:0}`
    + "html,body{margin:0;height:100%;overflow:hidden;print-color-adjust:exact;-webkit-print-color-adjust:exact}"
    + `svg{display:block}</style>${Portable.convert(p.svg).svg}`;
}

function exportPdf() {
  const p = picture();
  if (!p) return;
  document.getElementById("print")?.remove();
  const frame = document.createElement("iframe");
  frame.id = "print";
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  frame.onload = () => {
    const title = document.title;
    document.title = p.name;                                   // suggested as the name of the PDF
    frame.contentWindow.focus();
    frame.contentWindow.print();
    document.title = title;
  };
  frame.srcdoc = printPage(p);
  document.body.append(frame);
  say('Choose "Save as PDF" in the print window.');
}

/** Instructions for an AI agent that turns pictures of a sketch into a diagram file. */
async function handoff() {
  const answer = await ask("Turn a sketch into a diagram with any AI agent\n\n"
    + "1. Copy the instructions, or download them as a file.\n2. Give them to the agent together with pictures of your sketch.\n"
    + "3. Open the .bdg file it returns, or copy its answer and press Ctrl+V on the sheet.\n\n"
    + "The instructions describe the file format and the components. Nothing from your diagram is in them.",
  { copy: "Copy instructions", file: "Download .md", cancel: "Cancel" });
  if (answer === "file") {
    download(new Blob([handoffText()], { type: "text/markdown" }), "block-diagram-handoff.md");
    say("Downloaded block-diagram-handoff.md");
  } else if (answer === "copy") {
    try {
      await navigator.clipboard.writeText(handoffText());
      say("Instructions copied. Paste them to the agent together with your pictures.");
    } catch {
      await ask("The browser did not allow copying. Download the instructions as a file instead.", { ok: "OK" });
    }
  }
}

/** Open a diagram that was copied as text, for example from the answer of an AI agent. */
async function openText(text) {
  if (!await mayDiscard()) return;
  try {
    reset(parseFile(text));
    clean = "";                                                // it is not in any file yet
    updateTitle();
    say("Diagram opened from the clipboard. Save it to keep it.");
  } catch (error) {
    await ask(`Could not open the copied diagram\n\n${error.message}`, { ok: "OK" });
  }
}

// ---------------------------------------------------------------- commands

const COMMANDS = {
  async new() { if (await mayDiscard()) reset(EMPTY); },
  open, save, saveAs, exportPdf, exportPng, exportSvg: exportSvgFile, fit, handoff, snapLabels, releaseLabels,
  undo() { commit(); step(undoStack, redoStack); },
  redo() { commit(); step(redoStack, undoStack); },            // a pending change ends the redo history
  rotate() { eachBlock(b => b.turn()); },
  flip() { eachBlock(b => b.flip()); },
  remove: removeSelected,
  duplicate() { insert(selectionData()); },
  selectAll() { select([...diagram.blocks.keys(), ...diagram.wires.keys()]); },
  copy() { document.execCommand("copy"); },
  paste() { if (clipboard) insert(checkContent(JSON.parse(clipboard))); else say("Use Ctrl+V to paste from another tab."); },
  editNote: focusNote,
  resetRoute,
  help() { $("help").showModal(); },
  async example() {
    if (await mayDiscard()) reset(checkContent(EXAMPLE));
  },
};

$("toolbar").addEventListener("click", event => {
  const name = event.target.dataset.do;
  if (name) COMMANDS[name]();
});

const busy = () => drag || document.querySelector("dialog[open]");
const inField = target => target.matches?.("input:not([type=checkbox]), textarea, select");

document.addEventListener("keydown", event => {
  if (busy()) return;
  const ctrl = event.ctrlKey || event.metaKey, key = event.key.toLowerCase();
  let name = null;
  if (ctrl && !event.altKey) {
    name = { s: event.shiftKey ? "saveAs" : "save", o: "open", e: "exportPdf", 0: "fit" }[key];
    if (key === "+" || key === "=" || key === "-") {
      event.preventDefault();
      zoom(key === "-" ? .8 : 1.25);
      return;
    }
    if (!name && !inField(event.target)) name = { z: event.shiftKey ? "redo" : "undo", y: "redo", d: "duplicate", a: "selectAll" }[key];
  } else if (!event.altKey && !inField(event.target)) {
    name = { r: "rotate", f: "flip", delete: "remove", backspace: "remove" }[key];
    const arrow = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[key];
    if (arrow && selectedBlocks().length) {
      event.preventDefault();
      const size = event.shiftKey ? 50 : GRID;
      nudge(arrow[0] * size, arrow[1] * size);
    } else if (key === "escape") {
      hideMenu();
      select([]);
    } else if (key === " " && document.activeElement === sheet) {
      event.preventDefault();
      spaceDown = true;
      sheet.classList.add("pan");
    }
  }
  if (name) {
    event.preventDefault();
    COMMANDS[name]();
  }
});
document.addEventListener("keyup", event => {
  if (event.key !== " ") return;
  spaceDown = false;
  if (!drag) sheet.classList.remove("pan");
});

// Copy and paste go through the clipboard of the system, so they also work between two tabs.
for (const name of ["copy", "cut"]) {
  document.addEventListener(name, event => {
    if (inField(event.target) || busy() || !selectedBlocks().length) return;
    event.preventDefault();
    clipboard = JSON.stringify(selectionData());
    event.clipboardData.setData(MIME_COPY, clipboard);
    if (name === "cut") removeSelected();
  });
}
document.addEventListener("paste", event => {
  const text = event.clipboardData.getData(MIME_COPY), plain = event.clipboardData.getData("text/plain");
  if (inField(event.target) || busy()) return;
  if (!text && plain.includes(FORMAT)) {
    event.preventDefault();
    openText(plain);
  }
  if (!text) return;
  event.preventDefault();
  try {
    insert(checkContent(JSON.parse(text)));
  } catch (error) {
    say(`Could not paste: ${error.message}`);
  }
});

// ---------------------------------------------------------------- context menu

function hideMenu() {
  $("context").hidden = true;
}
sheet.addEventListener("contextmenu", event => {
  event.preventDefault();
  if (drag) return;
  const item = itemAt(event.target), menu = $("context");
  if (item && !selection.has(item.d.id)) select([item.d.id]);
  const entries = !item ? { paste: "Paste", selectAll: "Select all", fit: "Fit diagram" } : {
    ...(single() && { editNote: "Edit note" }),
    ...(item instanceof Wire && item.d.via.length && single() && { resetRoute: "Reset route" }),
    ...(canSnapMany() && { snapLabels: "Snap label to block" }),
    ...(single() && item instanceof Block && Diagram.isLabel(item) && (item.d.follow ? { releaseLabels: "Unsnap label" }
      : { snapLabels: "Snap to nearest block" })),
    ...(item instanceof Block && { rotate: "Rotate", flip: "Flip left / right", duplicate: "Duplicate", copy: "Copy" }),
    remove: "Delete",
  };
  menu.innerHTML = Object.entries(entries).map(([key, label]) => `<button data-do="${key}">${label}</button>`).join("");
  menu.hidden = false;
  menu.style.left = Math.min(event.clientX, innerWidth - menu.offsetWidth - 4) + "px";
  menu.style.top = Math.min(event.clientY, innerHeight - menu.offsetHeight - 4) + "px";
});
$("context").addEventListener("click", event => {
  const name = event.target.dataset.do;
  hideMenu();
  sheet.focus();
  if (name) COMMANDS[name]();
});
document.addEventListener("pointerdown", event => { if (!$("context").contains(event.target)) hideMenu(); });

// ---------------------------------------------------------------- start

window.addEventListener("beforeunload", event => { if (modified()) event.preventDefault(); });
window.addEventListener("error", event => say(`Something went wrong. Save your diagram under a new name. (${event.message})`));
window.addEventListener("unhandledrejection", event => say(`Something went wrong. Save your diagram under a new name. (${event.reason?.message})`));
reset(EMPTY);
document.fonts?.ready.then(fit);
