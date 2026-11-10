"""The mushaf page's ayah numbers: the digits 0-9 of Amiri Bold (OFL, no reserved name), subset to a 2 KB woff2,
and their advances and ink boxes, which MushafView's ayahNumberLayout uses to centre the number on its ink.

    curl -LO https://raw.githubusercontent.com/google/fonts/main/ofl/amiri/Amiri-Bold.ttf
    uv run --with fonttools --with brotli scripts/build_ayah_digits.py Amiri-Bold.ttf

Writes client/public/fonts/ayah-digits.woff2 and prints the DIGITS table to paste into MushafView.tsx. Another
typeface (see archive/campaign-2026-11-10/N3) is the same command on its file; a variable font takes --wght N.
"""
import argparse, json
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset
from fontTools.pens.boundsPen import BoundsPen

ap = argparse.ArgumentParser()
ap.add_argument('font')
ap.add_argument('--wght', type=float)
ap.add_argument('--out', default='client/public/fonts/ayah-digits.woff2')
a = ap.parse_args()

f = TTFont(a.font)
if 'fvar' in f:
    axes = {x.axisTag: x.defaultValue for x in f['fvar'].axes}
    if a.wght:
        axes['wght'] = a.wght
    f = instancer.instantiateVariableFont(f, axes)
upm = f['head'].unitsPerEm
cmap, gs = f.getBestCmap(), f.getGlyphSet()
adv, ink = [], []
for d in '0123456789':
    g = cmap[ord(d)]
    p = BoundsPen(gs)
    gs[g].draw(p)
    adv.append(round(f['hmtx'][g][0] / upm, 4))
    ink.append([round(v / upm, 4) for v in p.bounds])

opts = subset.Options()
opts.flavor = 'woff2'
opts.layout_features = []  # the default digits only, no kerning: the table is all the browser draws
opts.name_IDs = ['*']
opts.hinting = False
opts.notdef_outline = True
s = subset.Subsetter(opts)
s.populate(unicodes=range(0x30, 0x3A))
s.subset(f)
f.flavor = 'woff2'
f.save(a.out)
print(f"const DIGITS = {{ adv: {json.dumps(adv)}, ink: {json.dumps(ink)} }};")
