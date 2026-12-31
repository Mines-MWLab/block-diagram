# Block Diagram

Draws the optical and RF chains on the bench. It documents a setup, it does not simulate anything.

**Open it in the browser: https://mines-mwlab.github.io/block-diagram/** (press *Example* for a made-up setup, *Help* for the
mouse and keyboard)

There are two versions, and both read and write the same `.bdg` files:

- **Web version**: `index.html`, `style.css`, `js/`. Plain JavaScript without a server or any library. Diagrams stay on your
  computer and are never uploaded. Chrome and Edge save back to the file you opened, other browsers download a copy.
- **Desktop version**: `desktop/`, Python with PyQt5. Start `desktop/Run_Block_Diagram.bat` (it expects Anaconda in
  `C:\ProgramData\anaconda3`) or run `python desktop/block_diagram.py [file.bdg]`.

## Drawing

| To do this | Do that |
|---|---|
| Add a component | Drag it from the list, or double-click it. The coloured buttons jump to a family. |
| Connect two blocks | Drag from a port (small dot or square at the edge) to another port. |
| Add make, model, settings | Double-click the block and type the note. Connections have notes too. |
| Change title, shape, symbol, ports | Select the block, use the panel on the right. Works for every block. |
| Resize a block | Select it, drag the orange corner. Web version: rotating a resized block swaps its width and height, and text that no longer fits across reads upwards. |
| Reroute a connection | Drag it to add a bend point. Double-click a bend point to remove it. |
| Tap an optical line | Web version: drop *In-line optical tap* on the line. *Flip* puts the branch on the other side. |
| Show crossings as jumps | Web version: with nothing selected, tick *Draw a small jump where connections cross*. |
| Show or hide the arrow at a port | Web version: select the block and use *Arrows at the ports*. *Automatic* follows the connection. |
| Move the title of a component | Web version: drag it, where it stands next to the component. *Reset title position* puts it back. |
| Move the label of a connection | Web version: drag the text. *Reset label position* puts it back. `R` turns the text of the selected connection. |
| Snap a text label to a block | Web version: select the label and choose the block under *Snap to*, or right-click it. It then moves with the block. *Position* keeps it above, below or beside the block. |
| Draw an electrical circuit | Web version: use the parts of the *Circuit* list (see below). |
| Several diagrams at once | Web version: every tab is a diagram of its own (see below). |
| Change the look | Web version: choose the theme at the top (see below). |
| Title and description of the diagram | Click an empty spot, use the panel on the right. |
| Zoom, move around | Mouse wheel, drag with the middle button (web: or hold Space and drag). `Ctrl+0` fits everything. |

Keys: `R` rotate, `F` flip, `Del` delete, arrows nudge, `Ctrl+C/X/V` copy, cut, paste, `Ctrl+D` duplicate, `Ctrl+Z/Y` undo,
redo, `Ctrl+S` save, `Ctrl+Shift+S` save as, `Ctrl+E` export PDF. The web version makes the PDF through the print window of
the browser: choose "Save as PDF" there.

## Circuits (web version)

The *Circuit* list has sources, resistors, capacitors, inductors, diodes, transistors, switches, logic gates and more. They work on
every sheet. Drag from the end of one part to another, or onto a line, which puts a node there. Double-click a part to type its value.

- **Circuit in a block:** add a *Circuit block* and double-click it to open the sheet inside. Every input or output terminal on that
  sheet is a port of the block. The block shows its circuit, the orange corner changes the size. It can be shown as a plain block too.
- **From parts to a block:** select them and choose *Put into a new block*. Lines that leave the selection become ports. This works
  with any blocks, also with blocks that contain a circuit.
- *Adjustable DC voltage* is a finished example: a battery and a potentiometer. *Example* shows it with a piezo.

The desktop version shows parts and circuits as plain boxes and keeps their data.

## Tabs, projects and restarts (web version)

- Every tab has its own diagram, undo history and theme. Double-click a tab to rename it, drag it to move it.
- *Save* writes one diagram to a `.bdg` file. *Save project* writes all tabs to one `.bdproj` file. *Open* takes both. With a project
  open, `Ctrl+S` saves the project, and also the diagram if that has a file of its own.
- The browser keeps all tabs, saved or not, and shows them again after a refresh or a restart. A `*` marks what is not in a file.
  This is stored in the browser of that computer only and goes away with the browser data, so files are still the safe copy. The
  undo history is not kept.

## Themes and export (web version)

The theme is saved with the diagram. *Standard* has coloured blocks. *Line drawing* is for figures: white boxes with thin black
outlines, Helvetica Neue (Arial on computers without it, such as most Windows ones), red optical paths without arrowheads, black electrical ones with arrowheads. Amplifiers, mixers, circulators,
sources, photodetectors and fiber loops are drawn as bare symbols with the title and port names next to them. Exports have no legend and no file
name. The colour of a single connection can be changed in its panel, in both themes. The desktop version opens these files with
its own look, keeps the theme, and does not move snapped labels.

- **SVG** is for Illustrator. *Editable text* can be retyped and uses the font below. *Text as shapes* needs no font, but cannot be retyped.
  Illustrator only uses installed fonts, even if the file brings its own, so choose shapes if the font is missing there. The font also
  goes into the file, for browsers and other programs that read it. This and the shapes need Chrome or Edge, which ask for
  permission to see the fonts of the computer.
- **PDF**: the browser embeds the font.
- **Font of both**: Arial. In the *Line drawing* theme it is Helvetica Neue if the computer that exports has it (every Mac does).

## From a sketch to a diagram (web version)

*Sketch to diagram* copies or downloads instructions (`.md`) for any AI agent: the file format, all components and an example. Give
them to the agent together with pictures of a sketch. Open the `.bdg` file it returns, or copy its answer and press `Ctrl+V` on the
sheet. Such files may leave out keys, the web version fills them in from the component type. Save them there before opening them in
the desktop version. The text is made in `js/handoff.js`, its lists come from the component library.

## Optical and RF

Optical blocks are red with round corners and round ports, RF blocks are blue with square corners and square ports,
control / DC is green. Blocks that belong to both (photodetector, modulator, device under test) are half and half.
An optical port cannot be connected to an electrical one, only a block that has both kinds of port can link the chains.
RF and control / DC ports can be mixed. The ports of a "Generic block" accept anything.

## Changing it

- **Add a component:** add one line to `LIBRARY` in `desktop/components.py` (the top of that file explains the format), then
  run `python tools/build_library.py`. It writes `js/library.js`, so the web version gets the same component. New symbols go
  into `desktop/glyphs.py` and travel the same way. Circuit parts are only in the web version, in `js/circuit.js`. A `.bdg` file holds its own copy of every block, so old diagrams never change.
- **Routing:** `js/routing.js` is a translation of `desktop/routing.py`. Change both.
- **Use the web version locally:** double-click `index.html`. It needs no server and no internet.
- **Publish:** run `python tools/stamp_versions.py`, commit and push to `main`, GitHub Pages does the rest. The script puts a
  fingerprint of each script behind its name in `index.html`. Without it, browsers may run old scripts with the new page for ten minutes.

This repository is public. Do not add diagrams of real setups to it.
