"""Component library of the block diagram editor.

To add a component, add one line to LIBRARY:

    ("Name shown on the block", "symbol", "ports")

ports is a ';' separated list, each entry "name signal side direction":
    name       text printed at the port, '-' for none
    signal     opt | rf | dc | any
    side       L | R | T | B          (left, right, top, bottom)
    direction  in | out | io

Saved diagrams carry their own copy of every block, so changing this file never alters an old diagram.
"""

# Families: key -> (label, fill, outline). "eo" blocks are drawn half optical, half RF.
DOMAINS = {
    "optical": ("Optical", "#FDE9E4", "#C0392B"),
    "rf": ("RF", "#E3EEFA", "#1F5FA8"),
    "eo": ("Optical + RF", "#F1E8F7", "#7A3E9D"),
    "control": ("Control / DC", "#EAF2E1", "#557A2B"),
    "generic": ("Generic", "#F3F3F3", "#555555"),
}

# Shape used for a new block of each family.
DOMAIN_SHAPE = {"optical": "rounded", "rf": "rect", "eo": "rounded", "control": "rect", "generic": "rect"}

SHAPES = {
    "rect": "Rectangle",
    "rounded": "Rounded rectangle",
    "ellipse": "Circle / ellipse",
    "triangle": "Triangle",
    "diamond": "Diamond",
    "hexagon": "Hexagon",
    "parallelogram": "Parallelogram",
    "cylinder": "Cylinder",
    "text": "Text only (no outline)",
    "frame": "Frame around other blocks",
}

PORT_KINDS = {"opt": "Optical", "rf": "RF", "dc": "Control / DC", "any": "Any"}
SIDES = {"L": "Left", "R": "Right", "T": "Top", "B": "Bottom"}
DIRECTIONS = {"in": "In", "out": "Out", "io": "In / out"}

# Connections: key -> (label, colour, line style)
WIRE_KINDS = {
    "fiber": ("Optical fiber", "#C0392B", "solid"),
    "beam": ("Free-space beam", "#C0392B", "dash"),
    "rf": ("RF coax", "#1F5FA8", "solid"),
    "dc": ("Control / DC", "#557A2B", "solid"),
    "any": ("Other", "#555555", "solid"),
}

_THRU_OPT = "- opt L in; - opt R out"
_THRU_RF = "- rf L in; - rf R out"

