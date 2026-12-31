// The editor: mouse, keyboard, side panels, undo, files. The diagram itself lives in diagram.js.
"use strict";

const $ = id => document.getElementById(id);
const EXT = ".bdg", EXT_PROJECT = ".bdproj", MIME_TAB = "application/x-piclab-tab", MIME_NEW = "application/x-piclab-new-block", MIME_COPY = "application/x-piclab-blocks";
const EMPTY = { title: "", description: "", blocks: [], wires: [] };
const sheet = $("sheet"), stage = $("stage");

const NO_FILE = { name: "", handle: null, stamp: null, saved: null };
const BLANK = JSON.stringify(new Diagram(clone(EMPTY)).toData());

// The tab in front lives in these variables, the others wait in `tabs` (see stow and activate).
let diagram = new Diagram(clone(EMPTY));                       // the sheet on the screen: the diagram, or the circuit in one of its blocks
let parents = [];                                              // the sheets around it, outermost first: { diagram, id of the block, view }
let selection = new Set();                                     // ids of blocks and wires
let view = { x: 0, y: 0, scale: 1 };                           // screen = sheet * scale + (x, y)
let undoStack = [], redoStack = [], state = BLANK, clean = BLANK;                      // snapshots of the whole diagram as text
let file = NO_FILE;                                            // the .bdg file of this tab
let tabs = [{ id: newId(), number: 1, name: "", title: "" }], active = 0;
let project = { ...NO_FILE, clean: "" };                       // the file with all tabs in it
let drag = null;                                               // what the mouse is doing: { move(event), end(event) }
let typing = 0, spaceDown = false, clipboard = null;

/** The whole diagram as text. A circuit that is open goes back into its block first. */
function snapshot() {
  let inner = diagram;
  for (const { diagram: outer, id } of [...parents].reverse()) {
    const block = outer.blocks.get(id), sheet = inner.toSheet();
    if (JSON.stringify(sheet) !== JSON.stringify(block.d.circuit)) {
      block.setCircuit(clone(sheet));
      const dropped = outer.fixWires(block);
      if (dropped) say(`${dropped} connection(s) of the block removed because the terminal is gone or changed its signal`);
    }
    inner = outer;
  }
  return JSON.stringify(inner.toData());
}
const rootInfo = () => (parents[0]?.diagram || diagram).info;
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
  tabs[active].title = rootInfo().title.trim();
  const star = modified() ? "*" : "", name = tabLabel(tabs[active]);
  $("name").textContent = project.name ? (projectText() !== project.clean ? "*" : "") + project.name : star + (file.name || "Untitled");
  $("name").title = project.name ? `Project ${project.name}` : file.name;
  showTabs();
  document.title = `${star}${name} - Block Diagram`;
  const button = name_ => document.querySelector(`#toolbar [data-do=${name_}]`);
  button("undo").disabled = !undoStack.length && snapshot() === state;
  button("redo").disabled = !redoStack.length;
  for (const n of ["rotate", "flip"]) button(n).disabled = !selectedBlocks().length;
  if (single() instanceof Wire && single().labelBox) button("rotate").disabled = false;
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
    keep();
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
  const depth = parents.length;
  target.push(state);
  state = source.pop();
  show(JSON.parse(state), path());
  if (parents.length < depth) fit();
  selection = new Set([...selection].filter(id => diagram.blocks.has(id) || diagram.wires.has(id)));
  render();
  showSelection();
  updateTitle();
  keep();
}

// ---------------------------------------------------------------- circuits inside blocks

const path = () => parents.map(({ id, view: v }) => ({ id, view: v }));

/** Make this the open diagram, and go into the circuits of these blocks: [{ id, view }]. Draws nothing yet. */
function show(content, into = []) {
  diagram = new Diagram(content);
  parents = [];
  for (const { id, view: v } of into) {
    const circuit = diagram.blocks.get(id)?.d.circuit;
    if (!circuit) break;
    parents.push({ diagram, id, view: v });
    diagram = new Diagram({ title: "", description: "", theme: diagram.info.theme, jumps: diagram.info.jumps, ...clone(circuit) });
  }
}

function showTrail() {
  $("trail").hidden = !parents.length;
  $("trail").innerHTML = ["Main sheet", ...parents.map(p => blockName(p.diagram.blocks.get(p.id)))].map((name, n) =>
    (n < parents.length ? `<button data-level="${n}">${esc(name)}</button>` : `<strong>${esc(name)}</strong>`)).join(" › ");
}
$("trail").addEventListener("click", event => { if (event.target.dataset.level) leaveTo(Number(event.target.dataset.level)); });

/** Open the circuit in a block on the sheet. */
function editCircuit(block = single()) {
  if (!block?.d.circuit) return;
  commit();
  const same = !modified();
  show(JSON.parse(state), [...path(), { id: block.d.id, view }]);
  state = snapshot();                                          // labels that are kept beside a part may have found their place now
  if (same) clean = state;
  select([]);
  fit();
}

/** Back to the sheet around the open circuit, 0 is the diagram itself. */
function leaveTo(level) {
  commit();
  const { diagram: outer, id, view: v } = parents[level];
  diagram = outer;
  parents.length = level;
  select([id]);
  if (v) {
    view = v;
    placeView();
  } else {
    fit();
  }
}

