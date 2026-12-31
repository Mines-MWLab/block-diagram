"""Small line symbols drawn on the blocks. Every symbol lives in a 36 x 24 box centred on (0, 0)."""
import math

from PyQt5 import QtCore, QtGui

P = QtCore.QPointF
W, H = 36, 24

# Symbols that point along the signal path: these turn with the block when it is rotated or flipped.
DIRECTIONAL = {"laser", "amp", "split", "wilkinson", "rdivider", "dcblock", "combine", "coupler", "tap", "isolator", "pd", "bpd", "mzm", "aom", "switch",
               "lens", "fiber", "mirror", "bs", "term", "tee", "balun", "diode", "antenna", "polarizer", "plates"}


def _line(p, *xy):
    p.drawPolyline(QtGui.QPolygonF([P(xy[i], xy[i + 1]) for i in range(0, len(xy), 2)]))


def _poly(p, *xy):
    p.drawPolygon(QtGui.QPolygonF([P(xy[i], xy[i + 1]) for i in range(0, len(xy), 2)]))


def _circle(p, x, y, r):
    p.drawEllipse(P(x, y), r, r)


def _dot(p, x, y, r=1.8):
    p.save()
    p.setBrush(p.pen().color())
    _circle(p, x, y, r)
    p.restore()


def _arrow(p, x0, y0, x1, y1, size=4.0):
    _line(p, x0, y0, x1, y1)
    a = math.atan2(y1 - y0, x1 - x0)
    _line(p, x1 - size * math.cos(a - 0.5), y1 - size * math.sin(a - 0.5), x1, y1,
          x1 - size * math.cos(a + 0.5), y1 - size * math.sin(a + 0.5))


def _curve(p, f, x0, x1, n=40):
    xs = [x0 + (x1 - x0) * i / n for i in range(n + 1)]
    p.drawPolyline(QtGui.QPolygonF([P(x, f(x)) for x in xs]))


def _text(p, text, px=13, x=0.0, y=0.0):
    font = QtGui.QFont("Segoe UI")
    font.setPixelSize(px)
    font.setBold(True)
    p.setFont(font)
    p.drawText(QtCore.QRectF(x - 20, y - 12, 40, 24), QtCore.Qt.AlignCenter, text)


def _frame(p):
    p.drawRoundedRect(QtCore.QRectF(-17, -11, 34, 22), 2, 2)


def _filter(p, y):
    _frame(p)
    _line(p, *y)


def laser(p):
    p.drawRect(QtCore.QRectF(-17, -6, 18, 12))
    _arrow(p, 1, 0, 17, 0)
    _line(p, 5, -8, 8, -4)
    _line(p, 5, 8, 8, 4)


def amp(p):
    _line(p, -17, 0, -9, 0)
    _poly(p, -9, -11, -9, 11, 10, 0)
    _line(p, 10, 0, 17, 0)


def atten(p):
    _line(p, -17, 0, -11, 0, -9, -6, -5, 6, -1, -6, 3, 6, 7, -6, 9, 0, 17, 0)


def vatten(p):
    atten(p)
    _arrow(p, -10, 11, 11, -11)


def split(p):
    _line(p, -17, 0, -5, 0)
    _line(p, 17, -8, 5, -8, -5, 0, 5, 8, 17, 8)


def wilkinson(p):
    _line(p, -17, 0, -10, 0)
    _line(p, 17, -9, -3, -9, -10, 0, -3, 9, 17, 9)
    _line(p, 8, -9, 8, -6, 11, -5, 5, -3, 11, -1, 5, 1, 11, 3, 5, 5, 8, 6, 8, 9)


def rdivider(p):
    """Three resistors that meet in a star."""
    _line(p, -17, 0, -15, 0, -14, -3, -12, 3, -10, -3, -8, 3, -7, 0, -1, 0)
    _line(p, 17, -8, 14, -8, 13, -11, 11, -5, 9, -11, 7, -5, 6, -8, -1, -8, -1, 8, 6, 8, 7, 5, 9, 11, 11, 5, 13, 11, 14, 8, 17, 8)


def combine(p):
    _line(p, 17, 0, 5, 0)
    _line(p, -17, -8, -5, -8, 5, 0, -5, 8, -17, 8)


def coupler(p):
    _line(p, -17, -9, -10, -9, -4, -2, 4, -2, 10, -9, 17, -9)
    _line(p, -17, 9, -10, 9, -4, 2, 4, 2, 10, 9, 17, 9)


def tap(p):
    _line(p, -17, -5, 17, -5)
    path = QtGui.QPainterPath(P(-8, -2))
    path.cubicTo(P(0, -2), P(5, 0), P(5, 10))
    p.drawPath(path)
    _line(p, 2, 6, 5, 10, 8, 6)


def polctrl(p):
    for x in (-11, 0, 11):
        p.drawEllipse(P(x, -2), 4.5, 8)
    _line(p, -17, 8, 17, 8)


def polarizer(p):
    _line(p, -17, 0, 17, 0)
    p.drawEllipse(P(0, 0), 4, 11)
    _arrow(p, 0, 7, 0, -8, 3)


