# Run: python scripts/make-figure-space-font.py src/app/fonts/figure-space.woff (needs fontTools)
# Builds a one-glyph font: an empty U+202F (narrow no-break space) of 0.22 em, used to widen Manrope's 0.10 em one.
import sys
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
upm = 1000
fb = FontBuilder(upm, isTTF=True)
fb.setupGlyphOrder([".notdef", "uni202F"])
fb.setupCharacterMap({0x202F: "uni202F"})
empty = TTGlyphPen(None).glyph()
fb.setupGlyf({".notdef": empty, "uni202F": empty})
fb.setupHorizontalMetrics({".notdef": (500, 0), "uni202F": (220, 0)})
fb.setupHorizontalHeader(ascent=1000, descent=-250)
fb.setupNameTable({"familyName": "Koraya Figure Space", "styleName": "Regular"})
fb.setupOS2(sTypoAscender=1000, sTypoDescender=-250, usWinAscent=1000, usWinDescent=250)
fb.setupPost()
fb.font.flavor = "woff"
fb.save(sys.argv[1])