/** Move the selected blocks into a new block. Lines that leave the selection become its inputs and outputs. */
function makeBlock() {
  const ids = new Set(selectedBlocks().map(b => b.d.id));
  for (const b of diagram.blocks.values()) if (ids.has(b.d.follow)) ids.add(b.d.id);
  const chosen = [...ids].map(id => diagram.blocks.get(id));
  if (!chosen.some(b => !Diagram.isLabel(b))) return;
  commit();
  const [l, t, r, b] = chosen.map(e => e.box()).reduce(unite), blocks = clone(chosen.map(e => e.d)), wires = [], ends = new Map();
  const outer = { ...newCircuitBlock("Circuit block"), id: newId(), x: snap((l + r) / 2), y: snap((t + b) / 2) };
  const names = new Set(blocks.filter(d => d.part === "terminal").map(d => d.title)), taken = new Set();
  for (const w of diagram.wires.values()) {
    const inside = ["a", "b"].filter(end => ids.has(w.d[end][0]));
    if (inside.length === 2) wires.push(clone(w.d));
    if (inside.length !== 1) continue;
    const [end] = inside, [mine, other] = end === "a" ? w.ends() : w.ends().reverse(), key = w.d[end].join("\n");
    if (mine.block.d.part === "terminal") ends.set(key, mine.block.d.id);
    if (!ends.has(key)) {
      const x = mine.block.d.x + mine.x, y = mine.block.d.y + mine.y, u = other.block.d.x + other.x, v = other.block.d.y + other.y;
      const side = u < l ? "L" : u > r ? "R" : v < t ? "T" : v > b ? "B" : mine.d.side, across = "LR".includes(side);
      const at = { L: [l - 60, y], R: [r + 60, y], T: [x, t - 60], B: [x, b + 60] }[side].map(e => snap(e));
      while (taken.has(at.join())) at[across ? 1 : 0] += 30;
      taken.add(at.join());
      const dir = w.d.arrow === "forward" ? (end === "a" ? "in" : "out") : w.d.arrow === "back" ? (end === "a" ? "out" : "in") : "io";
      const word = mine.d.name || { in: "out", out: "in", io: "" }[dir];
      let title = word;
      for (let n = 2; title && names.has(title); n++) title = word + n;
      names.add(title);
      const terminal = { ...newCircuitBlock("Input terminal"), id: newId(), type: dir === "in" ? "Output terminal" : "Input terminal", title,
        x: at[0], y: at[1], mirror: side === "R", angle: { T: 90, B: 270 }[side] || 0, ports: [{ kind: mine.d.kind, dir }] };
      terminal.ports = partPorts(terminal).map(q => q.d);
      blocks.push(terminal);
      wires.push({ id: newId(), a: [...w.d[end]], b: [terminal.id, "p1"], kind: wireKind(mine.d.kind, mine.d.kind), arrow: "none", note: "", via: [] });
      ends.set(key, terminal.id);
    }
    w.d[end] = [outer.id, ends.get(key)];
    w.d.via = [];
  }
  outer.circuit = { blocks, wires };
  outer.ports = circuitPorts(outer.circuit);
  const block = new Block(outer);
  diagram.blocks.set(outer.id, block);
  diagram.remove(ids);
  diagram.fixWires(block);
  select([outer.id]);
  commit();
  say("The selection is now inside a block. Double-click it to change the circuit.");
}

// ---------------------------------------------------------------- tabs

/** The data of a tab, also if it is the one in front. */
const latest = tab => (tab === tabs[active] ? { ...tab, file, state, clean, view, path: path() } : tab);
const isBlank = tab => {
  const t = latest(tab);
  return t.state === BLANK && t.clean === BLANK && !t.file.name && !t.name;
};
const tabLabel = tab => tab.name || latest(tab).file.name.replace(/\.(bdg|json)$/i, "") || tab.title || `Diagram ${tab.number}`;
const projectText = () => JSON.stringify(tabs.map(tab => [tabLabel(tab), latest(tab).state]));

function showTabs() {
  const html = tabs.map((tab, n) => {
    const { state: now, clean: then } = latest(tab), star = (n === active ? modified() : now !== then) ? "*" : "", name = esc(tabLabel(tab));
    return `<div class="tab" role="tab" tabindex="0" draggable="true" data-tab="${n}" aria-selected="${n === active}" `
      + `title="${name}\nDouble-click to rename, drag to move"><span>${star}${name}</span><button data-close tabindex="-1" aria-label="Close ${name}">×</button></div>`;
  }).join("");
  if ($("tabs").dataset.html === html) return;
  $("tabs").dataset.html = html;
  $("tabs").innerHTML = html;
  $("tabs").children[active].scrollIntoView({ block: "nearest", inline: "nearest" });
}

/** Put the tab in front away, before another one is shown. */
function stow() {
  commit();
  Object.assign(tabs[active], { file, state, clean, undoStack, redoStack, view, path: path() });
}

function activate(n) {
  clearTimeout(typing);
  typing = 0;
  active = n;
  ({ file, state, clean, undoStack, redoStack } = tabs[n]);
  const { view: v, path: into } = tabs[n];
  show(JSON.parse(state), into);
  selection = new Set();
  render();
  showSelection();
  if (v) {
    view = v;
    placeView();
  } else {
    fit();
  }
  updateTitle();
  keep();
}

function goTo(n) {
  if (n === active || drag) return;
  stow();
  activate(n);
}

/** A tab for this diagram, not shown yet. unsaved: it is not in any file. */
function makeTab(content, { name = "", from = NO_FILE, unsaved = false } = {}) {
  let number = 1;
  while (tabs.some(tab => tab.number === number)) number++;
  const now = JSON.stringify(new Diagram(clone(content)).toData());
  return { id: newId(), number, name, title: content.title.trim(), file: from, state: now, clean: unsaved ? "" : now, undoStack: [], redoStack: [],
    view: null, path: [] };
}

/** Open a diagram in a new tab, or in the tab in front if that one is still untouched. */
function addTab(content, more) {
  stow();
  const tab = makeTab(content, more), reuse = isBlank(tabs[active]);
  if (reuse) tab.number = tabs[active].number;
  tabs.splice(reuse ? active : active + 1, reuse ? 1 : 0, tab);
  if (tab.file.handle) keepHandle(tab.id, tab.file.handle);
  activate(tabs.indexOf(tab));
}