def bs(p):
    p.drawRect(QtCore.QRectF(-8, -8, 16, 16))
    _line(p, -8, -8, 8, 8)
    _line(p, -17, 0, -8, 0)
    _line(p, 8, 0, 17, 0)
    _line(p, 0, 8, 0, 12)


def isolator(p):
    _line(p, -17, 0, -9, 0)
    _poly(p, -9, -9, -9, 9, 7, 0)
    _line(p, 7, -9, 7, 9)
    _line(p, 7, 0, 17, 0)


def circulator(p):
    _circle(p, 0, 0, 11)
    p.drawArc(QtCore.QRectF(-6, -6, 12, 12), -40 * 16, 260 * 16)
    _line(p, 1, 1.5, 4.6, 3.9, 7.5, 0.5)


def lpf(p):
    _filter(p, (-13, -5, 1, -5, 8, 8, 13, 8))


def hpf(p):
    _filter(p, (-13, 8, -8, 8, -1, -5, 13, -5))


def bpf(p):
    _filter(p, (-13, 8, -8, 8, -4, -5, 4, -5, 8, 8, 13, 8))


def notch(p):
    _filter(p, (-13, -5, -5, -5, 0, 8, 5, -5, 13, -5))


def cavity(p):
    p.drawArc(QtCore.QRectF(-13, -14, 12, 28), 110 * 16, 140 * 16)
    p.drawArc(QtCore.QRectF(1, -14, 12, 28), -70 * 16, 140 * 16)
    _line(p, -10, 0, 10, 0)


def ring(p):
    _line(p, -17, 10, 17, 10)
    _circle(p, 0, -2, 9)


def spool(p):
    for x in (-5, 0, 5):
        _circle(p, x, -2, 8)
    _line(p, -17, 6, 17, 6)


def switch(p):
    _line(p, -17, 0, -8, 0)
    _dot(p, -8, 0)
    _line(p, -8, 0, 7, -7)
    _dot(p, 8, -8)
    _dot(p, 8, 8)
    _line(p, 8, -8, 17, -8)
    _line(p, 8, 8, 17, 8)


def lens(p):
    p.drawEllipse(P(0, 0), 4, 11)
    _line(p, -17, -7, 0, -7, 16, 0, 0, 7, -17, 7)


def fiber(p):
    _line(p, -17, -4, -6, -4, 4, 0, -6, 4, -17, 4)
    _line(p, -17, 0, 4, 0)
    p.drawRect(QtCore.QRectF(8, -9, 9, 18))


def mirror(p):
    _line(p, -10, -10, 10, 10)
    _line(p, -17, 0, 0, 0)
    _arrow(p, 0, 0, 0, 12)
    for d in (-6, -1, 4, 9):
        _line(p, d, d, d + 4, d - 2)


def meter(p):
    p.drawArc(QtCore.QRectF(-13, -9, 26, 26), 20 * 16, 140 * 16)
    _arrow(p, 0, 9, 7, -5)
    _line(p, -13, 9, 13, 9)


def spectrum(p):
    _frame(p)
    _line(p, -14, 7, -8, 6, -5, 7, -2, 5, 0, -8, 2, 5, 5, 7, 8, 1, 10, 7, 14, 6)


def scope(p):
    _frame(p)
    _curve(p, lambda x: -6 * math.sin(x * math.pi / 7), -14, 14)


def term(p):
    _line(p, -17, 0, -8, 0)
    p.drawRect(QtCore.QRectF(-8, -5, 16, 10))
    _line(p, 8, 0, 14, 0)
    for i, h in enumerate((7, 4.5, 2)):
        _line(p, 14 + 1.5 * i, -h, 14 + 1.5 * i, h)


def pd(p):
    _line(p, -3, 0, 17, 0)
    _poly(p, 8, -7, 8, 7, -3, 0)
    _line(p, -3, -7, -3, 7)
    _arrow(p, -17, -8, -7, -3, 3.5)
    _arrow(p, -17, -1, -7, 4, 3.5)


def bpd(p):
    for y in (-6, 6):
        _poly(p, -4, y - 5, -4, y + 5, 4, y)
        _line(p, 4, y - 5, 4, y + 5)
        _arrow(p, -16, y, -6, y, 3)
    _line(p, 4, -6, 10, -6, 10, 6, 4, 6)
    _line(p, 10, 0, 17, 0)


def phase(p):
    _circle(p, 0, 0, 11)
    _text(p, "φ", 15, 0, -1)


def vphase(p):
    phase(p)
    _arrow(p, -13, 13, 13, -13)


def mzm(p):
    _line(p, -17, 0, -11, 0, -6, -6, 6, -6, 11, 0, 17, 0)
    _line(p, -11, 0, -6, 6, 6, 6, 11, 0)
    _line(p, -5, -10, 5, -10)
    _line(p, -5, 10, 5, 10)


