"""Build index.html from src/template.html, inlining Font Awesome glyphs as an SVG sprite.

Run from the repo root:  python src/build.py   (needs: pip install fonttools)
"""
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

ICONS = {
    "fa-brands-400.ttf": {"wa": 0xF232, "tg": 0xF2C6, "ms": 0xF39F, "in": 0xF0E1, "fb": 0xF39E, "gh": 0xF09B},
    "fa-solid-900.ttf": {"call": 0xF095, "mail": 0xF0E0, "card": 0xF2BB, "share": 0xF1E0, "check": 0xF00C, "link": 0xF0C1, "qr": 0xF029},
}

symbols = []
for fname, glyphs in ICONS.items():
    font = TTFont("webfonts/" + fname)
    cmap, gs, asc = font.getBestCmap(), font.getGlyphSet(), font["hhea"].ascent
    for name, code in glyphs.items():
        g = gs[cmap[code]]
        pen = SVGPathPen(gs, ntos=lambda v: ("%.1f" % v).rstrip("0").rstrip("."))
        g.draw(TransformPen(pen, (1, 0, 0, -1, 0, asc)))
        symbols.append(f'<symbol id="i-{name}" viewBox="0 0 {g.width} 512"><path d="{pen.getCommands()}"/></symbol>')

sprite = '<svg style="display:none" aria-hidden="true">' + "".join(symbols) + "</svg>"
html = open("src/template.html", encoding="utf-8").read().replace("%SPRITE%", sprite)
open("index.html", "w", encoding="utf-8", newline="\n").write(html)
print("index.html", len(html.encode()), "bytes")