LIBRARY = {
    "optical": [
        ("Laser", "laser", "- opt R out; drive dc L in; mod dc B in"),
        ("Optical amplifier (EDFA)", "amp", _THRU_OPT),
        ("Optical attenuator", "atten", _THRU_OPT),
        ("Variable optical attenuator", "vatten", _THRU_OPT + "; V dc B in"),
        ("Optical splitter 1x2", "split", "- opt L in; - opt R out; - opt R out"),
        ("Optical combiner 2x1", "combine", "- opt L in; - opt L in; - opt R out"),
        ("Optical coupler 2x2", "coupler", "- opt L in; - opt L in; - opt R out; - opt R out"),
        ("Optical tap", "tap", _THRU_OPT + "; tap opt B out"),
        ("Polarization controller", "polctrl", _THRU_OPT),
        ("Polarizer", "polarizer", _THRU_OPT),
        ("Polarization beam splitter", "bs", "- opt L in; p opt R out; s opt B out"),
        ("Optical isolator", "isolator", _THRU_OPT),
        ("Optical circulator", "circulator", "1 opt L io; 2 opt R io; 3 opt B io"),
        ("Optical filter", "bpf", _THRU_OPT),
        ("WDM", "split", "- opt L io; - opt R io; - opt R io"),
        ("Fabry-Perot / reference cavity", "cavity", _THRU_OPT + "; piezo dc B in"),
        ("Ring resonator", "ring", _THRU_OPT),
        ("Fiber spool / delay", "spool", _THRU_OPT),
        ("Optical switch", "switch", "- opt L in; - opt R out; - opt R out"),
        ("Lensed fiber / fiber array", "fiber", _THRU_OPT),
        ("Collimator / fiber coupler", "lens", _THRU_OPT),
        ("Lens", "lens", _THRU_OPT),
        ("Mirror", "mirror", "- opt L in; - opt B out"),
        ("Free-space beam splitter", "bs", "- opt L in; - opt R out; - opt B out"),
        ("Optical power meter", "meter", "- opt L in"),
        ("Optical spectrum analyzer", "spectrum", "- opt L in"),
        ("Wavemeter", "meter", "- opt L in"),
        ("Beam dump / fiber termination", "term", "- opt L in"),
    ],
    "eo": [
        ("Photodetector", "pd", "- opt L in; RF rf R out; DC dc B out"),
        ("Balanced photodetector", "bpd", "+ opt L in; − opt L in; RF rf R out"),
        ("Phase modulator (EOM)", "phase", _THRU_OPT + "; RF rf B in"),
        ("Intensity modulator (MZM)", "mzm", _THRU_OPT + "; RF rf B in; bias dc B in"),
        ("Acousto-optic modulator", "aom", _THRU_OPT + "; RF rf B in"),
        ("Device under test (PIC)", "ring", _THRU_OPT + "; RF rf T in"),
    ],
    "rf": [
        ("Local oscillator", "sine", "- rf R out"),
        ("Signal generator", "sine", "- rf R out; ref rf L in"),
        ("Signal generator, 2 channels", "sine", "A rf R out; B rf R out; ref rf L in"),
        ("Function / arbitrary generator", "square", "CH1 rf R out; CH2 rf R out"),
        ("VCO", "sine", "tune dc L in; - rf R out"),
        ("Reference clock (10 MHz)", "square", "- rf R out"),
        ("RF amplifier", "amp", _THRU_RF),
        ("Low noise amplifier (LNA)", "amp", _THRU_RF),
        ("RF attenuator", "atten", _THRU_RF),
        ("Variable RF attenuator", "vatten", _THRU_RF + "; ctrl dc B in"),
        ("RF splitter", "split", "- rf L in; - rf R out; - rf R out"),
        ("Wilkinson divider", "wilkinson", "- rf L in; - rf R out; - rf R out"),
        ("Resistive RF divider", "rdivider", "- rf L in; - rf R out; - rf R out"),
        ("RF combiner", "combine", "- rf L in; - rf L in; - rf R out"),
        ("Directional coupler", "tap", _THRU_RF + "; cpl rf B out"),
        ("RF circulator", "circulator", "1 rf L io; 2 rf R io; 3 rf B io"),
        ("RF isolator", "isolator", _THRU_RF),
        ("Mixer", "mixer", "RF rf L in; LO rf B in; IF rf R out"),
        ("IQ mixer", "mixer", "RF rf L in; LO rf B in; I rf R out; Q rf R out"),
        ("RF phase shifter", "phase", _THRU_RF),
        ("Variable RF phase shifter", "vphase", _THRU_RF + "; ctrl dc B in"),
        ("Low-pass filter", "lpf", _THRU_RF),
        ("High-pass filter", "hpf", _THRU_RF),
        ("Band-pass filter", "bpf", _THRU_RF),
        ("Notch filter", "notch", _THRU_RF),
        ("Frequency multiplier", "times", _THRU_RF),
        ("Frequency divider", "divide", _THRU_RF),
        ("Bias tee", "tee", "RF rf L in; DC dc B in; RF+DC rf R out"),
        ("DC block", "cap", _THRU_RF),
        ("DC block (symbol only)", "dcblock", _THRU_RF),
        ("Limiter", "limiter", _THRU_RF),
        ("Balun / transformer", "balun", "- rf L in; + rf R out; − rf R out"),
        ("RF switch", "switch", "- rf L in; - rf R out; - rf R out"),
        ("RF delay line", "spool", _THRU_RF),
        ("50 ohm termination", "term", "- rf L in"),
        ("TEM cell / field plates", "plates", _THRU_RF),
        ("RF probe", "probe", _THRU_RF),
        ("Antenna", "antenna", "- rf L io"),
        ("RF spectrum analyzer", "spectrum", "- rf L in"),
        ("Network analyzer (VNA)", "spectrum", "P1 rf L io; P2 rf R io"),
        ("Oscilloscope", "scope", "CH1 rf L in; CH2 rf L in; CH3 rf L in; CH4 rf L in"),
        ("Lock-in amplifier", "meter", "in rf L in; ref rf L in; out dc R out"),
        ("RF power meter", "meter", "- rf L in"),
        ("RF power detector", "diode", "- rf L in; - dc R out"),
        ("Frequency counter", "counter", "- rf L in"),
    ],
    "control": [
        ("DC power supply", "supply", "CH1 dc R out; CH2 dc R out"),
        ("Laser controller", "box", "in dc L in; - dc R out"),
        ("PID servo / lock box", "pid", "err dc L in; fast dc R out; slow dc R out"),
        ("FPGA / Red Pitaya", "pid", "IN1 rf L in; IN2 rf L in; OUT1 rf R out; OUT2 rf R out"),
        ("Temperature controller", "temp", "sens dc L in; TEC dc R out"),
        ("TEC / heater and sensor", "temp", "TEC dc L in; sens dc R out"),
        ("Piezo driver / HV amplifier", "amp", "- dc L in; - dc R out"),
        ("Summing junction", "sum", "- dc L in; - dc B in; - dc R out"),
        ("Bias voltage source", "supply", "- dc R out"),
        ("Multimeter", "meter", "- dc L in"),
        ("DAQ", "square", "AI dc L in; AO dc R out"),
        ("Computer", "computer", "- dc L io"),
    ],
    "generic": [
        ("Generic block", "", "- any L in; - any R out"),
        ("Generic optical block", "", _THRU_OPT),
        ("Generic RF block", "", _THRU_RF),
        ("Generic optical + RF block", "", "- opt L in; - rf R out"),
        ("Generic control block", "", "- dc L in; - dc R out"),
        ("Text label", "", ""),
        ("Frame", "", ""),
    ],
}

