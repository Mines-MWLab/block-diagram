"""Block diagram editor for the optical and RF chains on the bench. It draws and documents, it does not simulate.

    python block_diagram.py [file.bdg]

Diagrams are saved as .bdg files (plain JSON text) that can live next to the raw data. See README.md.
"""
import copy
import datetime
import json
import math
import os
import sys
import time
import traceback
import uuid

from PyQt5 import QtCore, QtGui, QtWidgets

import glyphs
import routing
from components import (DIRECTIONS, DOMAINS, GENERIC_DOMAIN, LIBRARY, PORT_KINDS, SHAPES, SIDES, WIRE_KINDS,
                        new_block)

Qt = QtCore.Qt
P = QtCore.QPointF
R = QtCore.QRectF

APP = "Block Diagram"
EXT = ".bdg"
DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "Data")
FORMAT = "piclab-block-diagram"
VERSION = 1
GRID = 10
MIME_NEW = "application/x-piclab-new-block"
MIME_COPY = "application/x-piclab-blocks"
SIDE_VEC = {"L": (-1, 0), "R": (1, 0), "T": (0, -1), "B": (0, 1)}
PORT_COLOUR = {"opt": "#C0392B", "rf": "#1F5FA8", "dc": "#557A2B", "any": "#555555"}
SELECT = "#E08A00"


# ---------------------------------------------------------------- helpers

def new_id():
    return uuid.uuid4().hex[:8]


def snap(v, step=GRID):
    return int(math.floor(v / step + 0.5) * step)


def ceil20(v):
    return int(math.ceil(v / 20.0 - 1e-9) * 20)


def font(px, bold=False):
    f = QtGui.QFont("Segoe UI")
    f.setPixelSize(px)
    f.setBold(bold)
    return f


FONTS = {}


def get_font(key):
    if not FONTS:
        FONTS.update(title=font(12, True), note=font(11), port=font(9), label=font(10), text=font(13, True),
                     head=font(20, True), desc=font(12))
    return FONTS[key]


def wrap(text, key, width):
    """Split text into lines no wider than `width`, keeping the user's own line breaks."""
    lines = []
    option = QtGui.QTextOption()
    option.setWrapMode(QtGui.QTextOption.WrapAtWordBoundaryOrAnywhere)
    for part in text.split("\n"):
        if not part.strip():
            lines.append("")
            continue
        layout = QtGui.QTextLayout(part, get_font(key))
        layout.setTextOption(option)
        layout.beginLayout()
        while True:
            line = layout.createLine()
            if not line.isValid():
                break
            line.setLineWidth(max(width, 10))
            lines.append(part[line.textStart():line.textStart() + line.textLength()].strip())
        layout.endLayout()
    return lines


def line_height(key):
    return QtGui.QFontMetricsF(get_font(key)).height()


def text_width(text, key):
    return QtGui.QFontMetricsF(get_font(key)).horizontalAdvance(text)


def draw_lines(p, lines, key, x, y, w, align=Qt.AlignHCenter):
    p.setFont(get_font(key))
    h = line_height(key)
    for line in lines:
        p.drawText(R(x, y, w, h), int(align | Qt.AlignVCenter | Qt.TextDontClip), line)
        y += h
    return y


def disk_path(path):
    """Data folders here get close to the 260 character limit of Windows: the \\\\?\\ prefix lifts it."""
    path = os.path.abspath(path)
    if os.name == "nt" and len(path) > 240 and not path.startswith("\\\\"):
        return "\\\\?\\" + path
    return path


def is_electrical(kind):
    return kind in ("rf", "dc")


def compatible(kind_a, kind_b):
    """Optical ports only take optical ports. RF and control / DC may be mixed (both are electrical)."""
    return "any" in (kind_a, kind_b) or kind_a == kind_b or (is_electrical(kind_a) and is_electrical(kind_b))


def wire_kind(kind_a, kind_b):
    kind = kind_b if kind_a == "any" else kind_a
    return {"opt": "fiber", "rf": "rf", "dc": "dc", "any": "any"}[kind]


def wire_fits(wire, kind_a, kind_b):
    """True if the connection type chosen for a wire still agrees with its two ports."""
    if not compatible(kind_a, kind_b):
        return False
    optical = wire in ("fiber", "beam")
    if "opt" in (kind_a, kind_b):
        return optical
    return not (optical and (is_electrical(kind_a) or is_electrical(kind_b)))


def block_brush(split, fill, left, right):
    """Plain fill, or half optical and half RF for the blocks that belong to both."""
    if not split:
        return QtGui.QBrush(QtGui.QColor(fill))
    g = QtGui.QLinearGradient(left, 0, right, 0)
    for at, key in ((0, "optical"), (.499, "optical"), (.501, "rf"), (1, "rf")):
        g.setColorAt(at, QtGui.QColor(DOMAINS[key][1]))
    return QtGui.QBrush(g)


# ---------------------------------------------------------------- shapes (unit square, centred on 0, 0)

def unit_path(shape, w, h):
    """Outline in a 1 x 1 box. w and h are only used to keep round corners round."""
    path = QtGui.QPainterPath()
    box = R(-.5, -.5, 1, 1)
    if shape == "ellipse":
        path.addEllipse(box)
    elif shape == "rounded":
        path.addRoundedRect(box, 12.0 / w, 12.0 / h)
    elif shape == "cylinder":
        e = .09
        path.moveTo(-.5, -.5 + e)
        path.arcTo(R(-.5, -.5, 1, 2 * e), 180, -180)
        path.lineTo(.5, .5 - e)
        path.arcTo(R(-.5, .5 - 2 * e, 1, 2 * e), 0, -180)
        path.closeSubpath()
    else:
        corners = {
            "triangle": [(-.5, -.5), (.5, 0), (-.5, .5)],
            "diamond": [(0, -.5), (.5, 0), (0, .5), (-.5, 0)],
            "hexagon": [(-.35, -.5), (.35, -.5), (.5, 0), (.35, .5), (-.35, .5), (-.5, 0)],
            "parallelogram": [(-.35, -.5), (.5, -.5), (.35, .5), (-.5, .5)],
        }.get(shape, [(-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5)])
        path.addPolygon(QtGui.QPolygonF([P(*c) for c in corners]))
        path.closeSubpath()
    return path


# Part of the unit box that text may fill.
TEXT_BOX = {
    "ellipse": R(-.36, -.36, .72, .72), "triangle": R(-.48, -.26, .52, .52), "diamond": R(-.27, -.27, .54, .54),
    "hexagon": R(-.4, -.4, .8, .8), "parallelogram": R(-.37, -.5, .74, 1), "cylinder": R(-.5, -.3, 1, .72),
}


# ---------------------------------------------------------------- items

class PortItem(QtWidgets.QGraphicsItem):
    def __init__(self, block, data):
        super().__init__(block)
        self.block, self.data_ = block, data
        self.hover = False
        self.setAcceptHoverEvents(True)
        self.setCursor(Qt.CrossCursor)
        self.setZValue(2)
        self.setToolTip("%s%s, %s\nDrag to another port to connect" % (
            data["name"] + ": " if data["name"] else "", PORT_KINDS[data["kind"]], DIRECTIONS[data["dir"]].lower()))

    @property
    def key(self):
        return (self.block.d["id"], self.data_["id"])

    def boundingRect(self):
        return R(-9, -9, 18, 18)

    def shape(self):
        path = QtGui.QPainterPath()
        path.addEllipse(P(0, 0), 8, 8)
        return path

    def paint(self, p, option, widget=None):
        scene = self.scene()
        if scene.exporting and not scene.port_used(self.key):
            return
        colour = QtGui.QColor(PORT_COLOUR[self.data_["kind"]])
        p.setPen(QtGui.QPen(colour, 1.4))
        p.setBrush(colour if scene.port_used(self.key) else QtGui.QColor("white"))
        r = 6 if self.hover else 3.2
        if self.data_["kind"] == "opt":                        # optical ports are round, electrical ones square
            p.drawEllipse(P(0, 0), r, r)
        else:
            p.drawRect(R(-r, -r, 2 * r, 2 * r))

    def set_hover(self, on):
        if self.hover != on:
            self.hover = on
            self.update()

    def hoverEnterEvent(self, event):
        self.set_hover(True)

    def hoverLeaveEvent(self, event):
        self.set_hover(False)

    def mousePressEvent(self, event):
        if event.button() == Qt.LeftButton:
            self.scene().begin_wire(self)
            event.accept()
        else:
            event.ignore()

    def mouseMoveEvent(self, event):
        self.scene().drag_wire(event.scenePos())

    def mouseReleaseEvent(self, event):
        self.scene().end_wire(event.scenePos())


