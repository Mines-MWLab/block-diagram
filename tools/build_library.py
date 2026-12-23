"""Write js/library.js (components, symbols and example of the web version) from desktop/components.py,
desktop/glyphs.py and examples/self_heterodyne_example.bdg.

Run it after changing any of those files, with a Python that has PyQt5:

    python tools/build_library.py
"""
import json
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.join(ROOT, "desktop"))

import components  # noqa: E402
import glyphs  # noqa: E402


def num(v):
    return "%g" % (round(v, 2) + 0)                             # + 0 turns -0 into 0


class Colour:
    def color(self):
        return "ink"


class Recorder:
    """Stands in for QPainter and notes down every call of a symbol as SVG."""

    def __init__(self):
        self.out, self.filled, self.stack, self.px = [], False, [], 13

    def pen(self):
        return Colour()

    def setBrush(self, brush):
        self.filled = brush == "ink"

    def save(self):
        self.stack.append(self.filled)

    def restore(self):
        self.filled = self.stack.pop()

    def add(self, tag, **attributes):
        text = "".join(' %s="%s"' % (k, v if isinstance(v, str) else num(v)) for k, v in attributes.items())
        self.out.append("<%s%s%s/>" % (tag, text, ' fill="currentColor"' if self.filled else ""))

    def points(self, polygon):
        return " ".join("%s,%s" % (num(q.x()), num(q.y())) for q in polygon)

    def drawPolyline(self, polygon):
        self.add("polyline", points=self.points(polygon))

    def drawPolygon(self, polygon):
        self.add("polygon", points=self.points(polygon))

    def drawEllipse(self, centre, rx, ry):
        self.add("ellipse", cx=centre.x(), cy=centre.y(), rx=rx, ry=ry)

    def drawRect(self, r):
        self.add("rect", x=r.x(), y=r.y(), width=r.width(), height=r.height())

    def drawRoundedRect(self, r, rx, ry):
        self.add("rect", x=r.x(), y=r.y(), width=r.width(), height=r.height(), rx=rx, ry=ry)

    def drawArc(self, r, start, span):
        def at(angle):                                         # Qt: 1/16 degree, counter-clockwise
            a = math.radians(angle / 16)
            return "%s %s" % (num(r.center().x() + r.width() / 2 * math.cos(a)),
                              num(r.center().y() - r.height() / 2 * math.sin(a)))
        self.add("path", d="M%s A%s %s 0 %d %d %s" % (at(start), num(r.width() / 2), num(r.height() / 2),
                                                      abs(span) > 180 * 16, span < 0, at(start + span)))

    def drawPath(self, path):
        d = []
        for n in range(path.elementCount()):
            e = path.elementAt(n)
            d.append({0: "M", 1: "L", 2: "C", 3: ""}[int(e.type)] + "%s %s" % (num(e.x), num(e.y)))
        self.add("path", d=" ".join(d))

    def setFont(self, font):
        self.px = font.pixelSize()

    def drawText(self, r, align, text):
        c = r.center()                                         # middle of a line of Segoe UI: 0.414 px above its baseline
        self.out.append('<text x="%s" y="%s" font-size="%d" font-weight="700" text-anchor="middle" fill="currentColor" '
                        'stroke="none">%s</text>' % (num(c.x()), num(c.y() + 0.414 * self.px), self.px, text))


def symbol(function):
    recorder = Recorder()
    function(recorder)
    return "".join(recorder.out)


def main():
    names = ("DOMAINS", "DOMAIN_SHAPE", "SHAPES", "PORT_KINDS", "SIDES", "DIRECTIONS", "WIRE_KINDS", "LIBRARY",
             "GENERIC_DOMAIN")
    lines = ["// Made by tools/build_library.py from desktop/ and examples/. Do not edit by hand.",
             '"use strict";']
    for name in names:
        lines.append("const %s = %s;" % (name, json.dumps(getattr(components, name), ensure_ascii=False, indent=1)))
    lines.append("const GLYPH_H = %d;" % glyphs.H)
    lines.append("const DIRECTIONAL = new Set(%s);" % json.dumps(sorted(glyphs.DIRECTIONAL)))
    lines.append("const GLYPHS = %s;" % json.dumps({k: symbol(f) for k, f in sorted(glyphs.GLYPHS.items())},
                                                    ensure_ascii=False, indent=1))
    with open(os.path.join(ROOT, "examples", "self_heterodyne_example.bdg"), encoding="utf-8") as f:
        lines.append("const EXAMPLE = %s;" % json.dumps(json.load(f), ensure_ascii=False))
    with open(os.path.join(ROOT, "js", "library.js"), "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines) + "\n")
    print("%d components, %d symbols" % (sum(map(len, components.LIBRARY.values())), len(glyphs.GLYPHS)))


if __name__ == "__main__":
    main()