GENERIC_DOMAIN = {
    "Generic optical block": "optical",
    "Generic RF block": "rf",
    "Generic optical + RF block": "eo",
    "Generic control block": "control",
}


def parse_ports(text):
    ports = []
    for n, entry in enumerate(e for e in text.split(";") if e.strip()):
        name, kind, side, direction = entry.split()
        if kind not in PORT_KINDS or side not in SIDES or direction not in DIRECTIONS:
            raise ValueError("bad port definition: %r" % entry)
        ports.append({"id": "p%d" % (n + 1), "name": "" if name == "-" else name,
                      "kind": kind, "side": side, "dir": direction})
    return ports


def new_block(family, name):
    """Plain dict describing a fresh block of the library (no id and no position yet)."""
    glyph, ports = next((g, p) for n, g, p in LIBRARY[family] if n == name)
    domain = GENERIC_DOMAIN.get(name, family)
    block = {"type": name, "title": name, "note": "", "show_note": True, "domain": domain,
             "shape": DOMAIN_SHAPE[domain], "glyph": glyph, "x": 0, "y": 0, "w": 120, "h": 60,
             "angle": 0, "mirror": False, "ports": parse_ports(ports)}
    if any(q["name"] and q["side"] in "LR" for q in block["ports"]):
        block["w"] = 160                                       # room for the port names beside the title
    if name == "Text label":
        block.update(title="Text", shape="text", w=160, h=20)
    elif name == "Frame":
        block.update(title="Group name", shape="frame", w=400, h=240)
    return block