def aom(p):
    p.drawRect(QtCore.QRectF(-6, -9, 12, 18))
    for y in (-5, 0, 5):
        _line(p, -6, y, 6, y)
    _line(p, -17, 4, -6, 4)
    _arrow(p, 6, 2, 17, -8)


def sine(p):
    _circle(p, 0, 0, 11)
    _curve(p, lambda x: -5 * math.sin(x * math.pi / 7), -7, 7)


def square(p):
    _line(p, -15, 7, -10, 7, -10, -7, -2, -7, -2, 7, 6, 7, 6, -7, 14, -7, 14, 7)


def mixer(p):
    _circle(p, 0, 0, 11)
    _line(p, -7.8, -7.8, 7.8, 7.8)
    _line(p, -7.8, 7.8, 7.8, -7.8)


def times(p):
    _frame(p)
    _text(p, "×N")


def divide(p):
    _frame(p)
    _text(p, "÷N")


def tee(p):
    _line(p, -17, -5, -5, -5)
    _line(p, -5, -10, -5, 0)
    _line(p, -1, -10, -1, 0)
    _line(p, -1, -5, 17, -5)
    _line(p, 7, -5, 7, 0)
    _curve(p, lambda x: 0, 7, 7, 1)
    for y in (2, 6):
        p.drawArc(QtCore.QRectF(5, y - 2, 4, 4), -90 * 16, 180 * 16)
    _line(p, 7, 8, 7, 12)


def dcblock(p):
    _line(p, -17, 0, -3, 0)
    _line(p, -3, -11, -3, 11)
    _line(p, 3, -11, 3, 11)
    _line(p, 3, 0, 17, 0)


def cap(p):
    _line(p, -17, 0, -3, 0)
    _line(p, -3, -9, -3, 9)
    _line(p, 3, -9, 3, 9)
    _line(p, 3, 0, 17, 0)


def limiter(p):
    _frame(p)
    _line(p, -13, 6, -5, 6, 5, -6, 13, -6)


def balun(p):
    for y in (-7, -2, 3, 8):
        p.drawArc(QtCore.QRectF(-8, y - 3, 6, 5), -90 * 16, 180 * 16)
        p.drawArc(QtCore.QRectF(3, y - 3, 6, 5), 90 * 16, 180 * 16)
    _line(p, 0.5, -10, 0.5, 10)
    _line(p, -17, -10, -5, -10)
    _line(p, 6, -10, 17, -10)
    _line(p, 6, 10, 17, 10)


def diode(p):
    _line(p, -17, 0, -6, 0)
    _poly(p, -6, -8, -6, 8, 6, 0)
    _line(p, 6, -8, 6, 8)
    _line(p, 6, 0, 17, 0)


def plates(p):
    _line(p, -12, -9, 12, -9)
    _line(p, -12, 9, 12, 9)
    for x in (-7, 0, 7):
        _arrow(p, x, -6, x, 6, 3)


def antenna(p):
    _line(p, -17, 8, 0, 8, 0, -10)
    _line(p, -9, -10, 0, 0, 9, -10, -9, -10)


def supply(p):
    _frame(p)
    _line(p, -12, -3, -2, -3)
    _line(p, -12, 2, -9, 2)
    _line(p, -6, 2, -2, 2)
    _text(p, "V", 13, 7, 0)


def box(p):
    _frame(p)
    for x, y in ((-9, 3), (0, -3), (9, 1)):
        _line(p, x, -7, x, 7)
        _dot(p, x, y, 2.4)


def counter(p):
    _frame(p)
    _text(p, "Hz", 12)


def probe(p):
    _line(p, -17, -6, -6, -6, 4, 2)
    for y in (-3, 2, 7):
        _line(p, 4, y, 13, y)
    _line(p, 4, -3, 4, 7)


def pid(p):
    _frame(p)
    _text(p, "PID", 12)


def temp(p):
    _line(p, -2.5, 3, -2.5, -9, 2.5, -9, 2.5, 3)
    _circle(p, 0, 7, 4.5)
    _dot(p, 0, 7, 2.4)
    _line(p, 0, 7, 0, -4)


def sum(p):
    _circle(p, 0, 0, 11)
    _line(p, -6, 0, 6, 0)
    _line(p, 0, -6, 0, 6)


def computer(p):
    p.drawRect(QtCore.QRectF(-12, -11, 24, 15))
    _line(p, 0, 4, 0, 9)
    _line(p, -8, 10, 8, 10)


# Every function above without a leading underscore is a symbol.
GLYPHS = {name: f for name, f in list(globals().items()) if callable(f) and not name.startswith("_") and name != "P"}


def draw(painter, name, colour, width=1.5):
    """Draw symbol `name` centred on the painter's origin."""
    if name not in GLYPHS:
        return
    painter.save()
    pen = QtGui.QPen(QtGui.QColor(colour), width)
    pen.setJoinStyle(QtCore.Qt.RoundJoin)
    pen.setCapStyle(QtCore.Qt.RoundCap)
    painter.setPen(pen)
    painter.setBrush(QtCore.Qt.NoBrush)
    GLYPHS[name](painter)
    painter.restore()
