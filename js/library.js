// Made by tools/build_library.py from desktop/ and examples/. Do not edit by hand.
"use strict";
const DOMAINS = {
 "optical": [
  "Optical",
  "#FDE9E4",
  "#C0392B"
 ],
 "rf": [
  "RF",
  "#E3EEFA",
  "#1F5FA8"
 ],
 "eo": [
  "Optical + RF",
  "#F1E8F7",
  "#7A3E9D"
 ],
 "control": [
  "Control / DC",
  "#EAF2E1",
  "#557A2B"
 ],
 "generic": [
  "Generic",
  "#F3F3F3",
  "#555555"
 ]
};
const DOMAIN_SHAPE = {
 "optical": "rounded",
 "rf": "rect",
 "eo": "rounded",
 "control": "rect",
 "generic": "rect"
};
const SHAPES = {
 "rect": "Rectangle",
 "rounded": "Rounded rectangle",
 "ellipse": "Circle / ellipse",
 "triangle": "Triangle",
 "diamond": "Diamond",
 "hexagon": "Hexagon",
 "parallelogram": "Parallelogram",
 "cylinder": "Cylinder",
 "text": "Text only (no outline)",
 "frame": "Frame around other blocks"
};
const PORT_KINDS = {
 "opt": "Optical",
 "rf": "RF",
 "dc": "Control / DC",
 "any": "Any"
};
const SIDES = {
 "L": "Left",
 "R": "Right",
 "T": "Top",
 "B": "Bottom"
};
const DIRECTIONS = {
 "in": "In",
 "out": "Out",
 "io": "In / out"
};
const WIRE_KINDS = {
 "fiber": [
  "Optical fiber",
  "#C0392B",
  "solid"
 ],
 "beam": [
  "Free-space beam",
  "#C0392B",
  "dash"
 ],
 "rf": [
  "RF coax",
  "#1F5FA8",
  "solid"
 ],
 "dc": [
  "Control / DC",
  "#557A2B",
  "solid"
 ],
 "any": [
  "Other",
  "#555555",
  "solid"
 ]
};
const LIBRARY = {
 "optical": [
  [
   "Laser",
   "laser",
   "- opt R out; drive dc L in; mod dc B in"
  ],
  [
   "Optical amplifier (EDFA)",
   "amp",
   "- opt L in; - opt R out"
  ],
  [
   "Optical attenuator",
   "atten",
   "- opt L in; - opt R out"
  ],
  [
   "Variable optical attenuator",
   "vatten",
   "- opt L in; - opt R out; V dc B in"
  ],
  [
   "Optical splitter 1x2",
   "split",
   "- opt L in; - opt R out; - opt R out"
  ],
  [
   "Optical combiner 2x1",
   "combine",
   "- opt L in; - opt L in; - opt R out"
  ],
  [
   "Optical coupler 2x2",
   "coupler",
   "- opt L in; - opt L in; - opt R out; - opt R out"
  ],
  [
   "Optical tap",
   "tap",
   "- opt L in; - opt R out; tap opt B out"
  ],
  [
   "Polarization controller",
   "polctrl",
   "- opt L in; - opt R out"
  ],
  [
   "Polarizer",
   "polarizer",
   "- opt L in; - opt R out"
  ],
  [
   "Polarization beam splitter",
   "bs",
   "- opt L in; p opt R out; s opt B out"
  ],
  [
   "Optical isolator",
   "isolator",
   "- opt L in; - opt R out"
  ],
  [
   "Optical circulator",
   "circulator",
   "1 opt L io; 2 opt R io; 3 opt B io"
  ],
  [
   "Optical filter",
   "bpf",
   "- opt L in; - opt R out"
  ],
  [
   "WDM",
   "split",
   "- opt L io; - opt R io; - opt R io"
  ],
  [
   "Fabry-Perot / reference cavity",
   "cavity",
   "- opt L in; - opt R out; piezo dc B in"
  ],
  [
   "Ring resonator",
   "ring",
   "- opt L in; - opt R out"
  ],
  [
   "Fiber spool / delay",
   "spool",
   "- opt L in; - opt R out"
  ],
  [
   "Optical switch",
   "switch",
   "- opt L in; - opt R out; - opt R out"
  ],
  [
   "Lensed fiber / fiber array",
   "fiber",
   "- opt L in; - opt R out"
  ],
  [
   "Collimator / fiber coupler",
   "lens",
   "- opt L in; - opt R out"
  ],
  [
   "Lens",
   "lens",
   "- opt L in; - opt R out"
  ],
  [
   "Mirror",
   "mirror",
   "- opt L in; - opt B out"
  ],
  [
   "Free-space beam splitter",
   "bs",
   "- opt L in; - opt R out; - opt B out"
  ],
  [
   "Optical power meter",
   "meter",
   "- opt L in"
  ],
  [
   "Optical spectrum analyzer",
   "spectrum",
   "- opt L in"
  ],
  [
   "Wavemeter",
   "meter",
   "- opt L in"
  ],
  [
   "Beam dump / fiber termination",
   "term",
   "- opt L in"
  ]
 ],
 "eo": [
  [
   "Photodetector",
   "pd",
   "- opt L in; RF rf R out; DC dc B out"
  ],
  [
   "Balanced photodetector",
   "bpd",
   "+ opt L in; − opt L in; RF rf R out"
  ],
  [
   "Phase modulator (EOM)",
   "phase",
   "- opt L in; - opt R out; RF rf B in"
  ],
  [
   "Intensity modulator (MZM)",
   "mzm",
   "- opt L in; - opt R out; RF rf B in; bias dc B in"
  ],
  [
   "Acousto-optic modulator",
   "aom",
   "- opt L in; - opt R out; RF rf B in"
  ],
  [
   "Device under test (PIC)",
   "ring",
   "- opt L in; - opt R out; RF rf T in"
  ]
 ],
 "rf": [
  [
   "Local oscillator",
   "sine",
   "- rf R out"
  ],
  [
   "Signal generator",
   "sine",
   "- rf R out; ref rf L in"
  ],
  [
   "Signal generator, 2 channels",
   "sine",
   "A rf R out; B rf R out; ref rf L in"
  ],
  [
   "Function / arbitrary generator",
   "square",
   "CH1 rf R out; CH2 rf R out"
  ],
  [
   "VCO",
   "sine",
   "tune dc L in; - rf R out"
  ],
  [
   "Reference clock (10 MHz)",
   "square",
   "- rf R out"
  ],
  [
   "RF amplifier",
   "amp",
   "- rf L in; - rf R out"
  ],
  [
   "Low noise amplifier (LNA)",
   "amp",
   "- rf L in; - rf R out"
  ],
  [
   "RF attenuator",
   "atten",
   "- rf L in; - rf R out"
  ],
  [
   "Variable RF attenuator",
   "vatten",
   "- rf L in; - rf R out; ctrl dc B in"
  ],
  [
   "RF splitter",
   "split",
   "- rf L in; - rf R out; - rf R out"
  ],
  [
   "Wilkinson divider",
   "wilkinson",
   "- rf L in; - rf R out; - rf R out"
  ],
  [
   "Resistive RF divider",
   "rdivider",
   "- rf L in; - rf R out; - rf R out"
  ],
  [
   "RF combiner",
   "combine",
   "- rf L in; - rf L in; - rf R out"
  ],
  [
   "Directional coupler",
   "tap",
   "- rf L in; - rf R out; cpl rf B out"
  ],
  [
   "RF circulator",
   "circulator",
   "1 rf L io; 2 rf R io; 3 rf B io"
  ],
  [
   "RF isolator",
   "isolator",
   "- rf L in; - rf R out"
  ],
  [
   "Mixer",
   "mixer",
   "RF rf L in; LO rf B in; IF rf R out"
  ],
  [
   "IQ mixer",
   "mixer",
   "RF rf L in; LO rf B in; I rf R out; Q rf R out"
  ],
  [
   "RF phase shifter",
   "phase",
   "- rf L in; - rf R out"
  ],
  [
   "Variable RF phase shifter",
   "vphase",
   "- rf L in; - rf R out; ctrl dc B in"
  ],
  [
   "Low-pass filter",
   "lpf",
   "- rf L in; - rf R out"
  ],
  [
   "High-pass filter",
   "hpf",
   "- rf L in; - rf R out"
  ],
  [
   "Band-pass filter",
   "bpf",
   "- rf L in; - rf R out"
  ],
  [
   "Notch filter",
   "notch",
   "- rf L in; - rf R out"
  ],
  [
   "Frequency multiplier",
   "times",
   "- rf L in; - rf R out"
  ],
  [
   "Frequency divider",
   "divide",
   "- rf L in; - rf R out"
  ],
  [
   "Bias tee",
   "tee",
   "RF rf L in; DC dc B in; RF+DC rf R out"
  ],
  [
   "DC block",
   "cap",
   "- rf L in; - rf R out"
  ],
  [
   "DC block (symbol only)",
   "dcblock",
   "- rf L in; - rf R out"
  ],
  [
   "Limiter",
   "limiter",
   "- rf L in; - rf R out"
  ],
  [
   "Balun / transformer",
   "balun",
   "- rf L in; + rf R out; − rf R out"
  ],
  [
   "RF switch",
   "switch",
   "- rf L in; - rf R out; - rf R out"
  ],
  [
   "RF delay line",
   "spool",
   "- rf L in; - rf R out"
  ],
  [
   "50 ohm termination",
   "term",
   "- rf L in"
  ],
  [
   "TEM cell / field plates",
   "plates",
   "- rf L in; - rf R out"
  ],
  [
   "RF probe",
   "probe",
   "- rf L in; - rf R out"
  ],
  [
   "Antenna",
   "antenna",
   "- rf L io"
  ],
  [
   "RF spectrum analyzer",
   "spectrum",
   "- rf L in"
  ],
  [
   "Network analyzer (VNA)",
   "spectrum",
   "P1 rf L io; P2 rf R io"
  ],
  [
   "Oscilloscope",
   "scope",
   "CH1 rf L in; CH2 rf L in; CH3 rf L in; CH4 rf L in"
  ],
  [
   "Lock-in amplifier",
   "meter",
   "in rf L in; ref rf L in; out dc R out"
  ],
  [
   "RF power meter",
   "meter",
   "- rf L in"
  ],
  [
   "RF power detector",
   "diode",
   "- rf L in; - dc R out"
  ],
  [
   "Frequency counter",
   "counter",
   "- rf L in"
  ]
 ],
 "control": [
  [
   "DC power supply",
   "supply",
   "CH1 dc R out; CH2 dc R out"
  ],
  [
   "Laser controller",
   "box",
   "in dc L in; - dc R out"
  ],
  [
   "PID servo / lock box",
   "pid",
   "err dc L in; fast dc R out; slow dc R out"
  ],
  [
   "FPGA / Red Pitaya",
   "pid",
   "IN1 rf L in; IN2 rf L in; OUT1 rf R out; OUT2 rf R out"
  ],
  [
   "Temperature controller",
   "temp",
   "sens dc L in; TEC dc R out"
  ],
  [
   "TEC / heater and sensor",
   "temp",
   "TEC dc L in; sens dc R out"
  ],
  [
   "Piezo driver / HV amplifier",
   "amp",
   "- dc L in; - dc R out"
  ],
  [
   "Summing junction",
   "sum",
   "- dc L in; - dc B in; - dc R out"
  ],
  [
   "Bias voltage source",
   "supply",
   "- dc R out"
  ],
  [
   "Multimeter",
   "meter",
   "- dc L in"
  ],
  [
   "DAQ",
   "square",
   "AI dc L in; AO dc R out"
  ],
  [
   "Computer",
   "computer",
   "- dc L io"
  ]
 ],
 "generic": [
  [
   "Generic block",
   "",
   "- any L in; - any R out"
  ],
  [
   "Generic optical block",
   "",
   "- opt L in; - opt R out"
  ],
  [
   "Generic RF block",
   "",
   "- rf L in; - rf R out"
  ],
  [
   "Generic optical + RF block",
   "",
   "- opt L in; - rf R out"
  ],
  [
   "Generic control block",
   "",
   "- dc L in; - dc R out"
  ],
  [
   "Text label",
   "",
   ""
  ],
  [
   "Frame",
   "",
   ""
  ]
 ]
};
const GENERIC_DOMAIN = {
 "Generic optical block": "optical",
 "Generic RF block": "rf",
 "Generic optical + RF block": "eo",
 "Generic control block": "control"
};
const GLYPH_H = 24;
const DIRECTIONAL = new Set(["amp", "antenna", "aom", "balun", "bpd", "bs", "combine", "coupler", "dcblock", "diode", "fiber", "isolator", "laser", "lens", "mirror", "mzm", "pd", "plates", "polarizer", "rdivider", "split", "switch", "tap", "tee", "term", "wilkinson"]);
const GLYPHS = {
 "amp": "<polyline points=\"-17,0 -9,0\"/><polygon points=\"-9,-11 -9,11 10,0\"/><polyline points=\"10,0 17,0\"/>",
 "antenna": "<polyline points=\"-17,8 0,8 0,-10\"/><polyline points=\"-9,-10 0,0 9,-10 -9,-10\"/>",
 "aom": "<rect x=\"-6\" y=\"-9\" width=\"12\" height=\"18\"/><polyline points=\"-6,-5 6,-5\"/><polyline points=\"-6,0 6,0\"/><polyline points=\"-6,5 6,5\"/><polyline points=\"-17,4 -6,4\"/><polyline points=\"6,2 17,-8\"/><polyline points=\"15.69,-4.22 17,-8 13.11,-7.06\"/>",
 "atten": "<polyline points=\"-17,0 -11,0 -9,-6 -5,6 -1,-6 3,6 7,-6 9,0 17,0\"/>",
 "balun": "<path d=\"M-5 -5 A3 2.5 0 0 0 -5 -10\"/><path d=\"M6 -10 A3 2.5 0 0 0 6 -5\"/><path d=\"M-5 0 A3 2.5 0 0 0 -5 -5\"/><path d=\"M6 -5 A3 2.5 0 0 0 6 0\"/><path d=\"M-5 5 A3 2.5 0 0 0 -5 0\"/><path d=\"M6 0 A3 2.5 0 0 0 6 5\"/><path d=\"M-5 10 A3 2.5 0 0 0 -5 5\"/><path d=\"M6 5 A3 2.5 0 0 0 6 10\"/><polyline points=\"0.5,-10 0.5,10\"/><polyline points=\"-17,-10 -5,-10\"/><polyline points=\"6,-10 17,-10\"/><polyline points=\"6,10 17,10\"/>",
 "box": "<rect x=\"-17\" y=\"-11\" width=\"34\" height=\"22\" rx=\"2\" ry=\"2\"/><polyline points=\"-9,-7 -9,7\"/><ellipse cx=\"-9\" cy=\"3\" rx=\"2.4\" ry=\"2.4\" fill=\"currentColor\"/><polyline points=\"0,-7 0,7\"/><ellipse cx=\"0\" cy=\"-3\" rx=\"2.4\" ry=\"2.4\" fill=\"currentColor\"/><polyline points=\"9,-7 9,7\"/><ellipse cx=\"9\" cy=\"1\" rx=\"2.4\" ry=\"2.4\" fill=\"currentColor\"/>",
 "bpd": "<polygon points=\"-4,-11 -4,-1 4,-6\"/><polyline points=\"4,-11 4,-1\"/><polyline points=\"-16,-6 -6,-6\"/><polyline points=\"-8.63,-4.56 -6,-6 -8.63,-7.44\"/><polygon points=\"-4,1 -4,11 4,6\"/><polyline points=\"4,1 4,11\"/><polyline points=\"-16,6 -6,6\"/><polyline points=\"-8.63,7.44 -6,6 -8.63,4.56\"/><polyline points=\"4,-6 10,-6 10,6 4,6\"/><polyline points=\"10,0 17,0\"/>",
 "bpf": "<rect x=\"-17\" y=\"-11\" width=\"34\" height=\"22\" rx=\"2\" ry=\"2\"/><polyline points=\"-13,8 -8,8 -4,-5 4,-5 8,8 13,8\"/>",
 "bs": "<rect x=\"-8\" y=\"-8\" width=\"16\" height=\"16\"/><polyline points=\"-8,-8 8,8\"/><polyline points=\"-17,0 -8,0\"/><polyline points=\"8,0 17,0\"/><polyline points=\"0,8 0,12\"/>",
 "cap": "<polyline points=\"-17,0 -3,0\"/><polyline points=\"-3,-9 -3,9\"/><polyline points=\"3,-9 3,9\"/><polyline points=\"3,0 17,0\"/>",
 "cavity": "<path d=\"M-9.05 -13.16 A6 14 0 0 0 -9.05 13.16\"/><path d=\"M9.05 13.16 A6 14 0 0 0 9.05 -13.16\"/><polyline points=\"-10,0 10,0\"/>",
 "circulator": "<ellipse cx=\"0\" cy=\"0\" rx=\"11\" ry=\"11\"/><path d=\"M4.6 3.86 A6 6 0 1 0 -4.6 3.86\"/><polyline points=\"1,1.5 4.6,3.9 7.5,0.5\"/>",
 "combine": "<polyline points=\"17,0 5,0\"/><polyline points=\"-17,-8 -5,-8 5,0 -5,8 -17,8\"/>",
 "computer": "<rect x=\"-12\" y=\"-11\" width=\"24\" height=\"15\"/><polyline points=\"0,4 0,9\"/><polyline points=\"-8,10 8,10\"/>",
 "counter": "<rect x=\"-17\" y=\"-11\" width=\"34\" height=\"22\" rx=\"2\" ry=\"2\"/><text x=\"0\" y=\"4.97\" font-size=\"12\" font-weight=\"700\" text-anchor=\"middle\" fill=\"currentColor\" stroke=\"none\">Hz</text>",
 "coupler": "<polyline points=\"-17,-9 -10,-9 -4,-2 4,-2 10,-9 17,-9\"/><polyline points=\"-17,9 -10,9 -4,2 4,2 10,9 17,9\"/>",
 "dcblock": "<polyline points=\"-17,0 -3,0\"/><polyline points=\"-3,-11 -3,11\"/><polyline points=\"3,-11 3,11\"/><polyline points=\"3,0 17,0\"/>",
 "diode": "<polyline points=\"-17,0 -6,0\"/><polygon points=\"-6,-8 -6,8 6,0\"/><polyline points=\"6,-8 6,8\"/><polyline points=\"6,0 17,0\"/>",
 "divide": "<rect x=\"-17\" y=\"-11\" width=\"34\" height=\"22\" rx=\"2\" ry=\"2\"/><text x=\"0\" y=\"5.38\" font-size=\"13\" font-weight=\"700\" text-anchor=\"middle\" fill=\"currentColor\" stroke=\"none\">÷N</text>",
 "fiber": "<polyline points=\"-17,-4 -6,-4 4,0 -6,4 -17,4\"/><polyline points=\"-17,0 4,0\"/><rect x=\"8\" y=\"-9\" width=\"9\" height=\"18\"/>",
 "hpf": "<rect x=\"-17\" y=\"-11\" width=\"34\" height=\"22\" rx=\"2\" ry=\"2\"/><polyline points=\"-13,8 -8,8 -1,-5 13,-5\"/>",
 "isolator": "<polyline points=\"-17,0 -9,0\"/><polygon points=\"-9,-9 -9,9 7,0\"/><polyline points=\"7,-9 7,9\"/><polyline points=\"7,0 17,0\"/>",
 "laser": "<rect x=\"-17\" y=\"-6\" width=\"18\" height=\"12\"/><polyline points=\"1,0 17,0\"/><polyline points=\"13.49,1.92 17,0 13.49,-1.92\"/><polyline points=\"5,-8 8,-4\"/><polyline points=\"5,8 8,4\"/>",
 "lens": "<ellipse cx=\"0\" cy=\"0\" rx=\"4\" ry=\"11\"/><polyline points=\"-17,-7 0,-7 16,0 0,7 -17,7\"/>",
 "limiter": "<rect x=\"-17\" y=\"-11\" width=\"34\" height=\"22\" rx=\"2\" ry=\"2\"/><polyline points=\"-13,6 -5,6 5,-6 13,-6\"/>",
 "lpf": "<rect x=\"-17\" y=\"-11\" width=\"34\" height=\"22\" rx=\"2\" ry=\"2\"/><polyline points=\"-13,-5 1,-5 8,8 13,8\"/>",
 "meter": "<path d=\"M12.22 -0.45 A13 13 0 0 0 -12.22 -0.45\"/><polyline points=\"0,9 7,-5\"/><polyline points=\"7.15,-1 7,-5 3.71,-2.72\"/><polyline points=\"-13,9 13,9\"/>",
 "mirror": "<polyline points=\"-10,-10 10,10\"/><polyline points=\"-17,0 0,0\"/><polyline points=\"0,0 0,12\"/><polyline points=\"-1.92,8.49 0,12 1.92,8.49\"/><polyline points=\"-6,-6 -2,-8\"/><polyline points=\"-1,-1 3,-3\"/><polyline points=\"4,4 8,2\"/><polyline points=\"9,9 13,7\"/>",
 "mixer": "<ellipse cx=\"0\" cy=\"0\" rx=\"11\" ry=\"11\"/><polyline points=\"-7.8,-7.8 7.8,7.8\"/><polyline points=\"-7.8,7.8 7.8,-7.8\"/>",
 "mzm": "<polyline points=\"-17,0 -11,0 -6,-6 6,-6 11,0 17,0\"/><polyline points=\"-11,0 -6,6 6,6 11,0\"/><polyline points=\"-5,-10 5,-10\"/><polyline points=\"-5,10 5,10\"/>",
 "notch": "<rect x=\"-17\" y=\"-11\" width=\"34\" height=\"22\" rx=\"2\" ry=\"2\"/><polyline points=\"-13,-5 -5,-5 0,8 5,-5 13,-5\"/>",
 "pd": "<polyline points=\"-3,0 17,0\"/><polygon points=\"8,-7 8,7 -3,0\"/><polyline points=\"-3,-7 -3,7\"/><polyline points=\"-17,-8 -7,-3\"/><polyline points=\"-10.5,-2.87 -7,-3 -9,-5.87\"/><polyline points=\"-17,-1 -7,4\"/><polyline points=\"-10.5,4.13 -7,4 -9,1.13\"/>",
 "phase": "<ellipse cx=\"0\" cy=\"0\" rx=\"11\" ry=\"11\"/><text x=\"0\" y=\"5.21\" font-size=\"15\" font-weight=\"700\" text-anchor=\"middle\" fill=\"currentColor\" stroke=\"none\">φ</text>",
 "pid": "<rect x=\"-17\" y=\"-11\" width=\"34\" height=\"22\" rx=\"2\" ry=\"2\"/><text x=\"0\" y=\"4.97\" font-size=\"12\" font-weight=\"700\" text-anchor=\"middle\" fill=\"currentColor\" stroke=\"none\">PID</text>",
 "plates": "<polyline points=\"-12,-9 12,-9\"/><polyline points=\"-12,9 12,9\"/><polyline points=\"-7,-6 -7,6\"/><polyline points=\"-8.44,3.37 -7,6 -5.56,3.37\"/><polyline points=\"0,-6 0,6\"/><polyline points=\"-1.44,3.37 0,6 1.44,3.37\"/><polyline points=\"7,-6 7,6\"/><polyline points=\"5.56,3.37 7,6 8.44,3.37\"/>",
 "polarizer": "<polyline points=\"-17,0 17,0\"/><ellipse cx=\"0\" cy=\"0\" rx=\"4\" ry=\"11\"/><polyline points=\"0,7 0,-8\"/><polyline points=\"1.44,-5.37 0,-8 -1.44,-5.37\"/>",
 "polctrl": "<ellipse cx=\"-11\" cy=\"-2\" rx=\"4.5\" ry=\"8\"/><ellipse cx=\"0\" cy=\"-2\" rx=\"4.5\" ry=\"8\"/><ellipse cx=\"11\" cy=\"-2\" rx=\"4.5\" ry=\"8\"/><polyline points=\"-17,8 17,8\"/>",
 "probe": "<polyline points=\"-17,-6 -6,-6 4,2\"/><polyline points=\"4,-3 13,-3\"/><polyline points=\"4,2 13,2\"/><polyline points=\"4,7 13,7\"/><polyline points=\"4,-3 4,7\"/>",
 "rdivider": "<polyline points=\"-17,0 -15,0 -14,-3 -12,3 -10,-3 -8,3 -7,0 -1,0\"/><polyline points=\"17,-8 14,-8 13,-11 11,-5 9,-11 7,-5 6,-8 -1,-8 -1,8 6,8 7,5 9,11 11,5 13,11 14,8 17,8\"/>",
 "ring": "<polyline points=\"-17,10 17,10\"/><ellipse cx=\"0\" cy=\"-2\" rx=\"9\" ry=\"9\"/>",
 "scope": "<rect x=\"-17\" y=\"-11\" width=\"34\" height=\"22\" rx=\"2\" ry=\"2\"/><polyline points=\"-14,0 -13.3,-1.85 -12.6,-3.53 -11.9,-4.85 -11.2,-5.71 -10.5,-6 -9.8,-5.71 -9.1,-4.85 -8.4,-3.53 -7.7,-1.85 -7,0 -6.3,1.85 -5.6,3.53 -4.9,4.85 -4.2,5.71 -3.5,6 -2.8,5.71 -2.1,4.85 -1.4,3.53 -0.7,1.85 0,0 0.7,-1.85 1.4,-3.53 2.1,-4.85 2.8,-5.71 3.5,-6 4.2,-5.71 4.9,-4.85 5.6,-3.53 6.3,-1.85 7,0 7.7,1.85 8.4,3.53 9.1,4.85 9.8,5.71 10.5,6 11.2,5.71 11.9,4.85 12.6,3.53 13.3,1.85 14,0\"/>",
 "sine": "<ellipse cx=\"0\" cy=\"0\" rx=\"11\" ry=\"11\"/><polyline points=\"-7,0 -6.65,0.78 -6.3,1.55 -5.95,2.27 -5.6,2.94 -5.25,3.54 -4.9,4.05 -4.55,4.46 -4.2,4.76 -3.85,4.94 -3.5,5 -3.15,4.94 -2.8,4.76 -2.45,4.46 -2.1,4.05 -1.75,3.54 -1.4,2.94 -1.05,2.27 -0.7,1.55 -0.35,0.78 0,0 0.35,-0.78 0.7,-1.55 1.05,-2.27 1.4,-2.94 1.75,-3.54 2.1,-4.05 2.45,-4.46 2.8,-4.76 3.15,-4.94 3.5,-5 3.85,-4.94 4.2,-4.76 4.55,-4.46 4.9,-4.05 5.25,-3.54 5.6,-2.94 5.95,-2.27 6.3,-1.55 6.65,-0.78 7,0\"/>",
 "spectrum": "<rect x=\"-17\" y=\"-11\" width=\"34\" height=\"22\" rx=\"2\" ry=\"2\"/><polyline points=\"-14,7 -8,6 -5,7 -2,5 0,-8 2,5 5,7 8,1 10,7 14,6\"/>",
 "split": "<polyline points=\"-17,0 -5,0\"/><polyline points=\"17,-8 5,-8 -5,0 5,8 17,8\"/>",
 "spool": "<ellipse cx=\"-5\" cy=\"-2\" rx=\"8\" ry=\"8\"/><ellipse cx=\"0\" cy=\"-2\" rx=\"8\" ry=\"8\"/><ellipse cx=\"5\" cy=\"-2\" rx=\"8\" ry=\"8\"/><polyline points=\"-17,6 17,6\"/>",
 "square": "<polyline points=\"-15,7 -10,7 -10,-7 -2,-7 -2,7 6,7 6,-7 14,-7 14,7\"/>",
 "sum": "<ellipse cx=\"0\" cy=\"0\" rx=\"11\" ry=\"11\"/><polyline points=\"-6,0 6,0\"/><polyline points=\"0,-6 0,6\"/>",
 "supply": "<rect x=\"-17\" y=\"-11\" width=\"34\" height=\"22\" rx=\"2\" ry=\"2\"/><polyline points=\"-12,-3 -2,-3\"/><polyline points=\"-12,2 -9,2\"/><polyline points=\"-6,2 -2,2\"/><text x=\"7\" y=\"5.38\" font-size=\"13\" font-weight=\"700\" text-anchor=\"middle\" fill=\"currentColor\" stroke=\"none\">V</text>",
 "switch": "<polyline points=\"-17,0 -8,0\"/><ellipse cx=\"-8\" cy=\"0\" rx=\"1.8\" ry=\"1.8\" fill=\"currentColor\"/><polyline points=\"-8,0 7,-7\"/><ellipse cx=\"8\" cy=\"-8\" rx=\"1.8\" ry=\"1.8\" fill=\"currentColor\"/><ellipse cx=\"8\" cy=\"8\" rx=\"1.8\" ry=\"1.8\" fill=\"currentColor\"/><polyline points=\"8,-8 17,-8\"/><polyline points=\"8,8 17,8\"/>",
 "tap": "<polyline points=\"-17,-5 17,-5\"/><path d=\"M-8 -2 C0 -2 5 0 5 10\"/><polyline points=\"2,6 5,10 8,6\"/>",
 "tee": "<polyline points=\"-17,-5 -5,-5\"/><polyline points=\"-5,-10 -5,0\"/><polyline points=\"-1,-10 -1,0\"/><polyline points=\"-1,-5 17,-5\"/><polyline points=\"7,-5 7,0\"/><polyline points=\"7,0 7,0\"/><path d=\"M7 4 A2 2 0 0 0 7 0\"/><path d=\"M7 8 A2 2 0 0 0 7 4\"/><polyline points=\"7,8 7,12\"/>",
 "temp": "<polyline points=\"-2.5,3 -2.5,-9 2.5,-9 2.5,3\"/><ellipse cx=\"0\" cy=\"7\" rx=\"4.5\" ry=\"4.5\"/><ellipse cx=\"0\" cy=\"7\" rx=\"2.4\" ry=\"2.4\" fill=\"currentColor\"/><polyline points=\"0,7 0,-4\"/>",
 "term": "<polyline points=\"-17,0 -8,0\"/><rect x=\"-8\" y=\"-5\" width=\"16\" height=\"10\"/><polyline points=\"8,0 14,0\"/><polyline points=\"14,-7 14,7\"/><polyline points=\"15.5,-4.5 15.5,4.5\"/><polyline points=\"17,-2 17,2\"/>",
 "times": "<rect x=\"-17\" y=\"-11\" width=\"34\" height=\"22\" rx=\"2\" ry=\"2\"/><text x=\"0\" y=\"5.38\" font-size=\"13\" font-weight=\"700\" text-anchor=\"middle\" fill=\"currentColor\" stroke=\"none\">×N</text>",
 "vatten": "<polyline points=\"-17,0 -11,0 -9,-6 -5,6 -1,-6 3,6 7,-6 9,0 17,0\"/><polyline points=\"-10,11 11,-11\"/><polyline points=\"9.96,-7.14 11,-11 7.19,-9.78\"/>",
 "vphase": "<ellipse cx=\"0\" cy=\"0\" rx=\"11\" ry=\"11\"/><text x=\"0\" y=\"5.21\" font-size=\"15\" font-weight=\"700\" text-anchor=\"middle\" fill=\"currentColor\" stroke=\"none\">φ</text><polyline points=\"-13,13 13,-13\"/><polyline points=\"11.87,-9.16 13,-13 9.16,-11.87\"/>",
 "wilkinson": "<polyline points=\"-17,0 -10,0\"/><polyline points=\"17,-9 -3,-9 -10,0 -3,9 17,9\"/><polyline points=\"8,-9 8,-6 11,-5 5,-3 11,-1 5,1 11,3 5,5 8,6 8,9\"/>"
};
const EXAMPLE = {"format": "piclab-block-diagram", "version": 1, "saved": "2026-12-23 12:07:09", "title": "Example: delayed self-heterodyne linewidth measurement", "description": "A made-up textbook setup that shows what the editor can do. None of the devices, settings or values describe a real bench.", "blocks": [{"type": "Frame", "title": "Interferometer", "note": "", "show_note": true, "domain": "optical", "shape": "frame", "glyph": "", "x": -130, "y": -10, "w": 620, "h": 360, "angle": 0, "mirror": false, "ports": [], "id": "b1"}, {"type": "Laser", "title": "Laser", "note": "Example laser\n1550 nm", "show_note": true, "domain": "optical", "shape": "rounded", "glyph": "laser", "x": -740, "y": 0, "w": 160, "h": 60, "angle": 0, "mirror": false, "ports": [{"id": "p1", "name": "", "kind": "opt", "side": "R", "dir": "out"}, {"id": "p2", "name": "drive", "kind": "dc", "side": "L", "dir": "in"}, {"id": "p3", "name": "mod", "kind": "dc", "side": "B", "dir": "in"}], "id": "b2"}, {"type": "Optical isolator", "title": "Optical isolator", "note": "", "show_note": true, "domain": "optical", "shape": "rounded", "glyph": "isolator", "x": -560, "y": 0, "w": 120, "h": 60, "angle": 0, "mirror": false, "ports": [{"id": "p1", "name": "", "kind": "opt", "side": "L", "dir": "in"}, {"id": "p2", "name": "", "kind": "opt", "side": "R", "dir": "out"}], "id": "b3"}, {"type": "Optical splitter 1x2", "title": "Optical splitter 1x2", "note": "50 / 50", "show_note": true, "domain": "optical", "shape": "rounded", "glyph": "split", "x": -360, "y": 0, "w": 120, "h": 60, "angle": 0, "mirror": false, "ports": [{"id": "p1", "name": "", "kind": "opt", "side": "L", "dir": "in"}, {"id": "p2", "name": "", "kind": "opt", "side": "R", "dir": "out"}, {"id": "p3", "name": "", "kind": "opt", "side": "R", "dir": "out"}], "id": "b4"}, {"type": "Acousto-optic modulator", "title": "Acousto-optic modulator", "note": "Shift: 100 MHz", "show_note": true, "domain": "eo", "shape": "rounded", "glyph": "aom", "x": -130, "y": -80, "w": 120, "h": 60, "angle": 180, "mirror": true, "ports": [{"id": "p1", "name": "", "kind": "opt", "side": "L", "dir": "in"}, {"id": "p2", "name": "", "kind": "opt", "side": "R", "dir": "out"}, {"id": "p3", "name": "RF", "kind": "rf", "side": "T", "dir": "in"}], "id": "b5"}, {"type": "Fiber spool / delay", "title": "Fiber spool / delay", "note": "Example: 10 km", "show_note": true, "domain": "optical", "shape": "rounded", "glyph": "spool", "x": -210, "y": 100, "w": 120, "h": 60, "angle": 0, "mirror": false, "ports": [{"id": "p1", "name": "", "kind": "opt", "side": "L", "dir": "in"}, {"id": "p2", "name": "", "kind": "opt", "side": "R", "dir": "out"}], "id": "b6"}, {"type": "Polarization controller", "title": "Polarization controller", "note": "", "show_note": true, "domain": "optical", "shape": "rounded", "glyph": "polctrl", "x": -40, "y": 100, "w": 120, "h": 60, "angle": 0, "mirror": false, "ports": [{"id": "p1", "name": "", "kind": "opt", "side": "L", "dir": "in"}, {"id": "p2", "name": "", "kind": "opt", "side": "R", "dir": "out"}], "id": "b7"}, {"type": "Optical combiner 2x1", "title": "Optical combiner 2x1", "note": "50 / 50", "show_note": true, "domain": "optical", "shape": "rounded", "glyph": "combine", "x": 100, "y": 0, "w": 120, "h": 60, "angle": 0, "mirror": false, "ports": [{"id": "p1", "name": "", "kind": "opt", "side": "L", "dir": "in"}, {"id": "p2", "name": "", "kind": "opt", "side": "L", "dir": "in"}, {"id": "p3", "name": "", "kind": "opt", "side": "R", "dir": "out"}], "id": "b8"}, {"type": "Photodetector", "title": "Photodetector", "note": "Example detector", "show_note": true, "domain": "eo", "shape": "rounded", "glyph": "pd", "x": 300, "y": 0, "w": 160, "h": 60, "angle": 0, "mirror": false, "ports": [{"id": "p1", "name": "", "kind": "opt", "side": "L", "dir": "in"}, {"id": "p2", "name": "RF", "kind": "rf", "side": "R", "dir": "out"}, {"id": "p3", "name": "DC", "kind": "dc", "side": "B", "dir": "out"}], "id": "b9"}, {"type": "Low noise amplifier (LNA)", "title": "Low noise amplifier (LNA)", "note": "20 dB", "show_note": true, "domain": "rf", "shape": "rect", "glyph": "amp", "x": 500, "y": 0, "w": 120, "h": 60, "angle": 0, "mirror": false, "ports": [{"id": "p1", "name": "", "kind": "rf", "side": "L", "dir": "in"}, {"id": "p2", "name": "", "kind": "rf", "side": "R", "dir": "out"}], "id": "b10"}, {"type": "RF spectrum analyzer", "title": "RF spectrum analyzer", "note": "Center 100 MHz", "show_note": true, "domain": "rf", "shape": "rect", "glyph": "spectrum", "x": 700, "y": 0, "w": 120, "h": 60, "angle": 0, "mirror": false, "ports": [{"id": "p1", "name": "", "kind": "rf", "side": "L", "dir": "in"}], "id": "b11"}, {"type": "Oscilloscope", "title": "Oscilloscope", "note": "DC level", "show_note": true, "domain": "rf", "shape": "rect", "glyph": "scope", "x": 520, "y": 160, "w": 160, "h": 60, "angle": 0, "mirror": false, "ports": [{"id": "p1", "name": "CH1", "kind": "rf", "side": "L", "dir": "in"}, {"id": "p2", "name": "CH2", "kind": "rf", "side": "L", "dir": "in"}, {"id": "p3", "name": "CH3", "kind": "rf", "side": "L", "dir": "in"}, {"id": "p4", "name": "CH4", "kind": "rf", "side": "L", "dir": "in"}], "id": "b12"}, {"type": "Signal generator", "title": "Signal generator", "note": "100 MHz, 0 dBm", "show_note": true, "domain": "rf", "shape": "rect", "glyph": "sine", "x": -130, "y": -300, "w": 160, "h": 60, "angle": 90, "mirror": false, "ports": [{"id": "p1", "name": "", "kind": "rf", "side": "B", "dir": "out"}, {"id": "p2", "name": "ref", "kind": "rf", "side": "T", "dir": "in"}], "id": "b13"}, {"type": "Laser controller", "title": "Laser controller", "note": "", "show_note": true, "domain": "control", "shape": "rect", "glyph": "box", "x": -970, "y": 0, "w": 160, "h": 60, "angle": 0, "mirror": false, "ports": [{"id": "p1", "name": "in", "kind": "dc", "side": "L", "dir": "in"}, {"id": "p2", "name": "", "kind": "dc", "side": "R", "dir": "out"}], "id": "b14"}], "wires": [{"arrow": "forward", "note": "", "via": [], "id": "w1", "a": ["b14", "p2"], "b": ["b2", "p2"], "kind": "dc"}, {"arrow": "forward", "note": "", "via": [], "id": "w2", "a": ["b2", "p1"], "b": ["b3", "p1"], "kind": "fiber"}, {"arrow": "forward", "note": "", "via": [], "id": "w3", "a": ["b3", "p2"], "b": ["b4", "p1"], "kind": "fiber"}, {"arrow": "forward", "note": "", "via": [], "id": "w4", "a": ["b4", "p2"], "b": ["b5", "p1"], "kind": "fiber"}, {"arrow": "forward", "note": "", "via": [], "id": "w5", "a": ["b4", "p3"], "b": ["b6", "p1"], "kind": "fiber"}, {"arrow": "forward", "note": "", "via": [], "id": "w6", "a": ["b6", "p2"], "b": ["b7", "p1"], "kind": "fiber"}, {"arrow": "forward", "note": "", "via": [], "id": "w7", "a": ["b5", "p2"], "b": ["b8", "p1"], "kind": "fiber"}, {"arrow": "forward", "note": "", "via": [], "id": "w8", "a": ["b7", "p2"], "b": ["b8", "p2"], "kind": "fiber"}, {"arrow": "forward", "note": "", "via": [], "id": "w9", "a": ["b8", "p3"], "b": ["b9", "p1"], "kind": "fiber"}, {"arrow": "forward", "note": "RF drive", "via": [], "id": "w10", "a": ["b13", "p1"], "b": ["b5", "p3"], "kind": "rf"}, {"arrow": "forward", "note": "Beat note", "via": [], "id": "w11", "a": ["b9", "p2"], "b": ["b10", "p1"], "kind": "rf"}, {"arrow": "forward", "note": "", "via": [], "id": "w12", "a": ["b10", "p2"], "b": ["b11", "p1"], "kind": "rf"}, {"arrow": "forward", "note": "", "via": [], "id": "w13", "a": ["b9", "p3"], "b": ["b12", "p1"], "kind": "dc"}]};