async function closeTab(n) {
  if (drag) return;
  goTo(n);
  commit();
  const name = tabLabel(tabs[n]);
  if (modified()) {
    const answer = await ask(`Save the changes to "${name}" before closing the tab?`, { save: "Save", discard: "Close without saving", cancel: "Cancel" });
    if (answer !== "discard" && !(answer === "save" && await saveTab())) return;
  } else if (project.name && !file.name && state !== BLANK
    && await ask(`Close "${name}"? It is then no longer part of the project.`, { close: "Close", cancel: "Cancel" }) !== "close") {
    return;
  }
  stow();
  const [gone] = tabs.splice(active, 1);
  dropHandle(gone.id);
  if (!tabs.length) {
    project = { ...NO_FILE, clean: "" };
    tabs.push(makeTab(EMPTY));
  }
  activate(Math.min(n, tabs.length - 1));
}

function renameTab(n) {
  const tab = tabs[n], box = document.createElement("input"), label = $("tabs").children[n].firstElementChild;
  box.value = tabLabel(tab);
  box.setAttribute("aria-label", "Name of the tab");
  label.replaceWith(box);
  box.parentElement.draggable = false;
  box.select();
  const finish = keepIt => {
    box.onblur = null;
    if (keepIt && box.value.trim() !== tabLabel(tab)) tab.name = box.value.trim();
    $("tabs").dataset.html = "";
    updateTitle();
    keep();
  };
  box.onblur = () => finish(true);
  box.onkeydown = event => {
    event.stopPropagation();
    if (event.key === "Enter" || event.key === "Escape") finish(event.key === "Enter");
  };
}

$("tabs").addEventListener("click", event => {
  const tab = event.target.closest("[data-tab]");
  if (!tab || event.target.matches("input")) return;
  if (event.target.matches("[data-close]")) closeTab(Number(tab.dataset.tab));
  else goTo(Number(tab.dataset.tab));
});
$("tabs").addEventListener("auxclick", event => {              // middle button, as in the browser
  const tab = event.target.closest("[data-tab]");
  if (tab && event.button === 1) closeTab(Number(tab.dataset.tab));
});
$("tabs").addEventListener("dblclick", event => {
  const tab = event.target.closest("[data-tab]");
  if (tab && !event.target.matches("input, [data-close]")) renameTab(Number(tab.dataset.tab));
});
$("tabs").addEventListener("keydown", event => {
  const tab = event.target.closest("[data-tab]");
  if (!tab || event.target !== tab || !["Enter", " ", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
  event.preventDefault();
  event.stopPropagation();
  const n = Number(tab.dataset.tab) + ({ ArrowLeft: -1, ArrowRight: 1 }[event.key] || 0);
  if (tabs[n]) goTo(n);
  $("tabs").children[active].focus();
});
$("tabs").addEventListener("dragstart", event => {
  event.dataTransfer.setData(MIME_TAB, event.target.dataset.tab);
  event.dataTransfer.effectAllowed = "move";
});
$("tabs").addEventListener("dragover", event => { if (event.dataTransfer.types.includes(MIME_TAB)) event.preventDefault(); });
$("tabs").addEventListener("drop", event => {
  const from = event.dataTransfer.getData(MIME_TAB), over = event.target.closest("[data-tab]");
  if (from === "") return;
  event.preventDefault();
  const front = tabs[active], [moved] = tabs.splice(Number(from), 1);
  tabs.splice(over ? Number(over.dataset.tab) : tabs.length, 0, moved);
  active = tabs.indexOf(front);
  updateTitle();
  keep();
});
$("new-tab").addEventListener("click", () => COMMANDS.new());

// ---------------------------------------------------------------- keeping the work in the browser

// Every window has a session: its tabs, in localStorage after every change. A lock shows which sessions are open in a window
// right now. Links to files on the disk can only be kept in IndexedDB.
const STORE = "block-diagram:session:";
let session = "", kept = true;

function keep() {
  if (!session) return;
  const less = ({ name, stamp, saved }) => ({ name, stamp, saved: saved && saved.getTime() });
  const data = { id: session, time: Date.now(), active, project: { ...less(project), modified: projectText() !== project.clean },
    tabs: tabs.map(latest).map(({ id, number, name, title, file: f, state: s, clean: c, view: v, path: p }) =>
      ({ id, number, name, title, file: less(f), state: s, modified: s !== c, view: v, path: p })) };
  try {
    if (tabs.every(isBlank) && !project.name) localStorage.removeItem(STORE + session);
    else localStorage.setItem(STORE + session, JSON.stringify(data));
    kept = true;
  } catch {
    if (kept) say("This browser cannot keep your work. Save it to a file before you close the page.");
    kept = false;
  }
}

/** Runs one request on the table of file links; undefined if the browser has none. */
function handleTable(mode, use) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("block-diagram", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("handles");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result, action = db.transaction("handles", mode), wanted = use(action.objectStore("handles"));
      action.oncomplete = () => {
        db.close();
        resolve(wanted?.result);
      };
      action.onerror = action.onabort = () => {
        db.close();
        reject(action.error);
      };
    };
  }).catch(() => undefined);
}
const keepHandle = (id, handle) => handleTable("readwrite", table => table.put(handle, id));
const dropHandle = id => handleTable("readwrite", table => table.delete(id));

/** Take a session for this window. False if another window has it. */
const claim = (id, wait = 0) => new Promise(resolve => {
  if (!navigator.locks) return resolve(true);
  const how = wait ? { signal: AbortSignal.timeout(wait) } : { ifAvailable: true };
  return navigator.locks.request(STORE + id, how, lock => {
    resolve(Boolean(lock));
    return lock && new Promise(() => {});                      // held until the window closes
  }).catch(() => resolve(false));
});

