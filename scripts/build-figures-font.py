"""Builds the small "VietLineage Figures" fonts: the digits 0-9 of Be Vietnam Pro, each set on
the same width, so figures in tables, counters and amounts line up (the bundled Be Vietnam Pro
has proportional digits only and no tabular feature, so `font-variant-numeric: tabular-nums`
alone changes nothing).

Derived from Be Vietnam Pro (Copyright 2021 The Be Vietnam Pro Project Authors), licensed under
the SIL Open Font License 1.1 like the original; the derived fonts carry that notice.

Run from the project root (needs `pip install fonttools`):
    python3 scripts/build-figures-font.py
Writes public/assets/vl-figures-{400,500,600,700}.ttf (a few KB each).
"""

from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / 'public' / 'assets'
DIGITS = [ord(str(digit)) for digit in range(10)]
STYLES = {400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold'}
FAMILY = 'VietLineage Figures'
NOTICE = 'Copyright 2021 The Be Vietnam Pro Project Authors (https://github.com/bettergui/BeVietnamPro)'
LICENSE = (
    'This Font Software is licensed under the SIL Open Font License, Version 1.1. '
    'This license is available with a FAQ at: https://openfontlicense.org'
)


def build(weight: int, style: str) -> Path:
    font = TTFont(ASSETS / f'be-vietnam-pro-{weight}.ttf')
    options = subset.Options()
    options.layout_features = []
    options.hinting = False
    options.name_IDs = ['*']
    options.notdef_outline = True
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=DIGITS)
    subsetter.subset(font)

    cmap = font.getBestCmap()
    glyf, hmtx = font['glyf'], font['hmtx']
    names = [cmap[code] for code in DIGITS]
    width = max(hmtx[name][0] for name in names)
    for name in names:
        advance, _ = hmtx[name]
        glyph = glyf[name]
        shift = round((width - advance) / 2)
        if glyph.isComposite():
            for component in glyph.components:
                component.x += shift
        elif glyph.numberOfContours:
            glyph.coordinates.translate((shift, 0))
        glyph.recalcBounds(glyf)
        hmtx[name] = (width, getattr(glyph, 'xMin', 0))
    font['hhea'].advanceWidthMax = max(advance for advance, _ in hmtx.metrics.values())

    postscript = f'VietLineageFigures-{style}'
    table = font['name']
    table.names = []
    for name_id, text in {
        0: NOTICE,
        1: FAMILY,
        2: 'Regular' if weight == 400 else style,
        3: f'1.0;VietLineage;{postscript}',
        4: f'{FAMILY} {style}',
        5: 'Version 1.000',
        6: postscript,
        10: 'Digits of Be Vietnam Pro set on one width, for figures that line up.',
        13: LICENSE,
        14: 'https://openfontlicense.org',
        16: FAMILY,
        17: style,
    }.items():
        table.setName(text, name_id, 3, 1, 0x409)
    font['OS/2'].usWeightClass = weight

    out = ASSETS / f'vl-figures-{weight}.ttf'
    font.save(out)
    return out


if __name__ == '__main__':
    for weight, style in STYLES.items():
        path = build(weight, style)
        print(f'{path.relative_to(ROOT)}: {path.stat().st_size} bytes')
