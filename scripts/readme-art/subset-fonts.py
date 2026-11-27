import sys
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset

ASCII = "".join(chr(c) for c in range(0x20, 0x7F))
jobs = [
    ("assets/fonts/Geist-Variable.woff2", {"wght": 400}, "scripts/readme-art/fonts/Geist-400.woff2"),
    ("assets/fonts/Geist-Variable.woff2", {"wght": 600}, "scripts/readme-art/fonts/Geist-600.woff2"),
    ("assets/fonts/GeistMono-Variable.woff2", {"wght": 400}, "scripts/readme-art/fonts/GeistMono-400.woff2"),
]
for source, axes, target in jobs:
    font = TTFont(source)
    font = instancer.instantiateVariableFont(font, axes)
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["kern", "tnum", "liga"]
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    options.notdef_outline = True
    subsetter = subset.Subsetter(options)
    subsetter.populate(text=ASCII)
    subsetter.subset(font)
    font.flavor = "woff2"
    font.save(target)
    print(target)
