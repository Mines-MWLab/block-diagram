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
| Resize a block | Select it, drag the orange corner. |
| Reroute a connection | Drag it to add a bend point. Double-click a bend point to remove it. |
| Snap a text label to a block | Web version: select the label and choose the block under *Snap to*, or right-click it. It then moves with the block. *Position* keeps it above, below or beside the block. |
| Change the look | Web version: choose the theme at the top (see below). |
| Title and description of the diagram | Click an empty spot, use the panel on the right. |
| Zoom, move around | Mouse wheel, drag with the middle button (web: or hold Space and drag). `Ctrl+0` fits everything. |

Keys: `R` rotate, `F` flip, `Del` delete, arrows nudge, `Ctrl+C/X/V` copy, cut, paste, `Ctrl+D` duplicate, `Ctrl+Z/Y` undo,
redo, `Ctrl+S` save, `Ctrl+Shift+S` save as, `Ctrl+E` export PDF. The web version makes the PDF through the print window of
the browser: choose "Save as PDF" there.

## Themes and export (web version)

The theme is saved with the diagram. *Standard* has coloured blocks. *Line drawing* is for figures: white boxes with thin black
outlines, Helvetica Neue (Arial on computers without it, such as most Windows ones), red optical paths without arrowheads, black electrical ones with arrowheads. Amplifiers, mixers, circulators,
sources, photodetectors and fiber loops are drawn as bare symbols with the title next to them. Exports have no legend and no file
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
  into `desktop/glyphs.py` and travel the same way. A `.bdg` file holds its own copy of every block, so old diagrams never change.
- **Routing:** `js/routing.js` is a translation of `desktop/routing.py`. Change both.
- **Use the web version locally:** double-click `index.html`. It needs no server and no internet.
- **Publish:** push to `main`, GitHub Pages does the rest.

This repository is public. Do not add diagrams of real setups to it.
