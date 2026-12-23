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
| Title and description of the diagram | Click an empty spot, use the panel on the right. |
| Zoom, move around | Mouse wheel, drag with the middle button (web: or hold Space and drag). `Ctrl+0` fits everything. |

Keys: `R` rotate, `F` flip, `Del` delete, arrows nudge, `Ctrl+C/X/V` copy, cut, paste, `Ctrl+D` duplicate, `Ctrl+Z/Y` undo,
redo, `Ctrl+S` save, `Ctrl+Shift+S` save as, `Ctrl+E` export PDF. The web version makes the PDF through the print window of
the browser: choose "Save as PDF" there.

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
- **Try the web version locally:** `python -m http.server` in this folder, then open http://localhost:8000.
- **Publish:** push to `main`, GitHub Pages does the rest.

This repository is public. Do not add diagrams of real setups to it.