/** Bring back the tabs of the last time. */
async function restore() {
  const read = id => {
    try {
      const data = JSON.parse(localStorage.getItem(STORE + id));
      return Array.isArray(data?.tabs) && data.tabs.length ? data : null;
    } catch {
      return null;
    }
  };
  const mine = sessionStorage.getItem(STORE);                  // set if this window was reloaded or brought back by the browser
  let saved = mine && read(mine), id = "";
  if (mine && await claim(mine, 1500)) id = mine;
  if (!saved && !id) {
    const others = Object.keys(localStorage).filter(key => key.startsWith(STORE)).map(key => key.slice(STORE.length))
      .map(key => [key, read(key)]).filter(e => e[1]).sort((a, b) => b[1].time - a[1].time);
    for (const [key, data] of others) {
      if (!await claim(key)) continue;
      if (!saved) {
        [id, saved] = [key, data];
      } else {                                                 // an older window: only what is not in any file
        saved.tabs.push(...data.tabs.filter(tab => tab.modified));
        localStorage.removeItem(STORE + key);
      }
    }
  }
  if (!id) {
    id = newId();
    await claim(id);
  }
  sessionStorage.setItem(STORE, id);
  if (saved) await bringBack({ ...saved, id: saved.id || id });
  session = id;
  keep();
  const known = new Set(Object.keys(localStorage).filter(key => key.startsWith(STORE)).flatMap(key =>
    ["project:" + key.slice(STORE.length), ...(read(key.slice(STORE.length))?.tabs || []).map(tab => tab.id)]));
  for (const key of await handleTable("readonly", table => table.getAllKeys()) || []) if (!known.has(key)) dropHandle(key);
}

async function bringBack(saved) {
  const full = async (f, key) => ({ name: String(f?.name || ""), stamp: f?.stamp ?? null, saved: f?.saved ? new Date(f.saved) : null,
    handle: (f?.name && await handleTable("readonly", table => table.get(key))) || null });
  const back = [];
  for (const tab of saved.tabs) {
    try {
      checkContent({ format: FORMAT, version: VERSION, ...JSON.parse(tab.state) });
    } catch {                                                  // should not happen: put it aside instead of losing it
      localStorage.setItem("block-diagram:unreadable:" + tab.id, tab.state);
      say(`"${tab.name || tab.title || "One diagram"}" could not be brought back.`);
      continue;
    }
    back.push({ ...tab, name: tab.name || "", title: tab.title || "", file: await full(tab.file, tab.id), clean: tab.modified ? "" : tab.state,
      undoStack: [], redoStack: [], path: tab.path || [] });
  }
  if (!back.length) return;
  if (!isBlank(tabs[active])) {                                // the user was faster
    stow();
    back.push(...tabs);
  }
  const front = Math.min(saved.active || 0, back.length - 1);
  tabs = back;
  project = { ...await full(saved.project, "project:" + saved.id), clean: "" };
  activate(front);
  if (!saved.project?.modified) project.clean = projectText();
  updateTitle();
}

for (const [target, name] of [[window, "pagehide"], [document, "visibilitychange"]]) {
  target.addEventListener(name, () => {
    if (typing) commit();
    if (!drag) keep();                                         // also where the user was looking
  });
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
  const data = newBlock(family, name), line = data.part === "node" && diagram.wireAt(x, y, 12);
  const tap = data.part === "tap" ? diagram.insertTap(name, x, y) : null;
  let block = tap;
  if (tap) {
    render();
  } else if (line) {
    block = diagram.splitWire(...line);
  } else {
    if (data.part) data.title = diagram.freshTitle(data);
    block = new Block({ ...data, x: snap(x), y: snap(y), id: newId() });
    diagram.blocks.set(block.d.id, block);
    diagram.routeAll();
    if (data.part === "tap" && diagram.wireAt(x, y, 14, 1)) say("The connection is too short here for a tap. Move the blocks apart, then drop it on the line.");
  }
  select([block.d.id]);
  commit();
  return block;
}