class BlockItem(QtWidgets.QGraphicsItem):
    """One block. `d` is the dict that goes into the file; the item's position is the block's centre."""

    def __init__(self, data):
        super().__init__()
        self.d = data
        self.ports = {}
        self.resizing = False
        self.setFlags(self.ItemIsMovable | self.ItemIsSelectable | self.ItemSendsGeometryChanges)
        self.setAcceptHoverEvents(True)
        self.rebuild()
        self.setPos(data["x"], data["y"])

    # --- geometry
    def transform_(self):
        """Rotation and mirroring of the symbol, shape and text area."""
        t = QtGui.QTransform()
        if self.d["mirror"]:
            t.scale(-1, 1)
        t.rotate(self.d["angle"])
        return t

    def rebuild(self):
        """Recompute size, text and ports after any change of the data."""
        self.prepareGeometryChange()
        d = self.d
        self.setZValue(-10 if d["shape"] == "frame" else 1)
        sides = {s: [q for q in d["ports"] if q["side"] == s] for s in SIDES}
        self.w = max(int(d["w"]), 40, 20 * max(len(sides["T"]), len(sides["B"])))
        note = d["note"].strip() if d["show_note"] else ""
        title_key = "text" if d["shape"] == "text" else "title"

        def label_room(side):
            return max([text_width(q["name"], "port") + 5 for q in sides[side] if q["name"]] or [0])

        if d["shape"] == "frame":
            self.h = max(int(d["h"]), 40)
            self.title_lines = wrap(d["title"], "title", self.w - 16)
            self.note_lines = wrap(note, "note", self.w - 16) if note else []
            self.has_glyph = False
        else:
            unit = self.transform_().mapRect(TEXT_BOX.get(d["shape"], R(-.5, -.5, 1, 1)))
            self.has_glyph = bool(d["glyph"]) and d["shape"] != "text"
            side_room = max(label_room("L"), label_room("R"))
            self.top_room = 10 if any(q["name"] for q in sides["T"]) else 0
            self.bottom_room = 10 if any(q["name"] for q in sides["B"]) else 0
            pad = 0 if d["shape"] == "text" else 6
            word = max([text_width(s, title_key) for s in d["title"].split()] or [0]) + 2
            self.w = max(self.w, ceil20((min(word, 300) + 2 * pad + 2 * side_room) / unit.width()))
            inner = self.w * unit.width() - 2 * pad - 2 * side_room
            self.title_lines = wrap(d["title"], title_key, inner) if d["title"].strip() else []
            self.note_lines = wrap(note, "note", inner) if note else []
            self.text_h = ((glyphs.H + 4 if self.has_glyph else 0)
                           + len(self.title_lines) * line_height(title_key)
                           + len(self.note_lines) * line_height("note"))
            need = (self.text_h + self.top_room + self.bottom_room + (0 if d["shape"] == "text" else 8)) / unit.height()
            rows = 20 * max(len(sides["L"]), len(sides["R"]))
            self.h = ceil20(max(int(d["h"]), need, rows, 20))
            self.text_box = R(unit.x() * self.w, unit.y() * self.h, unit.width() * self.w, unit.height() * self.h)

        if d["shape"] == "frame":
            self.path = QtGui.QPainterPath()
            self.path.addRoundedRect(R(-self.w / 2, -self.h / 2, self.w, self.h), 8, 8)
        else:
            outline = unit_path(d["shape"], self.w, self.h)
            if d["shape"] != "rounded":                        # looks the same turned, and its corners stay round
                outline = self.transform_().map(outline)
            self.path = QtGui.QTransform.fromScale(self.w, self.h).map(outline)

        for item in self.ports.values():
            item.setParentItem(None)
            if item.scene():
                item.scene().removeItem(item)
        self.ports = {}
        for side, ports in sides.items():
            length = self.h if side in "LR" else self.w
            step = min(40, max(20, length // max(len(ports), 1) // 20 * 20))
            for n, q in enumerate(ports):
                offset = (n - (len(ports) - 1) / 2) * step
                item = PortItem(self, q)
                vx, vy = SIDE_VEC[side]
                item.setPos(vx * self.w / 2 + abs(vy) * offset, vy * self.h / 2 + abs(vx) * offset)
                self.ports[q["id"]] = item
        tip = d["type"]
        if d["note"].strip() and not d["show_note"]:
            tip += "\n" + d["note"].strip()
        self.setToolTip(tip)
        self.update()

    def rect(self):
        return R(-self.w / 2, -self.h / 2, self.w, self.h)

    def box(self):
        x, y = self.pos().x(), self.pos().y()
        return (x - self.w / 2, y - self.h / 2, x + self.w / 2, y + self.h / 2)

    def boundingRect(self):
        return self.rect().adjusted(-6, -6, 6, 6)

    def shape(self):
        path = QtGui.QPainterPath()
        if self.d["shape"] == "frame":                         # grab a frame by its border or title, not its inside
            stroker = QtGui.QPainterPathStroker()
            stroker.setWidth(10)
            path = stroker.createStroke(self.path)
            r = self.rect()
            path.addRect(R(r.left(), r.top(), r.width(), line_height("title") + 8))
            path.setFillRule(Qt.WindingFill)
            path.addRect(self.handle())
            return path
        if self.d["shape"] == "text":
            path.addRect(self.rect())
        else:
            path.addPath(self.path)
        if self.isSelected():
            path.addRect(self.handle())
            path.setFillRule(Qt.WindingFill)
        return path

    def handle(self):
        return R(self.w / 2 - 6, self.h / 2 - 6, 10, 10)

    # --- drawing
    def paint(self, p, option, widget=None):
        d = self.d
        r = self.rect()
        _, fill, edge = DOMAINS[d["domain"]]
        ink = QtGui.QColor("#1E1E1E")
        if d["shape"] == "frame":
            p.setPen(QtGui.QPen(QtGui.QColor(edge), 1.4, Qt.DashLine))
            tint = QtGui.QColor(fill)
            tint.setAlpha(70)
            p.setBrush(tint)
            p.drawPath(self.path)
            p.setPen(QtGui.QColor(edge))
            y = draw_lines(p, self.title_lines, "title", r.left() + 8, r.top() + 5, r.width() - 16, Qt.AlignLeft)
            p.setPen(ink)
            draw_lines(p, self.note_lines, "note", r.left() + 8, y, r.width() - 16, Qt.AlignLeft)
        elif d["shape"] == "text":
            p.setPen(QtGui.QColor(edge if d["domain"] != "generic" else "#1E1E1E"))
            y = r.top() + (r.height() - self.text_h) / 2
            y = draw_lines(p, self.title_lines, "text", r.left(), y, r.width())
            p.setPen(ink)
            draw_lines(p, self.note_lines, "note", r.left(), y, r.width())
        else:
            # Leads: on round or pointed shapes the port sits off the outline, so draw a short line towards it.
            for item in self.ports.values():
                if self.scene().exporting and not self.scene().port_used(item.key):
                    continue
                q = item.pos()
                p.setPen(QtGui.QPen(QtGui.QColor(PORT_COLOUR[item.data_["kind"]]), 1.6))
                p.drawLine(q, P(0, q.y()) if item.data_["side"] in "LR" else P(q.x(), 0))
            p.setBrush(block_brush(d["domain"] == "eo", fill, r.left(), r.right()))
            p.setPen(QtGui.QPen(QtGui.QColor(edge), 1.6))
            p.drawPath(self.path)

            t = self.text_box
            y = t.top() + self.top_room + (t.height() - self.top_room - self.bottom_room - self.text_h) / 2
            if self.has_glyph:
                p.save()
                p.translate(t.center().x(), y + glyphs.H / 2)
                if d["glyph"] in glyphs.DIRECTIONAL:
                    p.setTransform(self.transform_(), True)
                glyphs.draw(p, d["glyph"], edge)
                p.restore()
                y += glyphs.H + 4
            p.setPen(ink)
            y = draw_lines(p, self.title_lines, "title", t.left(), y, t.width())
            p.setPen(QtGui.QColor("#3C3C3C"))
            draw_lines(p, self.note_lines, "note", t.left(), y, t.width())
            self.paint_port_names(p)

        if self.isSelected() and not self.scene().exporting:
            p.setBrush(Qt.NoBrush)
            p.setPen(QtGui.QPen(QtGui.QColor(SELECT), 1.6, Qt.DashLine))
            p.drawRect(r.adjusted(-3, -3, 3, 3))
            p.setPen(Qt.NoPen)
            p.setBrush(QtGui.QColor(SELECT))
            p.drawRect(self.handle())

    def paint_port_names(self, p):
        p.setFont(get_font("port"))
        for item in self.ports.values():
            name, side, q = item.data_["name"], item.data_["side"], item.pos()
            if not name or (self.scene().exporting and not self.scene().port_used(item.key)):
                continue
            p.setPen(QtGui.QColor(PORT_COLOUR[item.data_["kind"]]).darker(115))
            lift = 0 if self.d["shape"] in ("rect", "rounded") else 7     # keep clear of the lead line
            box, align = {
                "L": (R(q.x() + 5, q.y() - 7 - lift, 90, 14), Qt.AlignLeft),
                "R": (R(q.x() - 95, q.y() - 7 - lift, 90, 14), Qt.AlignRight),
                "T": (R(q.x() - 45, q.y() + 3, 90, 12), Qt.AlignHCenter),
                "B": (R(q.x() - 45, q.y() - 15, 90, 12), Qt.AlignHCenter),
            }[side]
            p.drawText(box, int(align | Qt.AlignVCenter), name)

    # --- interaction
    def itemChange(self, change, value):
        if change == self.ItemPositionChange and self.scene():
            return P(snap(value.x()), snap(value.y()))
        if change == self.ItemPositionHasChanged and self.scene():
            self.d["x"], self.d["y"] = int(self.pos().x()), int(self.pos().y())
            self.scene().block_moved(self)
        if change == self.ItemSelectedHasChanged:
            self.prepareGeometryChange()
        return super().itemChange(change, value)

    def hoverMoveEvent(self, event):
        on_handle = self.isSelected() and self.handle().contains(event.pos())
        self.setCursor(Qt.SizeFDiagCursor if on_handle else Qt.ArrowCursor)

    def mousePressEvent(self, event):
        if event.button() == Qt.LeftButton and self.isSelected() and self.handle().contains(event.pos()):
            self.resizing = True
            self.corner = self.rect().topLeft() + self.pos()
            event.accept()
            return
        super().mousePressEvent(event)

    def mouseMoveEvent(self, event):
        if not self.resizing:
            super().mouseMoveEvent(event)
            return
        size = event.scenePos() - self.corner
        self.d["w"], self.d["h"] = max(40, snap(size.x(), 20)), max(20, snap(size.y(), 20))
        self.rebuild()
        self.setPos(self.corner + P(self.w / 2, self.h / 2))
        self.scene().block_moved(self)

    def mouseReleaseEvent(self, event):
        if self.resizing:
            self.resizing = False
            return
        super().mouseReleaseEvent(event)

    def mouseDoubleClickEvent(self, event):
        self.scene().edit_note.emit()

    # --- orientation
    def turn(self):
        self.d["angle"] = (self.d["angle"] + (-90 if self.d["mirror"] else 90)) % 360
        self._move_ports({"L": "T", "T": "R", "R": "B", "B": "L"})

    def flip(self):
        self.d["mirror"] = not self.d["mirror"]
        self._move_ports({"L": "R", "R": "L", "T": "T", "B": "B"})

    def _move_ports(self, table):
        for q in self.d["ports"]:
            q["side"] = table[q["side"]]
        self.rebuild()


class WireItem(QtWidgets.QGraphicsPathItem):
    """One connection. Bend points added by the user are in d["via"]; without them the route is automatic."""

    def __init__(self, data):
        super().__init__()
        self.d = data
        self.legs = []
        self.points = []
        self.drag = None
        self.setFlags(self.ItemIsSelectable)
        self.setZValue(0)

    def ends(self):
        blocks = self.scene().blocks
        return [blocks[b].ports[q] for b, q in (self.d["a"], self.d["b"])]

    def reroute(self, obstacles=(), lanes=(), thorough=False):
        a, b = self.ends()
        pa, pb = a.scenePos(), b.scenePos()
        args = ((pa.x(), pa.y()), SIDE_VEC[a.data_["side"]], (pb.x(), pb.y()), SIDE_VEC[b.data_["side"]])
        if self.d["via"]:
            self.legs = routing.route_via(*args, self.d["via"])
        else:
            others = [o.box() for o in obstacles if o is not a.block and o is not b.block]
            self.legs = [routing.route(*args, a.block.box(), b.block.box(), others, lanes, thorough)]
        self.prepareGeometryChange()
        self.points = routing.simplify([q for leg in self.legs for q in leg])
        path = QtGui.QPainterPath(P(*self.points[0]))
        for q in self.points[1:]:
            path.lineTo(*q)
        self.setPath(path)
        self.place_label()

    def segments(self):
        return list(zip(self.points, self.points[1:]))

    def place_label(self):
        """Text above the longest horizontal piece, or beside the longest vertical one."""
        self.label_lines, self.label_box = [], R()
        if not self.d["note"].strip():
            return
        (x0, y0), (x1, y1) = max(self.segments(), key=lambda s: abs(s[0][0] - s[1][0]) + abs(s[0][1] - s[1][1]))
        horizontal = y0 == y1
        self.label_lines = wrap(self.d["note"].strip(), "label", max(50, abs(x1 - x0) - 16) if horizontal else 120)
        w = max(text_width(s, "label") for s in self.label_lines) + 6
        h = line_height("label") * len(self.label_lines)
        if horizontal:
            self.label_box = R((x0 + x1) / 2 - w / 2, y0 - h - 3, w, h)
        else:
            self.label_box = R(x0 + 5, (y0 + y1) / 2 - h / 2, w, h)

    def boundingRect(self):
        return self.path().boundingRect().adjusted(-10, -10, 10, 10).united(self.label_box)

    def shape(self):
        stroker = QtGui.QPainterPathStroker()
        stroker.setWidth(10)
        path = stroker.createStroke(self.path())
        if not self.label_box.isEmpty():
            path.addRect(self.label_box)
            path.setFillRule(Qt.WindingFill)
        return path

    def paint(self, p, option, widget=None):
        _, colour, style = WIRE_KINDS[self.d["kind"]]
        selected = self.isSelected() and not self.scene().exporting
        colour = QtGui.QColor(SELECT if selected else colour)
        pen = QtGui.QPen(colour, 2.4 if selected else 1.8)
        if style == "dash":
            pen.setDashPattern([4, 3])
        pen.setJoinStyle(Qt.RoundJoin)
        p.setPen(pen)
        p.setBrush(Qt.NoBrush)
        p.drawPath(self.path())
        p.setPen(Qt.NoPen)
        p.setBrush(colour)
        if self.d["arrow"] in ("forward", "both"):
            self.arrow_head(p, self.points[-2], self.points[-1])
        if self.d["arrow"] in ("back", "both"):
            self.arrow_head(p, self.points[1], self.points[0])
        if self.label_lines:
            p.setBrush(QtGui.QColor(255, 255, 255, 215))
            p.drawRect(self.label_box)
            p.setPen(colour.darker(120))
            draw_lines(p, self.label_lines, "label", self.label_box.x(), self.label_box.y(), self.label_box.width())
        if selected:
            p.setPen(QtGui.QPen(colour, 1.4))
            p.setBrush(QtGui.QColor("white"))
            for x, y in self.d["via"]:
                p.drawRect(R(x - 4, y - 4, 8, 8))

    @staticmethod
    def arrow_head(p, start, tip):
        dx, dy = routing.direction(start, tip)
        x, y = tip[0] - 4 * dx, tip[1] - 4 * dy               # stop at the port marker
        back = P(x - 9 * dx, y - 9 * dy)
        p.drawPolygon(QtGui.QPolygonF([P(x, y), back + P(-4 * dy, 4 * dx), back - P(-4 * dy, 4 * dx)]))

    # --- bend points
    def via_at(self, pos):
        for n, (x, y) in enumerate(self.d["via"]):
            if abs(pos.x() - x) <= 7 and abs(pos.y() - y) <= 7:
                return n
        return None

    def leg_at(self, pos):
        def distance(q, r):
            x = min(max(pos.x(), min(q[0], r[0])), max(q[0], r[0]))
            y = min(max(pos.y(), min(q[1], r[1])), max(q[1], r[1]))
            return math.hypot(pos.x() - x, pos.y() - y)
        return min(range(len(self.legs)),
                   key=lambda n: min([distance(q, r) for q, r in zip(self.legs[n], self.legs[n][1:])] or [1e9]))

    def mousePressEvent(self, event):
        super().mousePressEvent(event)
        if event.button() == Qt.LeftButton:
            self.drag = {"start": event.scenePos(), "n": self.via_at(event.scenePos())}
            event.accept()

    def mouseMoveEvent(self, event):
        if not self.drag:
            return
        pos = event.scenePos()
        if self.drag["n"] is None:
            if (pos - self.drag["start"]).manhattanLength() < 8:
                return
            self.drag["n"] = self.leg_at(self.drag["start"])
            self.d["via"].insert(self.drag["n"], [0, 0])
        self.d["via"][self.drag["n"]] = [snap(pos.x()), snap(pos.y())]
        self.reroute()
        self.scene().moved = True

    def mouseReleaseEvent(self, event):
        self.drag = None
        super().mouseReleaseEvent(event)

    def mouseDoubleClickEvent(self, event):
        n = self.via_at(event.scenePos())
        if n is None:
            self.scene().edit_note.emit()
        else:
            del self.d["via"][n]
            self.scene().moved = True


# ---------------------------------------------------------------- scene

class Scene(QtWidgets.QGraphicsScene):
    committed = QtCore.pyqtSignal()
    edit_note = QtCore.pyqtSignal()
    message = QtCore.pyqtSignal(str)

    def __init__(self):
        super().__init__()
        self.info = {"title": "", "description": ""}
        self.blocks, self.wires = {}, {}
        self.exporting = False
        self.moved = False
        self.rubber = self.wire_from = self.wire_to = self.group_drag = None
        self.used = set()
        self.stale = set()
        self.reset_rect()

    def reset_rect(self):
        self.setSceneRect(-1500, -1000, 3000, 2000)

    # --- content
    def to_dict(self):
        return {**self.info,
                "blocks": [b.d for b in self.blocks.values()], "wires": [w.d for w in self.wires.values()]}

    def load(self, content):
        content = copy.deepcopy(content)
        self.clearSelection()
        for item in list(self.wires.values()) + list(self.blocks.values()):
            self.removeItem(item)
        self.blocks, self.wires = {}, {}
        self.info = {k: v for k, v in content.items() if k not in ("blocks", "wires")}
        for d in content["blocks"]:
            self.add_block(d)
        for d in content["wires"]:
            self.add_wire(d)
        self.route_all()

    def add_block(self, d):
        item = BlockItem(d)
        self.blocks[d["id"]] = item
        self.addItem(item)
        return item

    def add_wire(self, d):
        item = WireItem(d)
        self.wires[d["id"]] = item
        self.addItem(item)
        self.used |= {tuple(d["a"]), tuple(d["b"])}
        return item

    def port_used(self, key):
        return key in self.used

    def remove(self, items):
        doomed = {i.d["id"] for i in items if isinstance(i, BlockItem)}
        for w in list(self.wires.values()):
            if w in items or w.d["a"][0] in doomed or w.d["b"][0] in doomed:
                self.removeItem(self.wires.pop(w.d["id"]))
        for block_id in doomed:
            self.removeItem(self.blocks.pop(block_id))
        self.route_all()

    def selected_blocks(self):
        return [b for b in self.blocks.values() if b.isSelected()]

    def fix_wires(self, block):
        """After the ports of a block were edited: drop wires whose port is gone or no longer fits."""
        dropped = []
        for w in list(self.wires.values()):
            if block.d["id"] not in (w.d["a"][0], w.d["b"][0]):
                continue
            try:
                ka, kb = [e.data_["kind"] for e in w.ends()]
            except KeyError:
                dropped.append(w)
                continue
            if not compatible(ka, kb):
                dropped.append(w)
            elif not wire_fits(w.d["kind"], ka, kb):
                w.d["kind"] = wire_kind(ka, kb)
        for w in dropped:
            self.removeItem(self.wires.pop(w.d["id"]))
        if dropped:
            self.message.emit("%d connection(s) removed because the port was removed or changed type" % len(dropped))
        self.route_all()

    # --- routing
    def obstacles(self):
        return [b for b in self.blocks.values() if b.d["shape"] != "frame"]

    def route_all(self):
        self.used = {tuple(w.d[e]) for w in self.wires.values() for e in "ab"}
        obstacles, done = self.obstacles(), []
        for w in sorted(self.wires.values(), key=lambda w: not w.d["via"]):
            mine = {tuple(w.d["a"]), tuple(w.d["b"])}
            lanes = [s for o in done if not mine & {tuple(o.d["a"]), tuple(o.d["b"])} for s in o.segments()]
            w.reroute(obstacles, lanes, thorough=True)
            done.append(w)
        self.stale = set()
        self.update()

    def block_moved(self, block):
        """Only note which wires are affected: each is redrawn once per mouse move, however many blocks move."""
        self.moved = True
        self.stale |= {key for key, w in self.wires.items() if block.d["id"] in (w.d["a"][0], w.d["b"][0])}

    def redraw_stale(self):
        obstacles = self.obstacles()
        for key in self.stale:
            self.wires[key].reroute(obstacles)
        self.stale = set()

    def commit(self):
        """Call after every finished change: tidies the routes and records an undo step."""
        if self.moved:
            self.moved = False
            self.route_all()
        self.setSceneRect(self.sceneRect().united(self.itemsBoundingRect().adjusted(-600, -600, 600, 600)))
        self.committed.emit()

    # --- moving several blocks: bend points of the wires between them travel along
    def inner_wires(self):
        chosen = {b.d["id"] for b in self.selected_blocks()}
        return [w for w in self.wires.values() if w.d["via"] and w.d["a"][0] in chosen and w.d["b"][0] in chosen]

    def mousePressEvent(self, event):
        super().mousePressEvent(event)
        grabbed = self.mouseGrabberItem()
        if isinstance(grabbed, BlockItem) and not grabbed.resizing:
            self.group_drag = (grabbed, grabbed.pos(), [(w, copy.deepcopy(w.d["via"])) for w in self.inner_wires()])

    def mouseMoveEvent(self, event):
        super().mouseMoveEvent(event)
        if self.group_drag:
            grabbed, start, wires = self.group_drag
            delta = grabbed.pos() - start
            for w, via in wires:
                w.d["via"] = [[int(x + delta.x()), int(y + delta.y())] for x, y in via]
        self.redraw_stale()

    def mouseReleaseEvent(self, event):
        super().mouseReleaseEvent(event)
        self.group_drag = None
        self.commit()

    def nudge(self, dx, dy):
        wires = self.inner_wires()
        for b in self.selected_blocks():
            b.setPos(b.pos() + P(dx, dy))
        for w in wires:
            w.d["via"] = [[x + dx, y + dy] for x, y in w.d["via"]]
        self.commit()

    # --- drawing a new connection
    def begin_wire(self, port):
        if self.rubber:
            self.removeItem(self.rubber)
        self.wire_from = port
        self.rubber = self.addPath(QtGui.QPainterPath(),
                                   QtGui.QPen(QtGui.QColor(PORT_COLOUR[port.data_["kind"]]), 1.8, Qt.DashLine))
        self.rubber.setZValue(20)

    def find_target(self, pos):
        """Port under the cursor, or the nearest free port of the block under the cursor."""
        def distance(port):
            return (port.scenePos() - pos).manhattanLength()
        ports = [q for b in self.blocks.values() if b is not self.wire_from.block for q in b.ports.values()]
        near = [q for q in ports if distance(q) < 16]
        if near:
            return min(near, key=distance)
        kind = self.wire_from.data_["kind"]
        inside = [q for q in ports if q.block.rect().contains(pos - q.block.pos())
                  and not self.port_used(q.key) and compatible(kind, q.data_["kind"])]
        return min(inside, key=distance) if inside else None

    def drag_wire(self, pos):
        if not self.wire_from:
            return
        target = self.find_target(pos)
        if self.wire_to and self.wire_to is not target:
            self.wire_to.set_hover(False)
        self.wire_to = target
        if target:
            target.set_hover(True)
            pos = target.scenePos()
        path = QtGui.QPainterPath(self.wire_from.scenePos())
        path.lineTo(pos)
        self.rubber.setPath(path)

    def end_wire(self, pos):
        if not self.wire_from:
            return
        target, start = self.find_target(pos), self.wire_from
        for port in (target, start, self.wire_to):
            if port:
                port.set_hover(False)
        self.removeItem(self.rubber)
        if target:
            self.connect_ports(start, target)
        self.rubber = self.wire_from = self.wire_to = None

    def connect_ports(self, a, b):
        ka, kb = a.data_["kind"], b.data_["kind"]
        if not compatible(ka, kb):
            self.message.emit("Not connected: one port is optical, the other is electrical. "
                              "Put a photodetector, modulator or generic optical + RF block in between.")
            return None
        if any({a.key, b.key} == {tuple(w.d["a"]), tuple(w.d["b"])} for w in self.wires.values()):
            self.message.emit("These two ports are already connected.")
            return None
        da, db = a.data_["dir"], b.data_["dir"]
        if (da == "in" and db != "in") or (db == "out" and da != "out"):
            a, b = b, a                                        # the arrow always runs from output to input
        wire = self.add_wire({"id": new_id(), "a": list(a.key), "b": list(b.key),
                              "kind": wire_kind(a.data_["kind"], b.data_["kind"]), "arrow": "forward",
                              "note": "", "via": []})
        self.route_all()
        if da == db and da != "io":
            self.message.emit("Connected, but both ports are %s." % ("inputs" if da == "in" else "outputs"))
        return wire


class View(QtWidgets.QGraphicsView):
    dropped = QtCore.pyqtSignal(str, str, QtCore.QPointF)
    file_dropped = QtCore.pyqtSignal(str)

    def __init__(self, scene):
        super().__init__(scene)
        self.setRenderHints(QtGui.QPainter.Antialiasing | QtGui.QPainter.TextAntialiasing)
        self.setDragMode(self.RubberBandDrag)
        self.setViewportUpdateMode(self.FullViewportUpdate)
        self.setTransformationAnchor(self.AnchorUnderMouse)
        self.setAcceptDrops(True)
        self.pan = None

    def drawBackground(self, p, rect):
        p.fillRect(rect, QtGui.QColor("white"))
        scale = self.transform().m11()
        step = 20 if scale > 0.6 else 100
        dots = [P(x, y) for x in range(snap(rect.left(), step), int(rect.right()) + step, step)
                for y in range(snap(rect.top(), step), int(rect.bottom()) + step, step)]
        pen = QtGui.QPen(QtGui.QColor("#C9CED6"), 1.6 / scale)
        pen.setCapStyle(Qt.RoundCap)
        p.setPen(pen)
        if dots:
            p.drawPoints(QtGui.QPolygonF(dots))

    def drawForeground(self, p, rect):
        if self.scene().blocks:
            return
        p.save()
        p.resetTransform()
        p.setFont(font(15))
        p.setPen(QtGui.QColor("#6B7280"))
        p.drawText(self.viewport().rect(), int(Qt.AlignCenter),
                   "Drag components from the left onto this sheet.\nDrag from port to port to connect them.")
        p.restore()

    def zoom(self, factor):
        scale = self.transform().m11() * factor
        if 0.1 < scale < 6:
            self.scale(factor, factor)

    def wheelEvent(self, event):
        self.zoom(1.15 ** (event.angleDelta().y() / 120.0))

    def fit(self):
        rect = self.scene().itemsBoundingRect()
        if rect.isEmpty():
            self.resetTransform()
            self.centerOn(0, 0)
            return
        self.fitInView(rect.adjusted(-30, -30, 30, 30), Qt.KeepAspectRatio)
        if self.transform().m11() > 1.3:
            self.resetTransform()
            self.scale(1.3, 1.3)
            self.centerOn(rect.center())

    def mousePressEvent(self, event):
        if event.button() == Qt.MiddleButton:
            self.pan = event.pos()
            self.viewport().setCursor(Qt.ClosedHandCursor)
            return
        super().mousePressEvent(event)

    def mouseMoveEvent(self, event):
        if self.pan is not None:
            delta = event.pos() - self.pan
            self.pan = event.pos()
            for bar, d in ((self.horizontalScrollBar(), delta.x()), (self.verticalScrollBar(), delta.y())):
                bar.setValue(bar.value() - d)
            return
        super().mouseMoveEvent(event)

    def mouseReleaseEvent(self, event):
        if event.button() == Qt.MiddleButton:
            self.pan = None
            self.viewport().unsetCursor()
            return
        super().mouseReleaseEvent(event)

    def keyPressEvent(self, event):
        step = {Qt.Key_Left: (-1, 0), Qt.Key_Right: (1, 0), Qt.Key_Up: (0, -1), Qt.Key_Down: (0, 1)}.get(event.key())
        if step and self.scene().selected_blocks():
            size = 50 if event.modifiers() & Qt.ShiftModifier else GRID
            self.scene().nudge(step[0] * size, step[1] * size)
            return
        super().keyPressEvent(event)

    @staticmethod
    def dropped_file(event):
        for url in event.mimeData().urls():
            if url.toLocalFile().lower().endswith(EXT):
                return url.toLocalFile()
        return None

    def dragEnterEvent(self, event):
        if event.mimeData().hasFormat(MIME_NEW) or self.dropped_file(event):
            event.acceptProposedAction()

    def dragMoveEvent(self, event):
        self.dragEnterEvent(event)

    def dropEvent(self, event):
        path = self.dropped_file(event)
        if path:
            self.file_dropped.emit(path)
        else:
            family, name = bytes(event.mimeData().data(MIME_NEW)).decode("utf-8").split("|")
            self.dropped.emit(family, name, self.mapToScene(event.pos()))
        event.acceptProposedAction()
        self.setFocus()


# ---------------------------------------------------------------- side panels

def glyph_icon(name, domain, size=(44, 30)):
    ratio = 2
    pix = QtGui.QPixmap(size[0] * ratio, size[1] * ratio)
    pix.setDevicePixelRatio(ratio)
    pix.fill(Qt.transparent)
    p = QtGui.QPainter(pix)
    p.setRenderHint(QtGui.QPainter.Antialiasing)
    p.translate(size[0] / 2, size[1] / 2)
    if name:
        glyphs.draw(p, name, DOMAINS[domain][2])
    else:
        p.setPen(QtGui.QPen(QtGui.QColor(DOMAINS[domain][2]), 1.5))
        p.setBrush(QtGui.QColor(DOMAINS[domain][1]))
        p.drawRect(R(-15, -9, 30, 18))
    p.end()
    return QtGui.QIcon(pix)


class PaletteTree(QtWidgets.QTreeWidget):
    chosen = QtCore.pyqtSignal(str, str)

    def __init__(self):
        super().__init__()
        self.setHeaderHidden(True)
        self.setIconSize(QtCore.QSize(44, 30))
        self.setDragEnabled(True)
        self.setDragDropMode(self.DragOnly)
        self.setIndentation(12)
        for family, entries in LIBRARY.items():
            label, fill, edge = DOMAINS[family]
            top = QtWidgets.QTreeWidgetItem(self, [label])
            top.setFlags(Qt.ItemIsEnabled)
            top.setFont(0, font(13, True))
            top.setForeground(0, QtGui.QColor(edge))
            top.setBackground(0, QtGui.QColor(fill))
            for name, glyph, _ in entries:
                item = QtWidgets.QTreeWidgetItem(top, [name])
                item.setIcon(0, glyph_icon(glyph, GENERIC_DOMAIN.get(name, family)))
                item.setData(0, Qt.UserRole, family + "|" + name)
                item.setToolTip(0, "Drag onto the sheet, or double-click")
            top.setExpanded(True)
        self.itemDoubleClicked.connect(self.on_double_click)

    def on_double_click(self, item):
        key = item.data(0, Qt.UserRole)
        if key:
            self.chosen.emit(*key.split("|"))

    def mimeData(self, items):
        mime = QtCore.QMimeData()
        key = items[0].data(0, Qt.UserRole) if items else None
        if key:
            mime.setData(MIME_NEW, key.encode("utf-8"))
        return mime

    def show_family(self, family):
        top = self.topLevelItem(list(LIBRARY).index(family))
        top.setExpanded(True)
        self.scrollToItem(top, self.PositionAtTop)

    def filter(self, text):
        words = text.lower().split()
        for n in range(self.topLevelItemCount()):
            top = self.topLevelItem(n)
            shown = 0
            for i in range(top.childCount()):
                child = top.child(i)
                hit = all(w in (child.text(0) + " " + top.text(0)).lower() for w in words)
                child.setHidden(not hit)
                shown += hit
            top.setHidden(not shown)


def combo(table, changed):
    box = QtWidgets.QComboBox()
    for key, label in table.items():
        box.addItem(label[0] if isinstance(label, tuple) else label, key)
    box.activated.connect(changed)
    return box


def pick(box, key):
    box.setCurrentIndex(max(0, box.findData(key)))


class Properties(QtWidgets.QStackedWidget):
    """Right-hand panel: the selected block, the selected connection, or the diagram itself."""
    edited = QtCore.pyqtSignal(bool)                            # True: still typing, False: finished change

    def __init__(self, scene):
        super().__init__()
        self.scene = scene
        self.item = None
        self.loading = False
        self.pages = {"diagram": self.diagram_page(), "block": self.block_page(), "wire": self.wire_page(),
                      "many": QtWidgets.QLabel()}
        self.pages["many"].setAlignment(Qt.AlignTop)
        self.pages["many"].setWordWrap(True)
        self.pages["many"].setMargin(10)
        for page in self.pages.values():
            self.addWidget(page)

    @staticmethod
    def page():
        widget = QtWidgets.QWidget()
        layout = QtWidgets.QVBoxLayout(widget)
        return widget, layout

    @staticmethod
    def heading(text):
        label = QtWidgets.QLabel(text)
        label.setFont(font(14, True))
        return label

    def diagram_page(self):
        widget, box = self.page()
        self.info_title = QtWidgets.QLineEdit(placeholderText="e.g. Fiber delay test, run 1")
        self.info_text = QtWidgets.QPlainTextEdit(
            placeholderText="Anything that belongs to the whole setup: dataset, date, operating conditions ...")
        self.info_title.textEdited.connect(self.apply_info)
        self.info_text.textChanged.connect(self.apply_info)
        box.addWidget(self.heading("Diagram"))
        box.addWidget(QtWidgets.QLabel("Title"))
        box.addWidget(self.info_title)
        box.addWidget(QtWidgets.QLabel("Description"))
        box.addWidget(self.info_text)
        return widget

    def block_page(self):
        widget, box = self.page()
        self.block_type = self.heading("")
        self.block_type.setWordWrap(True)
        self.block_title = QtWidgets.QPlainTextEdit()
        self.block_title.setFixedHeight(46)
        self.block_title.setTabChangesFocus(True)
        self.block_note = QtWidgets.QPlainTextEdit(placeholderText="Make and model, settings, serial number ...")
        self.block_note.setTabChangesFocus(True)
        self.show_note = QtWidgets.QCheckBox("Show note on the diagram")
        self.block_title.textChanged.connect(self.apply_block_text)
        self.block_note.textChanged.connect(self.apply_block_text)
        self.show_note.clicked.connect(self.apply_block)
        self.domain = combo(DOMAINS, self.apply_block)
        self.shape_box = combo(SHAPES, self.apply_block)
        self.glyph = QtWidgets.QComboBox()
        self.glyph.setIconSize(QtCore.QSize(44, 30))
        self.glyph.addItem("None", "")
        for name in sorted(glyphs.GLYPHS):
            self.glyph.addItem(glyph_icon(name, "generic"), name, name)
        self.glyph.activated.connect(self.apply_block)

        box.addWidget(self.block_type)
        box.addWidget(QtWidgets.QLabel("Title"))
        box.addWidget(self.block_title)
        box.addWidget(QtWidgets.QLabel("Note"))
        box.addWidget(self.block_note, 1)
        box.addWidget(self.show_note)
        form = QtWidgets.QFormLayout()
        form.addRow("Family", self.domain)
        form.addRow("Shape", self.shape_box)
        form.addRow("Symbol", self.glyph)
        box.addLayout(form)

        box.addWidget(QtWidgets.QLabel("Ports"))
        self.port_table = QtWidgets.QTableWidget(0, 4)
        self.port_table.setHorizontalHeaderLabels(["Name", "Signal", "Side", "Direction"])
        self.port_table.verticalHeader().hide()
        self.port_table.horizontalHeader().setSectionResizeMode(QtWidgets.QHeaderView.Stretch)
        self.port_table.setSelectionBehavior(QtWidgets.QAbstractItemView.SelectRows)
        self.port_table.itemChanged.connect(self.apply_ports)
        box.addWidget(self.port_table, 1)
        row = QtWidgets.QHBoxLayout()
        for text, slot in (("Add port", self.add_port), ("Remove port", self.remove_port), ("Move up", self.port_up)):
            button = QtWidgets.QPushButton(text)
            button.clicked.connect(slot)
            row.addWidget(button)
        box.addLayout(row)
        return widget

    def wire_page(self):
        widget, box = self.page()
        self.wire_ends = QtWidgets.QLabel()
        self.wire_ends.setWordWrap(True)
        self.wire_note = QtWidgets.QPlainTextEdit(placeholderText="Cable, length, power level ...")
        self.wire_note.textChanged.connect(self.apply_wire_text)
        self.wire_kind = QtWidgets.QComboBox()
        self.wire_kind.activated.connect(self.apply_wire)
        self.wire_arrow = combo({"forward": "Arrow at the end", "back": "Arrow at the start", "both": "Both ends",
                                 "none": "No arrow"}, self.apply_wire)
        straight = QtWidgets.QPushButton("Reset route")
        straight.setToolTip("Remove all bend points. Drag a connection to add one, double-click a bend point to "
                            "remove it.")
        straight.clicked.connect(self.reset_route)
        box.addWidget(self.heading("Connection"))
        box.addWidget(self.wire_ends)
        box.addWidget(QtWidgets.QLabel("Note"))
        box.addWidget(self.wire_note)
        form = QtWidgets.QFormLayout()
        form.addRow("Type", self.wire_kind)
        form.addRow("Arrow", self.wire_arrow)
        box.addLayout(form)
        box.addWidget(straight)
        return widget

    # --- show the current selection
    def show_selection(self):
        items = self.scene.selectedItems()
        self.item = items[0] if len(items) == 1 else None
        self.loading = True
        try:
            if not items:
                self.fill(self.info_title, self.scene.info["title"])
                self.fill(self.info_text, self.scene.info["description"])
                self.setCurrentWidget(self.pages["diagram"])
            elif self.item is None:
                self.pages["many"].setText("%d items selected.\n\nDrag to move them together. Ctrl+C / Ctrl+V copies "
                                           "them, also into another diagram window." % len(items))
                self.setCurrentWidget(self.pages["many"])
            elif isinstance(self.item, BlockItem):
                d = self.item.d
                self.block_type.setText(d["type"])
                self.fill(self.block_title, d["title"])
                self.fill(self.block_note, d["note"])
                self.show_note.setChecked(d["show_note"])
                pick(self.domain, d["domain"])
                pick(self.shape_box, d["shape"])
                pick(self.glyph, d["glyph"])
                self.fill_ports()
                self.setCurrentWidget(self.pages["block"])
            else:
                d = self.item.d
                names = ["%s%s" % (e.block.d["title"].replace("\n", " "),
                                   " (%s)" % e.data_["name"] if e.data_["name"] else "") for e in self.item.ends()]
                self.wire_ends.setText("From: %s\nTo: %s" % tuple(names))
                self.fill(self.wire_note, d["note"])
                ka, kb = [e.data_["kind"] for e in self.item.ends()]
                self.wire_kind.clear()
                for key, (label, _, _) in WIRE_KINDS.items():
                    if wire_fits(key, ka, kb):
                        self.wire_kind.addItem(label, key)
                pick(self.wire_kind, d["kind"])
                pick(self.wire_arrow, d["arrow"])
                self.setCurrentWidget(self.pages["wire"])
        finally:
            self.loading = False

    @staticmethod
    def fill(widget, text):
        """Set text only when it differs, so the cursor stays where the user is typing."""
        if isinstance(widget, QtWidgets.QLineEdit):
            if widget.text() != text:
                widget.setText(text)
        elif widget.toPlainText() != text:
            widget.setPlainText(text)

    def fill_ports(self):
        table = self.port_table
        ports = self.item.d["ports"]
        table.setRowCount(len(ports))
        for n, q in enumerate(ports):
            table.setItem(n, 0, QtWidgets.QTableWidgetItem(q["name"]))
            for col, (choices, key) in enumerate(((PORT_KINDS, "kind"), (SIDES, "side"), (DIRECTIONS, "dir")), 1):
                box = combo(choices, self.apply_ports)
                pick(box, q[key])
                table.setCellWidget(n, col, box)

    def focus_note(self):
        note = {self.pages["block"]: self.block_note, self.pages["wire"]: self.wire_note}.get(self.currentWidget())
        if note:
            note.setFocus()
            note.selectAll()

    # --- write changes back
    def apply_info(self):
        if self.loading:
            return
        self.scene.info = {**self.scene.info, "title": self.info_title.text(), "description": self.info_text.toPlainText()}
        self.edited.emit(True)

    def refresh_block(self):
        self.item.rebuild()
        self.scene.fix_wires(self.item)

    def apply_block_text(self):
        if self.loading:
            return
        size = (self.item.w, self.item.h)
        self.item.d["title"] = self.block_title.toPlainText()
        self.item.d["note"] = self.block_note.toPlainText()
        self.item.rebuild()
        if size != (self.item.w, self.item.h):
            self.scene.route_all()
        self.edited.emit(True)

    def apply_block(self):
        if self.loading:
            return
        self.item.d.update(domain=self.domain.currentData(), shape=self.shape_box.currentData(),
                           glyph=self.glyph.currentData(), show_note=self.show_note.isChecked())
        self.refresh_block()
        self.edited.emit(False)

    def apply_ports(self, *_):
        if self.loading:
            return
        for n, q in enumerate(self.item.d["ports"]):
            q["name"] = self.port_table.item(n, 0).text().strip()
            q["kind"], q["side"], q["dir"] = [self.port_table.cellWidget(n, c).currentData() for c in (1, 2, 3)]
        self.refresh_block()
        self.edited.emit(False)

    def change_ports(self, row=None):
        self.refresh_block()
        self.loading = True
        self.fill_ports()
        self.loading = False
        if row is not None:
            self.port_table.selectRow(row)
        self.edited.emit(False)

    def add_port(self):
        kind = {"optical": "opt", "rf": "rf", "control": "dc"}.get(self.item.d["domain"], "any")
        self.item.d["ports"].append({"id": new_id(), "name": "", "kind": kind, "side": "R", "dir": "io"})
        self.change_ports(len(self.item.d["ports"]) - 1)

    def remove_port(self):
        row = self.port_table.currentRow()
        if 0 <= row < len(self.item.d["ports"]):
            del self.item.d["ports"][row]
            self.change_ports()
        else:
            self.scene.message.emit("Click the port to remove in the table first.")

    def port_up(self):
        row, ports = self.port_table.currentRow(), self.item.d["ports"]
        if 0 < row < len(ports):
            ports[row - 1], ports[row] = ports[row], ports[row - 1]
            self.change_ports(row - 1)

    def apply_wire_text(self):
        if self.loading:
            return
        self.item.d["note"] = self.wire_note.toPlainText()
        self.item.prepareGeometryChange()
        self.item.place_label()
        self.item.update()
        self.edited.emit(True)

    def apply_wire(self):
        if self.loading:
            return
        self.item.d.update(kind=self.wire_kind.currentData(), arrow=self.wire_arrow.currentData())
        self.item.update()
        self.edited.emit(False)

    def reset_route(self):
        self.item.d["via"] = []
        self.scene.route_all()
        self.edited.emit(False)


# ---------------------------------------------------------------- files

def check_content(content):
    """Read a diagram from parsed JSON. Raises ValueError with a readable reason if it cannot be used."""
    if not isinstance(content, dict) or content.get("format") != FORMAT:
        raise ValueError("This is not a block diagram file.")
    if content.get("version", 0) > VERSION:
        raise ValueError("This file was saved by a newer version of the program.")
    out = {"title": str(content.get("title", "")), "description": str(content.get("description", "")),
           "blocks": [], "wires": []}
    if "theme" in content:                                     # only the web version has themes, keep its choice
        out["theme"] = str(content["theme"])
    ports = {}
    for d in content.get("blocks", []):
        block = new_block("generic", "Generic block")
        block.update(d)
        for key in ("x", "y", "w", "h", "angle"):
            block[key] = int(block[key])
        for key in ("id", "type", "title", "note", "glyph"):
            block[key] = str(block[key])
        if block["angle"] % 90:
            raise ValueError("Block %r has an unknown orientation." % block["title"])
        if block["shape"] not in SHAPES or block["domain"] not in DOMAINS:
            raise ValueError("Block %r has an unknown shape or family." % block["title"])
        for q in block["ports"]:
            if q["kind"] not in PORT_KINDS or q["side"] not in SIDES or q["dir"] not in DIRECTIONS:
                raise ValueError("Block %r has an unknown port type." % block["title"])
            q["name"] = str(q["name"])
            ports[(block["id"], q["id"])] = q["kind"]
        out["blocks"].append(block)
    for d in content.get("wires", []):
        wire = {"arrow": "forward", "note": "", "via": []}
        wire.update(d)
        wire["id"] = str(wire["id"])
        if tuple(wire["a"]) not in ports or tuple(wire["b"]) not in ports or wire["kind"] not in WIRE_KINDS:
            raise ValueError("A connection points to a block or port that is not in the file.")
        wire["via"] = [[int(x), int(y)] for x, y in wire["via"]]
        out["wires"].append(wire)
    return out


def stamp(path):
    """Identifies the version of a file on disk, None if it is not there."""
    try:
        info = os.stat(disk_path(path))
    except OSError:
        return None
    return (info.st_mtime_ns, info.st_size)


def read_file(path):
    with open(disk_path(path), encoding="utf-8") as f:
        try:
            raw = json.load(f)
        except ValueError:
            raise ValueError("The file is damaged or is not a block diagram.")
    try:
        return check_content(raw)
    except (KeyError, TypeError) as e:
        raise ValueError("The file is incomplete (%s)." % e)


def write_file(path, content):
    """Write to a temporary file first, so a crash or a full disk cannot destroy the previous version."""
    out = {"format": FORMAT, "version": VERSION, "saved": datetime.datetime.now().isoformat(" ", "seconds")}
    out.update(content)
    target = disk_path(path)
    temp = target + ".tmp"
    try:
        with open(temp, "w", encoding="utf-8") as f:
            json.dump(out, f, indent=1, ensure_ascii=False)
        for attempt in range(10):                              # Dropbox may hold the old file for a moment
            try:
                os.replace(temp, target)
                break
            except PermissionError:
                if attempt == 9:
                    raise
                time.sleep(0.1)
    except OSError:
        if os.path.exists(temp):
            os.remove(temp)
        raise


# ---------------------------------------------------------------- export

def export(scene, path, footer):
    """Draw title, diagram and legend into a PDF (one page cut to size) or PNG."""
    margin, gap = 24, 14
    selected = scene.selectedItems()
    scene.clearSelection()
    scene.exporting = True
    try:
        body = scene.itemsBoundingRect()
        for w in scene.wires.values():
            body = body.united(w.sceneBoundingRect())
        families = {b.d["domain"] for b in scene.blocks.values() if b.d["shape"] != "text"} - {"generic"}
        kinds = {w.d["kind"] for w in scene.wires.values()}
        legend = [(label + " block", edge, fill) for key, (label, fill, edge) in DOMAINS.items() if key in families]
        legend += [(label, colour, style) for key, (label, colour, style) in WIRE_KINDS.items() if key in kinds]
        legend_w = sum(40 + text_width(label, "label") + 18 for label, _, _ in legend)
        width = max(body.width(), legend_w + text_width(footer, "label") + 20, 360)
        title = wrap(scene.info["title"], "head", width) if scene.info["title"].strip() else []
        text = wrap(scene.info["description"].strip(), "desc", width) if scene.info["description"].strip() else []
        head = len(title) * line_height("head") + len(text) * line_height("desc")
        head += gap if head else 0
        size = QtCore.QSizeF(width + 2 * margin, head + body.height() + gap + 18 + 2 * margin)

        if path.lower().endswith(".pdf"):
            mm = 0.2646                                        # one drawing unit = 1/96 inch
            device = QtGui.QPdfWriter(path)
            device.setResolution(600)
            device.setPageSize(QtGui.QPageSize(QtCore.QSizeF(size.width() * mm, size.height() * mm),
                                               QtGui.QPageSize.Millimeter, "diagram", QtGui.QPageSize.ExactMatch))
            device.setPageMargins(QtCore.QMarginsF(0, 0, 0, 0))
            device.setTitle(scene.info["title"] or "Block diagram")
            scale = 600 / 96.0
        else:
            scale = min(3.0, 12000 / max(size.width(), size.height()))
            device = QtGui.QImage(int(size.width() * scale), int(size.height() * scale), QtGui.QImage.Format_RGB32)
            device.fill(Qt.white)

        p = QtGui.QPainter()
        if not p.begin(device):
            raise OSError("The file could not be written. Is it open in another program?")
        p.setRenderHints(QtGui.QPainter.Antialiasing | QtGui.QPainter.TextAntialiasing)
        p.scale(scale, scale)
        p.setPen(QtGui.QColor("#1E1E1E"))
        y = draw_lines(p, title, "head", margin, margin, width, Qt.AlignLeft)
        draw_lines(p, text, "desc", margin, y, width, Qt.AlignLeft)
        p.save()
        scene.render(p, R(margin + (width - body.width()) / 2, margin + head, body.width(), body.height()), body)
        p.restore()
        x, y = margin, margin + head + body.height() + gap
        for label, colour, style in legend:                    # style: a line style, or the fill colour of a block
            pen = QtGui.QPen(QtGui.QColor(colour), 1.8)
            if style == "dash":
                pen.setDashPattern([4, 3])
            p.setPen(pen)
            if style in ("solid", "dash"):
                p.drawLine(P(x, y + 8), P(x + 32, y + 8))
            else:
                p.setBrush(block_brush(colour == DOMAINS["eo"][2], style, x, x + 32))
                p.drawRect(R(x, y + 2, 32, 12))
            p.setPen(QtGui.QColor("#1E1E1E"))
            draw_lines(p, [label], "label", x + 40, y + 1, 200, Qt.AlignLeft)
            x += 40 + text_width(label, "label") + 18
        p.setPen(QtGui.QColor("#6B7280"))
        draw_lines(p, [footer], "label", margin, y + 1, width, Qt.AlignRight)
        p.end()
        if isinstance(device, QtGui.QImage) and not device.save(path):
            raise OSError("The file could not be written. Is it open in another program?")
    finally:
        scene.exporting = False
        for item in selected:
            item.setSelected(True)
        scene.update()


# ---------------------------------------------------------------- main window

class Window(QtWidgets.QMainWindow):
    def __init__(self, path=None):
        super().__init__()
        self.settings = QtCore.QSettings("PICLab", "BlockDiagram")
        self.path = None
        self.saved_at = None
        self.on_disk = None
        self.scene = Scene()
        self.view = View(self.scene)
        self.setCentralWidget(self.view)

        self.tree = PaletteTree()
        search = QtWidgets.QLineEdit(placeholderText="Search components", clearButtonEnabled=True)
        search.textChanged.connect(self.tree.filter)
        jump = QtWidgets.QHBoxLayout()
        jump.setSpacing(3)
        for family in LIBRARY:
            label, fill, edge = DOMAINS[family]
            button = QtWidgets.QPushButton({"eo": "Opt + RF", "control": "Control"}.get(family, label))
            button.setToolTip("Show the %s components" % label)
            button.setStyleSheet("QPushButton {background: %s; color: %s; border: 1px solid %s; border-radius: 3px; "
                                 "padding: 3px 4px;} QPushButton:hover {background: white;}" % (fill, edge, edge))
            button.clicked.connect(lambda _, f=family: (search.clear(), self.tree.show_family(f)))
            jump.addWidget(button)
        left = QtWidgets.QWidget()
        box = QtWidgets.QVBoxLayout(left)
        box.setContentsMargins(6, 6, 6, 6)
        box.addLayout(jump)
        box.addWidget(search)
        box.addWidget(self.tree)
        self.props = Properties(self.scene)
        self.docks = [self.dock("Components", left, Qt.LeftDockWidgetArea),
                      self.dock("Properties", self.props, Qt.RightDockWidgetArea)]
        self.resizeDocks(self.docks, [310, 380], Qt.Horizontal)

        self.typing = QtCore.QTimer(self, singleShot=True, interval=700)
        self.typing.timeout.connect(self.scene.commit)
        self.undo_stack, self.redo_stack = [], []
        self.make_actions()

        self.scene.selectionChanged.connect(self.on_selection)
        self.scene.committed.connect(self.record)
        self.scene.edit_note.connect(self.props.focus_note)
        self.scene.message.connect(lambda text: self.statusBar().showMessage(text, 8000))
        self.props.edited.connect(self.on_edited)
        self.tree.chosen.connect(self.add_next)
        self.view.dropped.connect(lambda family, name, pos: self.add_component(family, name, pos))
        self.view.file_dropped.connect(self.open_path, Qt.QueuedConnection)       # after the drop has ended, or a
        # question box would block the Explorer window the file came from
        self.view.setContextMenuPolicy(Qt.CustomContextMenu)
        self.view.customContextMenuRequested.connect(self.context_menu)

        self.reset({"title": "", "description": "", "blocks": [], "wires": []}, None)
        self.resize(1500, 900)
        if path:
            self.open_path(path)

    def dock(self, title, widget, area):
        dock = QtWidgets.QDockWidget(title, self)
        dock.setWidget(widget)
        dock.setFeatures(dock.DockWidgetMovable | dock.DockWidgetClosable)
        self.addDockWidget(area, dock)
        return dock

    def make_actions(self):
        self.actions_ = {}

        def action(menu, text, slot, keys=None, on_sheet=False):
            act = QtWidgets.QAction(text, self)
            act.triggered.connect(lambda: slot())
            if keys:
                act.setShortcuts([QtGui.QKeySequence(k) for k in (keys if isinstance(keys, list) else [keys])])
            if on_sheet:                                       # works on the sheet only, so typing is not disturbed
                act.setShortcutContext(Qt.WidgetWithChildrenShortcut)
                self.view.addAction(act)
            menu.addAction(act)
            self.actions_[text] = act
            return act

        m = self.menuBar().addMenu("&File")
        action(m, "New", self.new, "Ctrl+N")
        action(m, "Open...", self.open, "Ctrl+O")
        m.addSeparator()
        action(m, "Save", self.save, "Ctrl+S")
        action(m, "Save as...", self.save_as, "Ctrl+Shift+S")
        m.addSeparator()
        action(m, "Export PDF...", lambda: self.export("pdf"), "Ctrl+E")
        action(m, "Export PNG...", lambda: self.export("png"))
        m.addSeparator()
        action(m, "Close", self.close)

        m = self.edit_menu = self.menuBar().addMenu("&Edit")
        action(m, "Undo", self.undo, "Ctrl+Z", True)
        action(m, "Redo", self.redo, ["Ctrl+Y", "Ctrl+Shift+Z"], True)
        m.addSeparator()
        action(m, "Cut", self.cut, "Ctrl+X", True)
        action(m, "Copy", self.copy, "Ctrl+C", True)
        action(m, "Paste", self.paste, "Ctrl+V", True)
        action(m, "Duplicate", self.duplicate, "Ctrl+D", True)
        action(m, "Delete", self.delete, ["Del", "Backspace"], True)
        action(m, "Select all", self.select_all, "Ctrl+A", True)
        m.addSeparator()
        action(m, "Rotate", self.rotate, "R", True)
        action(m, "Flip left / right", self.flip, "F", True)

        m = self.menuBar().addMenu("&View")
        action(m, "Fit diagram", self.view.fit, "Ctrl+0")
        action(m, "Zoom in", lambda: self.view.zoom(1.25), ["Ctrl++", "Ctrl+="])
        action(m, "Zoom out", lambda: self.view.zoom(0.8), "Ctrl+-")
        m.addSeparator()
        for dock in self.docks:
            m.addAction(dock.toggleViewAction())

        bar = self.addToolBar("Main")
        bar.setMovable(False)
        for group in (("New", "Open...", "Save", "Save as...", "Export PDF..."), ("Undo", "Redo"),
                      ("Rotate", "Flip left / right", "Delete"), ("Fit diagram",)):
            for text in group:
                bar.addAction(self.actions_[text])
            bar.addSeparator()

    # --- undo, modified state
    def snapshot(self):
        return json.dumps(self.scene.to_dict())

    def reset(self, content, path, saved_at=None):
        self.typing.stop()
        self.scene.reset_rect()
        self.scene.load(content)
        self.path, self.saved_at = path, saved_at
        self.on_disk = stamp(path) if path else None
        self.undo_stack, self.redo_stack = [], []
        self.state = self.clean = self.snapshot()
        self.props.show_selection()
        self.update_title()
        self.view.fit()

    def on_edited(self, typing):
        if typing:
            self.typing.start()
            self.update_title()
        else:
            self.scene.commit()

    def record(self):
        """Keep the previous state if something changed since the last recorded one."""
        self.typing.stop()
        now = self.snapshot()
        if now != self.state:
            self.undo_stack.append(self.state)
            del self.undo_stack[:-200]
            self.redo_stack = []
            self.state = now
        self.update_title()

    def step(self, source, target):
        if not source or self.scene.mouseGrabberItem():
            return
        chosen = {i.d["id"] for i in self.scene.selectedItems()}
        target.append(self.state)
        self.state = source.pop()
        self.scene.blockSignals(True)
        self.scene.load(json.loads(self.state))
        for item in list(self.scene.blocks.values()) + list(self.scene.wires.values()):
            item.setSelected(item.d["id"] in chosen)
        self.scene.blockSignals(False)
        self.scene.update()
        self.props.show_selection()
        self.update_title()

    def undo(self):
        self.scene.commit()
        self.step(self.undo_stack, self.redo_stack)

    def redo(self):
        self.scene.commit()                                    # a pending change ends the redo history
        self.step(self.redo_stack, self.undo_stack)

    def modified(self):
        return self.snapshot() != self.clean

    def update_title(self):
        name = "%s - %s" % os.path.split(self.path)[::-1] if self.path else "Untitled"
        self.setWindowTitle("%s%s - %s" % ("*" if self.modified() else "", name, APP))
        self.actions_["Undo"].setEnabled(bool(self.undo_stack) or self.snapshot() != self.state)
        self.actions_["Redo"].setEnabled(bool(self.redo_stack))

    def on_selection(self):
        if self.typing.isActive():
            self.scene.commit()
        self.props.show_selection()

    # --- editing
    def add_component(self, family, name, pos):
        self.scene.commit()
        d = new_block(family, name)
        d.update(id=new_id(), x=snap(pos.x()), y=snap(pos.y()))
        item = self.scene.add_block(d)
        self.scene.route_all()
        self.scene.clearSelection()
        item.setSelected(True)
        self.scene.commit()
        return item

    def add_next(self, family, name):
        """Double-click in the list: to the right of the selected block, else in the middle of the view."""
        chosen = self.scene.selected_blocks()
        if len(chosen) == 1 and chosen[0].d["shape"] != "frame":
            pos = chosen[0].pos() + P(chosen[0].w / 2 + 120, 0)
        else:
            pos = self.view.mapToScene(self.view.viewport().rect().center())
        while any(b.sceneBoundingRect().contains(pos) for b in self.scene.obstacles()):
            pos += P(0, 100)
        self.view.ensureVisible(self.add_component(family, name, pos))
        self.view.setFocus()

    def delete(self):
        self.scene.commit()
        doomed = self.scene.selectedItems()
        self.scene.clearSelection()
        self.scene.remove(doomed)
        self.scene.commit()

    def each_block(self, change):
        self.scene.commit()
        for block in self.scene.selected_blocks():
            change(block)
        self.scene.route_all()
        self.props.show_selection()
        self.scene.commit()

    def rotate(self):
        self.each_block(BlockItem.turn)

    def flip(self):
        self.each_block(BlockItem.flip)

    def select_all(self):
        for item in list(self.scene.blocks.values()) + list(self.scene.wires.values()):
            item.setSelected(True)

    def selection_data(self):
        blocks = [b.d for b in self.scene.selected_blocks()]
        ids = {d["id"] for d in blocks}
        wires = [w.d for w in self.scene.wires.values() if w.d["a"][0] in ids and w.d["b"][0] in ids]
        return copy.deepcopy({"format": FORMAT, "version": VERSION, "blocks": blocks, "wires": wires})

    def insert(self, data):
        self.scene.commit()
        ids = {d["id"]: new_id() for d in data["blocks"]}
        taken = {(b.d["x"], b.d["y"]) for b in self.scene.blocks.values()}
        shift = 0
        while any((d["x"] + shift, d["y"] + shift) in taken for d in data["blocks"]):
            shift += 40
        self.scene.clearSelection()
        for d in data["blocks"]:
            d.update(id=ids[d["id"]], x=d["x"] + shift, y=d["y"] + shift)
            self.scene.add_block(d).setSelected(True)
        for d in data["wires"]:
            d.update(id=new_id(), a=[ids[d["a"][0]], d["a"][1]], b=[ids[d["b"][0]], d["b"][1]],
                     via=[[x + shift, y + shift] for x, y in d["via"]])
            self.scene.add_wire(d)
        self.scene.route_all()
        self.scene.commit()

    def copy(self):
        data = self.selection_data()
        if data["blocks"]:
            mime = QtCore.QMimeData()
            mime.setData(MIME_COPY, json.dumps(data).encode("utf-8"))
            QtWidgets.QApplication.clipboard().setMimeData(mime)

    def cut(self):
        self.copy()
        if self.scene.selected_blocks():
            self.delete()

    def paste(self):
        mime = QtWidgets.QApplication.clipboard().mimeData()
        if mime.hasFormat(MIME_COPY):
            self.insert(check_content(json.loads(bytes(mime.data(MIME_COPY)).decode("utf-8"))))

    def duplicate(self):
        data = self.selection_data()
        if data["blocks"]:
            self.insert(data)

    def context_menu(self, pos):
        item = self.view.itemAt(pos)
        if isinstance(item, PortItem):
            item = item.block
        if item and not item.isSelected():
            self.scene.clearSelection()
            item.setSelected(True)
        menu = QtWidgets.QMenu(self)
        if isinstance(item, (BlockItem, WireItem)):
            menu.addAction("Edit note", self.props.focus_note)
            if isinstance(item, WireItem) and item.d["via"]:
                menu.addAction("Reset route", self.props.reset_route)
            if isinstance(item, BlockItem):
                for name in ("Rotate", "Flip left / right", "Duplicate", "Copy"):
                    menu.addAction(self.actions_[name])
            menu.addAction(self.actions_["Delete"])
        else:
            for name in ("Paste", "Select all", "Fit diagram"):
                menu.addAction(self.actions_[name])
        menu.exec_(self.view.mapToGlobal(pos))

    # --- files
    def error(self, text, e):
        QtWidgets.QMessageBox.warning(self, APP, "%s\n\n%s" % (text, e))

    def folder(self):
        if self.path:
            return os.path.dirname(self.path)
        last = self.settings.value("folder", "", str)
        return last if os.path.isdir(last) else DATA_DIR if os.path.isdir(DATA_DIR) else os.path.expanduser("~")

    def may_discard(self):
        """Offer to save unsaved work. False means the user wants to stay."""
        self.scene.commit()
        if not self.modified():
            return True
        B = QtWidgets.QMessageBox
        answer = B.question(self, APP, "Save the changes to this diagram?", B.Save | B.Discard | B.Cancel, B.Save)
        return self.save() if answer == B.Save else answer == B.Discard

    def new(self):
        if self.may_discard():
            self.reset({"title": "", "description": "", "blocks": [], "wires": []}, None)

    def open(self):
        path, _ = QtWidgets.QFileDialog.getOpenFileName(self, "Open block diagram", self.folder(),
                                                        "Block diagrams (*%s);;All files (*)" % EXT)
        if path:
            self.open_path(path)

    def open_path(self, path):
        if not self.may_discard():
            return
        try:
            content = read_file(path)
        except (OSError, ValueError) as e:
            self.error("Could not open %s" % path, e)
            return
        path = os.path.abspath(path)
        self.settings.setValue("folder", os.path.dirname(path))
        self.reset(content, path, datetime.datetime.fromtimestamp(os.path.getmtime(disk_path(path))))

    def save(self):
        if not self.path:
            return self.save_as()
        now = stamp(self.path)
        if now and now != self.on_disk:
            B = QtWidgets.QMessageBox
            if B.question(self, APP, "%s was changed by someone else since you opened it.\n\nReplace it with your version? "
                          "Choose No and use Save as to keep both." % os.path.basename(self.path),
                          B.Yes | B.No, B.No) != B.Yes:
                return False
        return self.save_to(self.path)

    def save_as(self):
        start = self.path or os.path.join(self.folder(), "setup" + EXT)
        path, _ = QtWidgets.QFileDialog.getSaveFileName(self, "Save block diagram", start,
                                                        "Block diagrams (*%s)" % EXT)
        if not path:
            return False
        if not path.lower().endswith(EXT):
            path += EXT
            if os.path.exists(disk_path(path)) and QtWidgets.QMessageBox.question(
                    self, APP, "%s already exists. Replace it?" % path) != QtWidgets.QMessageBox.Yes:
                return False
        return self.save_to(path)

    def save_to(self, path):
        self.scene.commit()
        try:
            write_file(path, self.scene.to_dict())
        except OSError as e:
            self.error("The diagram was NOT saved to %s" % path, e)
            return False
        self.path, self.saved_at = os.path.abspath(path), datetime.datetime.now()
        self.on_disk = stamp(path)
        self.clean = self.snapshot()
        self.settings.setValue("folder", os.path.dirname(self.path))
        self.update_title()
        self.statusBar().showMessage("Saved %s" % self.path, 8000)
        return True

    def export(self, kind):
        if not self.scene.blocks:
            self.statusBar().showMessage("Nothing to export yet.", 5000)
            return
        start = os.path.splitext(self.path)[0] if self.path else os.path.join(self.folder(), "setup")
        path, _ = QtWidgets.QFileDialog.getSaveFileName(self, "Export diagram", start + "." + kind,
                                                        "%s (*.%s)" % (kind.upper(), kind))
        if path:
            if not path.lower().endswith("." + kind):
                path += "." + kind
            self.export_to(path)

    def export_to(self, path):
        self.scene.commit()
        footer = ""
        if self.path:
            state = "changed since saving" if self.modified() else "saved " + self.saved_at.strftime("%Y-%m-%d %H:%M")
            folder, name = os.path.split(self.path)
            footer = "%s, %s" % (os.path.join(os.path.basename(folder), name), state)
        try:
            export(self.scene, path, footer)
        except OSError as e:
            self.error("Could not export to %s" % path, e)
            return
        self.statusBar().showMessage("Exported %s" % path, 8000)

    def closeEvent(self, event):
        if self.may_discard():
            event.accept()
        else:
            event.ignore()


REPORTED = set()


def show_exception(kind, value, trace):
    """Report a programming error instead of letting Qt close the window with unsaved work in it."""
    text = "".join(traceback.format_exception(kind, value, trace))
    if sys.stderr:
        sys.stderr.write(text)
    if text in REPORTED:                                       # an error while drawing comes back with every redraw
        return
    REPORTED.add(text)
    box = QtWidgets.QMessageBox(QtWidgets.QMessageBox.Warning, APP,
                                "Something went wrong. Your diagram is still open: save it under a new name.")
    box.setDetailedText(text)
    box.exec_()


def main():
    QtWidgets.QApplication.setAttribute(Qt.AA_EnableHighDpiScaling)
    QtWidgets.QApplication.setAttribute(Qt.AA_UseHighDpiPixmaps)
    app = QtWidgets.QApplication(sys.argv)
    sys.excepthook = show_exception
    window = Window(sys.argv[1] if len(sys.argv) > 1 else None)
    window.show()
    window.view.fit()
    code = app.exec_()
    del window                                                 # the window has to go before the application object
    return code


if __name__ == "__main__":
    sys.exit(main())
