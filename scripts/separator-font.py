"""
Builds panel/src/app/fonts/separator-fa.woff2: one glyph, Geist's own bullet (U+2022), mapped to the middle dot
(U+00B7). Persian pages put it first in their font stacks (globals.css), so the "·" the panel uses between words reads
as "•" there: beside Persian digits a middle dot looks exactly like a Persian zero ("۲۰۲۶ · ۳۰" reads "۲۰۲۶ ۰ ۳۰").
English pages never load it, and no other character changes.

    python scripts/separator-font.py        (from the repository's root, after npm install in panel/)
"""

from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "panel/node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2"
TARGET = ROOT / "panel/src/app/fonts/separator-fa.woff2"
FAMILY = "Separator FA"

font = TTFont(SOURCE)
bullet = font.getBestCmap()[0x2022]

options = subset.Options()
options.layout_features = []
options.name_IDs = [1, 2, 3, 4, 5, 6]
options.notdef_outline = True
subsetter = subset.Subsetter(options)
subsetter.populate(glyphs=[bullet])
subsetter.subset(font)

# The bullet answers for the middle dot, and nothing else.
for table in font["cmap"].tables:
    table.cmap = {0x00B7: bullet}
font["OS/2"].usFirstCharIndex = 0x00B7
font["OS/2"].usLastCharIndex = 0x00B7

for record in font["name"].names:
    if record.nameID in (1, 4, 16):
        record.string = FAMILY
    elif record.nameID == 6:
        record.string = FAMILY.replace(" ", "")

TARGET.parent.mkdir(parents=True, exist_ok=True)
font.flavor = "woff2"
font.save(TARGET)
print(f"{TARGET.relative_to(ROOT)}: {TARGET.stat().st_size} bytes")