/** Double-click in the list: to the right of the selected block, else in the middle of the view. */
function addNext(family, name) {
  const chosen = selectedBlocks(), wire = single();
  if (has(LINE_PARTS, name) && wire instanceof Wire && (wire.d.kind === "fiber" || wire.d.kind === "beam")) {     // into the selected line
    const long = ([p, q]) => Math.hypot(q[0] - p[0], q[1] - p[1]), [p, q] = wire.segments().reduce((a, b) => (long(b) > long(a) ? b : a));
    addComponent(family, name, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    sheet.focus();
    return;
  }
  let x = (stage.clientWidth / 2 - view.x) / view.scale, y = (stage.clientHeight / 2 - view.y) / view.scale;
  if (chosen.length === 1 && chosen[0].d.shape !== "frame") [x, y] = [chosen[0].d.x + chosen[0].w / 2 + (family === "circuit" ? 80 : 120), chosen[0].d.y];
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
  const data = JSON.parse(state);
  delete data.theme;
  show(name === "standard" ? data : { ...data, theme: name }, path());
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
    if (d.part && d.title) {
      block.d.title = diagram.freshTitle(d);
      block.rebuild();
    }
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
  const [left, top] = block.box(), free = block.d.shape !== "frame" && block.d.shape !== "text";
  return {
    move(e) {
      const [u, v] = toSheet(e);
      if (block.look === "circuit") {                          // the size follows from the circuit: change its scale
        const { natural, pad } = block.frame, scale = (u - left - pad) / Math.max(natural, 40);
        block.d.scale = Math.min(3, Math.max(.25, Math.round(scale * 20) / 20));
      } else {
        const some = (...sides) => block.d.ports.some(q => sides.includes(q.side));
        if (free) block.d.tight = block.d.along = true;
        block.d.w = Math.max(free ? 20 : 40, snap(u - left, free && !some("L", "R") ? 10 : 20));
        block.d.h = Math.max(20, snap(v - top, free && !some("T", "B") ? 10 : 20));
      }
      block.rebuild();
      if (block.d.along && block.way && block.look !== "symbol") [block.d.w, block.d.h] = [block.w, block.h];      // the size it got, to turn it exactly
      block.d.x = snap(left + block.w / 2);                    // keeps the ports on the grid
      block.d.y = snap(top + block.h / 2);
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

/** Drag the title that stands next to a block. With several blocks selected they all move, as anywhere else on a block. */
function startCaption(event, block) {
  if (event.ctrlKey || event.metaKey || (selection.size > 1 && selection.has(block.d.id))) return startMove(event, block);
  const [x, y] = toSheet(event), c = block.caption, at = [c.x + c.w / 2, c.y + c.h / 2];
  let moved = false;
  select([block.d.id]);
  return {
    move(e) {
      const [u, v] = toSheet(e);
      if (!moved && Math.hypot(u - x, v - y) * view.scale < 4) return;
      moved = true;
      block.d.titleAt = [Math.round(at[0] + u - x), Math.round(at[1] + v - y)];
      block.rebuild();
      render();
    },
    end() { if (moved) finishChange(); },
  };
}

function resetTitle() {
  delete single().d.titleAt;
  single().rebuild();
  finishChange();
}

/** Drag the label of a connection. A click selects the connection. */
function startLabel(event, wire) {
  if (event.ctrlKey || event.metaKey) return startBend(event, wire);
  const [x, y] = toSheet(event), [l, t, r, b] = wire.labelBox;
  let moved = false;
  select([wire.d.id]);
  return {
    move(e) {
      const [u, v] = toSheet(e);
      if (!moved && Math.hypot(u - x, v - y) * view.scale < 4) return;
      moved = true;
      wire.moveLabel((l + r) / 2 + u - x, (t + b) / 2 + v - y);
      render();
    },
    end() { if (moved) finishChange(); },
  };
}

/** The text of a connection: 0 is horizontal, 270 reads upwards, 90 downwards. */
function turnLabel(wire, angle) {
  commit();
  if (angle) wire.d.labelTurn = angle;
  else delete wire.d.labelTurn;
  finishChange();
}

function resetLabel() {
  delete single().d.label;
  finishChange();
}

function startWire(port) {
  const at = q => [q.block.d.x + q.x, q.block.d.y + q.y], colour = PORT_COLOUR[port.d.kind], [x, y] = at(port);
  /** Port under the cursor, or the nearest free port of the block under the cursor. */
  const findTarget = (u, v) => {
    const distance = q => Math.abs(at(q)[0] - u) + Math.abs(at(q)[1] - v);
    const nearest = list => list.reduce((p, q) => (!p || distance(q) < distance(p) ? q : p), null);
    const own = port.block, ports = [...diagram.blocks.values()].filter(b => b !== own || (own.d.part && own.d.part !== "node"))
      .flatMap(b => [...b.ports.values()]).filter(q => q !== port);
    return nearest(ports.filter(q => distance(q) < 16)) || nearest(ports.filter(q => q.block !== own && inBox(q.block.box(), u, v)
      && !diagram.portUsed(q) && compatible(port.d.kind, q.d.kind)));
  };
  /** Without a port under the cursor: the line of a circuit there. The connection then ends on a new node in that line. */
  const findLine = (u, v) => (port.d.kind === "opt" ? null : diagram.wireAt(u, v));
  return {
    move(e) {
      let [u, v] = toSheet(e);
      const target = findTarget(u, v), line = !target && findLine(u, v);
      if (target) [u, v] = at(target);
      if (line) [, u, v] = line;
      $("overlay").innerHTML = `<path d="M${x} ${y}L${u} ${v}" stroke="${colour}" stroke-width="1.8" stroke-dasharray="7 4"/>`
        + (target ? `<circle cx="${u}" cy="${v}" r="7" fill="${PORT_COLOUR[target.d.kind]}"/>`
          : line ? `<circle cx="${u}" cy="${v}" r="5" fill="${colour}"/>` : "");
    },
    end(e) {
      let target = findTarget(...toSheet(e));
      const line = !target && findLine(...toSheet(e));
      if (!target && !line) return;
      commit();
      if (line) target = diagram.splitWire(...line).ports.get("p1");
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
  } else if (item instanceof Block && item.d.circuit) {
    editCircuit(item);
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
    else if (event.target.dataset.caption) drag = startCaption(event, item);
    else if (item instanceof Block) drag = startMove(event, item);
    else if (event.target.dataset.label) drag = startLabel(event, item);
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
  const [label, fill, edge] = FAMILIES[family], section = document.createElement("section");
  section.innerHTML = `<h3 style="background:${fill};color:${edge}">${label}</h3>` + entries.map(([name, glyph]) =>
    `<div draggable="true" data-name="${esc(name)}" title="Drag onto the sheet, or double-click">`
    + `${family === "circuit" || has(LINE_PARTS, name) ? circuitIcon(name) : glyphIcon(glyph, GENERIC_DOMAIN[name] || family)}${esc(name)}</div>`).join("");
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
  const key = event.dataTransfer.getData(MIME_NEW), dropped = [...event.dataTransfer.items].filter(i => i.kind === "file");
  if (!key && !dropped.length) return;
  event.preventDefault();
  if (key) {
    addComponent(...key.split("|"), ...toSheet(event));
    sheet.focus();
    return;
  }
  const picked = dropped.map(i => [i.getAsFile(), i.getAsFileSystemHandle?.()]);                    // both only work during the event
  for (const [one, handle] of picked) if (one) await openFile(one, await handle);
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
$("terminal-kind").innerHTML = options(PORT_KINDS);
$("terminal-dir").innerHTML = options({ in: "Input", out: "Output", io: "Input and output" });
$("wire-arrow").innerHTML = options({ forward: "Arrow at the end", back: "Arrow at the start", both: "Both ends", none: "No arrow" });

/** Set text only when it differs, so the cursor stays where the user is typing. */
function fill(field, text) {
  if (field.value !== text) field.value = text;
}

/** Small picture of a symbol as it would look on this block, in the theme of the diagram. "" is no symbol. */
function glyphThumbnail(block, name) {
  if (!lineTheme()) return name ? glyphIcon(name, block.d.domain) : '<svg width="44" height="30"></svg>';
  const sample = new Block({ ...block.d, tight: false, along: false, part: "", circuit: null, glyph: name, shape: "rect", title: "", note: "", w: 80, h: 60, angle: 0, mirror: false,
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

/** Which fields the panel has for this block: circuit parts and circuits have their own. */
function showFields(block) {
  const { d } = block, part = Boolean(d.part && PARTS[d.part].ports), circuit = Boolean(d.circuit);
  $("reset-title").hidden = !(d.titleAt && block.caption);
  $("title-label").textContent = part ? "Name" : "Title";
  $("note-label").textContent = part ? "Value" : "Note";
  $("block-note").placeholder = part ? "10 kΩ, 100 nF, 9 V, part number ..." : "Make and model, settings, serial number ...";
  $("family-row").hidden = part;
  $("looks").hidden = part || block.look === "circuit";
  $("port-editor").hidden = part || circuit;
  $("circuit").hidden = !circuit;
  $("terminal").hidden = d.part !== "terminal";
  showArrows(block);
  $("circuit-show").checked = d.show_circuit !== false;
  if (d.part === "terminal") {
    $("terminal-kind").value = d.ports[0].kind;
    $("terminal-dir").value = OTHER_WAY[d.ports[0].dir];
  }
}

function showSelection() {
  closeGlyphs();
  showTrail();
  const item = single();
  const page = !selection.size ? (parents.length ? "circuit" : "diagram") : item instanceof Block ? "block" : item instanceof Wire ? "wire" : "many";
  for (const name of ["diagram", "circuit", "block", "wire", "many"]) $("page-" + name).hidden = name !== page;
  if (page === "diagram") {
    fill($("info-title"), diagram.info.title);
    fill($("info-text"), diagram.info.description);
    $("info-jumps").checked = Boolean(diagram.info.jumps);
  } else if (page === "many") {
    $("many-count").textContent = `${selection.size} items selected`;
    $("snap-labels").hidden = !canSnapMany();
    $("make-block").hidden = !selectedBlocks().some(b => !Diagram.isLabel(b));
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
    showFields(item);
  } else if (page === "wire") {
    const [a, b] = item.ends(), name = q => q.block.d.title.replace(/\n/g, " ") + (q.d.name ? ` (${q.d.name})` : "");
    $("wire-ends").textContent = `From: ${name(a)}\nTo: ${name(b)}`;
    fill($("wire-note"), item.d.note);
    $("wire-kind").innerHTML = options(Object.fromEntries(Object.entries(WIRE_KINDS)
      .filter(([key]) => wireFits(key, a.d.kind, b.d.kind))));
    $("wire-kind").value = item.d.kind;
    $("wire-arrow").value = item.d.arrow;
    $("wire-colour").value = item.d.colour || "";
    $("label-turn").value = item.d.labelTurn || 0;
    $("reset-label").hidden = !item.d.label;
  }
}

/** Labels and exactly one block that is not a label. */
function canSnapMany() {
  const labels = selectedBlocks().filter(Diagram.isLabel).length;
  return labels > 0 && selectedBlocks().length === labels + 1;
}

/** For every port of the block: does it have an arrow where its connection arrives or leaves? */
function showArrows({ d }) {
  const count = {}, choices = options({ "": "Automatic", show: "Show", hide: "Hide" });
  $("port-arrows").hidden = !d.ports.length || d.part === "node";
  $("arrow-rows").innerHTML = d.ports.map(q => {
    count[q.side] = (count[q.side] || 0) + 1;
    const many = d.ports.filter(e => e.side === q.side).length > 1, label = q.name || `${SIDES[q.side]}${many ? " " + count[q.side] : ""}`;
    return `<label class="row">${esc(label)} <select data-arrow="${esc(q.id)}">${choices}</select></label>`;
  }).join("");
  for (const box of $("arrow-rows").querySelectorAll("select")) box.value = d.arrows?.[box.dataset.arrow] || "";
}

/** choice: "show", "hide" or "" for what the connection itself says. */
function setArrows(ids, choice) {
  const { d } = single(), arrows = { ...d.arrows };
  for (const id of ids) {
    if (choice) arrows[id] = choice;
    else delete arrows[id];
  }
  if (Object.keys(arrows).length) d.arrows = arrows;
  else delete d.arrows;
  render();
  commit();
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
  block.portsMoved();
  const dropped = diagram.fixWires(block);
  if (dropped) say(`${dropped} connection(s) removed because the port was removed or changed type`);
  render();
  showGlyph(block);
  showSnapping(block);
  showFields(block);
  commit();
}

$("info-jumps").addEventListener("change", () => {
  commit();
  jumpLines = $("info-jumps").checked;
  const { jumps, ...info } = diagram.info;
  diagram.info = jumpLines ? { ...info, jumps: true } : info;
  finishChange();
});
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
$("make-block").addEventListener("click", makeBlock);
$("edit-circuit").addEventListener("click", () => editCircuit());
$("leave-circuit").addEventListener("click", () => leaveTo(parents.length - 1));
$("circuit-show").addEventListener("change", () => {
  if ($("circuit-show").checked) delete single().d.show_circuit;
  else single().d.show_circuit = false;
  blockChanged();
});
for (const id of ["terminal-kind", "terminal-dir"]) {
  $(id).addEventListener("change", () => {
    Object.assign(single().d.ports[0], { kind: $("terminal-kind").value, dir: OTHER_WAY[$("terminal-dir").value] });
    blockChanged();
  });
}
$("theme").addEventListener("change", () => {
  setTheme($("theme").value);
  sheet.focus();
});
$("arrow-rows").addEventListener("change", event => setArrows([event.target.dataset.arrow], event.target.value));
for (const button of document.querySelectorAll("[data-arrows]")) {
  button.addEventListener("click", () => {
    setArrows(single().d.ports.map(q => q.id), button.dataset.arrows);
    showArrows(single());
  });
}
$("ports").addEventListener("change", event => {
  const row = event.target.closest("tr").dataset.row;
  single().d.ports[row][event.target.dataset.key] = event.target.value.trim();
  blockChanged();
});
$("ports").addEventListener("click", event => {
  const action = event.target.dataset.portDo;
  if (!action) return;
  const ports = single().d.ports, n = Number(event.target.closest("tr").dataset.row);
  if (action === "remove") {
    if (single().d.arrows) delete single().d.arrows[ports[n].id];
    ports.splice(n, 1);
  }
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
$("reset-label").addEventListener("click", resetLabel);
$("reset-title").addEventListener("click", resetTitle);
$("label-turn").addEventListener("change", () => turnLabel(single(), Number($("label-turn").value)));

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

async function openFile(picked, handle = null) {
  try {
    const read = parseFile(await picked.text()), from = { name: picked.name, handle, stamp: picked.lastModified, saved: new Date(picked.lastModified) };
    if (read.project) await openProject(read, from);
    else if (!await openAgain(read.tabs[0].content, from)) addTab(read.tabs[0].content, { from });
  } catch (error) {
    await ask(`Could not open ${picked.name}\n\n${error.message}`, { ok: "OK" });
  }
}

/** If the file is open already, go to its tab instead of opening it twice. */
async function openAgain(content, from) {
  let n = -1;
  for (const [k, tab] of tabs.entries()) {
    const { handle } = latest(tab).file;
    if (n < 0 && handle && from.handle && await handle.isSameEntry(from.handle).catch(() => false)) n = k;
  }
  if (n < 0) return false;
  goTo(n);
  if (modified() && await ask(`${from.name} is open already, with changes that are not saved.`,
    { keep: "Go to that tab", load: "Load the file again" }) !== "load") return true;
  stow();
  tabs[n] = { ...makeTab(content, { from }), id: tabs[n].id, number: tabs[n].number, name: tabs[n].name };
  activate(n);
  return true;
}

/** The tabs of a project, instead of the ones that are open or next to them. */
async function openProject(read, from) {
  const several = `${read.tabs.length} diagram${read.tabs.length === 1 ? "" : "s"}`;
  let answer = "replace";
  if (!tabs.every(isBlank)) {
    commit();
    const loose = tabs.filter((tab, n) => (n === active ? modified() : tab.state !== tab.clean)).length;
    answer = await ask(`Open the project ${from.name || "from the clipboard"} (${several})?\n\n` + (loose
      ? `${loose} of the open tabs ${loose === 1 ? "has" : "have"} changes that are not in any file. They are lost if you close the tabs.`
      : "The open tabs have no unsaved changes."), { add: "Add to the open tabs", replace: "Close the open tabs", cancel: "Cancel" });
  }
  if (answer !== "add" && answer !== "replace") return;
  stow();
  const old = tabs, unsaved = !from.name;
  if (answer === "replace") tabs = [];
  const fresh = [];
  for (const { name, content } of read.tabs) {
    fresh.push(makeTab(content, { name, unsaved: unsaved || answer === "add" }));
    tabs = [...tabs, fresh[fresh.length - 1]];
  }
  if (answer === "replace") {
    for (const tab of old) dropHandle(tab.id);
    active = read.active;
    project = { ...from, clean: "" };
    activate(read.active);
    project.clean = projectText();
    keepProjectHandle();
    updateTitle();
    keep();
  } else {
    activate(tabs.indexOf(fresh[read.active]));
  }
}
const keepProjectHandle = () => project.handle && keepHandle("project:" + session, project.handle);

const PICKER = { id: "bdg", types: [{ description: "Block diagrams and projects", accept: { "application/json": [EXT, EXT_PROJECT, ".json"] } }] };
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
  const picked = await pickFile(window.showOpenFilePicker({ ...PICKER, multiple: true }));
  for (const handle of picked || []) await openFile(await handle.getFile(), handle);
}
$("file").addEventListener("change", async () => { for (const picked of [...$("file").files]) await openFile(picked); });

function download(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

/** Write a file. now: what is known about it. as: ask for a new place. Returns what is known afterwards, or null if nothing was saved. */
async function write(text, now, { ext, suggested, as = false }) {
  let handle = as ? null : now.handle;
  try {
    if (handle) {
      const allowed = await handle.requestPermission?.({ mode: "readwrite" });                      // the browser asks again after a restart
      if (allowed && allowed !== "granted") throw new Error("The browser was not allowed to write to this file.");
      const there = await handle.getFile().catch(() => null);
      if (there && there.lastModified !== now.stamp && await ask(`${now.name} was changed by someone else since you opened it.\n\n`
        + "Replace it with your version? Choose No and use Save as to keep both.", { no: "No", yes: "Yes" }) !== "yes") return null;
    } else if (window.showSaveFilePicker) {
      handle = await pickFile(window.showSaveFilePicker({ id: PICKER.id, suggestedName: suggested,
        types: [{ description: ext === EXT ? "Block diagram" : "Project with several diagrams", accept: { "application/json": [ext] } }] }));
      if (!handle) return null;
    } else {
      let name = prompt("Save as (goes to your downloads folder)", suggested);
      if (!name) return null;
      if (!name.toLowerCase().endsWith(ext)) name += ext;
      download(new Blob([text], { type: "application/json" }), name);
      say(`Downloaded ${name}`);
      return { name, handle: null, stamp: null, saved: new Date() };
    }
    const out = await handle.createWritable();
    await out.write(text);
    await out.close();
    say(`Saved ${handle.name}`);
    return { name: handle.name, handle, stamp: (await handle.getFile()).lastModified, saved: new Date() };
  } catch (error) {
    await ask(`${now.name || suggested} was NOT saved\n\n${error.message}`, { ok: "OK" });
    return null;
  }
}

const fileName = text => text.replace(/[\\/:*?"<>|\s]+/g, " ").trim().slice(0, 80) || "setup";

/** Save the diagram in front to its own .bdg file. */
async function saveTab(as = false) {
  commit();
  const tab = tabs[active], content = JSON.parse(state), saved = state;
  const done = await write(fileText(content), file, { ext: EXT, suggested: file.name || fileName(tabLabel(tab)) + EXT, as });
  if (!done) return false;
  file = done;
  clean = saved;
  if (tab.name && as) tab.name = "";                           // the tab is called like its file
  if (done.handle) keepHandle(tab.id, done.handle);
  updateTitle();
  keep();
  return true;
}

/** Save all tabs to one file. */
async function saveProject(as = false) {
  stow();
  const names = tabs.map(tabLabel), content = { active, tabs: tabs.map((tab, n) => ({ name: names[n], diagram: { format: FORMAT, version: VERSION, ...JSON.parse(tab.state) } })) };
  const done = await write(fileText(content, PROJECT), project, { ext: EXT_PROJECT, suggested: project.name || "project" + EXT_PROJECT, as });
  if (!done) return false;
  for (const tab of tabs) tab.clean = tab.state;
  clean = state;
  project = { ...done, clean: projectText() };
  keepProjectHandle();
  updateTitle();
  keep();
  return true;
}

/** Everything that has a file goes back into it: the diagram in front, and the project if one is open. */
async function save() {
  commit();
  if (!file.name && !project.name) {
    if (tabs.filter(tab => !isBlank(tab)).length < 2) return saveTab();
    const answer = await ask("Save all tabs together as a project, or only the diagram in front?",
      { all: "All tabs as a project", one: "Only this diagram", cancel: "Cancel" });
    return answer === "all" ? saveProject() : answer === "one" && saveTab();
  }
  return (!file.name || await saveTab()) && (!project.name || saveProject());
}

async function saveAs() {
  const answer = project.name && await ask("What do you want to save under a new name?",
    { one: "This diagram", all: "The whole project", cancel: "Cancel" });
  if (!project.name || answer === "one") return saveTab(true);
  return answer === "all" && saveProject(true);
}

function picture() {
  commit();
  if (!diagram.blocks.size) {
    say("Nothing to export yet.");
    return null;
  }
  const from = file.name ? file : project;
  const footer = !from.name ? "" : `${from.name}, ` + (modified() || !from.saved ? "changed since saving"
    : `saved ${dateText(from.saved)} ${timeText(from.saved).slice(0, 5)}`);
  const names = [tabLabel(tabs[active]), ...parents.map(p => blockName(p.diagram.blocks.get(p.id)))];
  return { ...exportSvg(diagram, footer), name: fileName(names.join(" - ")) };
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
  try {
    const read = parseFile(text);
    if (read.project) await openProject(read, NO_FILE);
    else addTab(read.tabs[0].content, { unsaved: true });
    say("Opened from the clipboard. Save it to keep it in a file.");
  } catch (error) {
    await ask(`Could not open the copied diagram\n\n${error.message}`, { ok: "OK" });
  }
}

// ---------------------------------------------------------------- commands

const COMMANDS = {
  new() {
    stow();
    tabs.push(makeTab(EMPTY));
    activate(tabs.length - 1);
  },
  open, save, saveAs, saveProject: () => saveProject(), makeBlock, editCircuit: () => editCircuit(), exportPdf, exportPng, exportSvg: exportSvgFile, fit, handoff, snapLabels, releaseLabels,
  undo() { commit(); step(undoStack, redoStack); },
  redo() { commit(); step(redoStack, undoStack); },            // a pending change ends the redo history
  rotate() {
    const wire = single();
    if (wire instanceof Wire && wire.labelBox) turnLabel(wire, { 0: 270, 270: 90, 90: 0 }[wire.d.labelTurn || 0]);
    else eachBlock(b => b.turn());
  },
  flip() { eachBlock(b => (b.d.part === "tap" ? b.swapSide() : b.flip())); },
  remove: removeSelected,
  duplicate() { insert(selectionData()); },
  selectAll() { select([...diagram.blocks.keys(), ...diagram.wires.keys()]); },
  copy() { document.execCommand("copy"); },
  paste() { if (clipboard) insert(checkContent(JSON.parse(clipboard))); else say("Use Ctrl+V to paste from another tab."); },
  editNote: focusNote,
  resetRoute, resetLabel, resetTitle,
  help() { $("help").showModal(); },
  example() {
    addTab(checkContent(EXAMPLE));
    const first = active;
    addTab(checkContent(CIRCUIT_EXAMPLE));
    goTo(first);
    say("Two examples opened: a setup, and a circuit inside a block in the tab next to it.");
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
    ...(single() && item instanceof Block && item.d.titleAt && item.caption && { resetTitle: "Reset title position" }),
    ...(item instanceof Wire && item.labelBox && single() && { rotate: "Rotate label" }),
    ...(item instanceof Wire && item.d.label && single() && { resetLabel: "Reset label position" }),
    ...(single() && item instanceof Block && item.d.circuit && { editCircuit: "Edit circuit" }),
    ...(item instanceof Block && !Diagram.isLabel(item) && { makeBlock: "Put into a new block" }),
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

window.addEventListener("beforeunload", event => {
  if (!kept && tabs.some((tab, n) => (n === active ? modified() : tab.state !== tab.clean))) event.preventDefault();
});
window.addEventListener("error", event => say(`Something went wrong. Save your diagram under a new name. (${event.message})`));
window.addEventListener("unhandledrejection", event => say(`Something went wrong. Save your diagram under a new name. (${event.reason?.message})`));
tabs = [];
tabs.push(makeTab(EMPTY));
activate(0);
const ready = restore().catch(error => {
  kept = false;
  say(`This browser does not keep your work: ${error.message}`);
});
