"""Regenerate the optimised KORAYA photographs.

Originals live outside git in ``design-sources/photos/licensed/<name>.jpg`` (repository root).
Outputs go to ``frontend/public/photos/<name>-<width>.{avif,webp}`` for each width in WIDTHS,
keeping the original aspect ratio. Only the outputs are committed.
Authors and licences: frontend/public/photos/CREDITS.md.

Usage (from the repository root):  python frontend/scripts/optimize_photos.py [--check]
Only missing or outdated outputs are written.
--check  exits 1 if an output is missing or older than its original (nothing is written).
Requires Pillow with AVIF support (Pillow >= 11.3 wheels include it).
"""
from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image, features

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "design-sources" / "photos" / "licensed"
OUT = ROOT / "frontend" / "public" / "photos"
WIDTHS = (480, 800, 1200, 1600)
# Outputs that differ from the default: (original, crop as fractions left/top/right/bottom, widths).
# The opening of the public site has one frame per screen shape, both from the same licensed original, in which only the
# litter on the kerb was removed (the people and the wall are untouched).
VARIANTS = {
    "lome-ouverture-large": ("lome-ouverture", (0.0903, 0.1874, 0.9236, 0.9686), (1200, 1600, 2400)),
    "lome-ouverture-haute": ("lome-ouverture", (0.08, 0.02, 0.72, 1.0), (800, 1200, 1600)),
    "abuja-telephone": ("abuja-telephone", (0.0, 0.0, 1.0, 1.0), (480, 800, 1200, 1600)),
}
QUALITY = {"webp": 80, "avif": 60}

# name -> alt text used by the interface (kept here so the photo and its description travel together)
PHOTOS = {
    "cotonou-tissus": "Une marchande de tissus range des pagnes sur son étal, à Cotonou",
    "takoradi-couturiere": "Une couturière travaille à sa machine à coudre devant son atelier, à Takoradi",
    "lome-passantes": "Deux femmes en robe de pagne marchent le long d'un mur, à Lomé",
    "lome-photographe": "Une photographe sourit derrière son appareil dans un jardin, à Lomé",
    "lome-ouverture-large": "Deux femmes en robe de pagne marchent le long d'un mur, à Lomé",
    "lome-ouverture-haute": "Deux femmes en robe de pagne marchent le long d'un mur, à Lomé",
    "abuja-telephone": "Une personne consulte son téléphone dans une rue d'Abuja",
}


def variant(name: str) -> tuple[str, tuple[float, float, float, float], tuple[int, ...]]:
    return VARIANTS.get(name, (name, (0.0, 0.0, 1.0, 1.0), WIDTHS))


def outputs(name: str) -> list[Path]:
    return [OUT / f"{name}-{w}.{fmt}" for w in variant(name)[2] for fmt in ("avif", "webp")]


def main(check: bool) -> int:
    if not features.check("avif"):
        print("Pillow was built without AVIF support", file=sys.stderr)
        return 2
    stale = []
    for name in PHOTOS:
        src = SRC / f"{variant(name)[0]}.jpg"
        if not src.is_file():
            print(f"missing original: {src.relative_to(ROOT)}", file=sys.stderr)
            return 2
        for out in outputs(name):
            if not out.is_file() or out.stat().st_mtime < src.stat().st_mtime:
                stale.append(out)
    if check:
        for out in stale:
            print(f"stale or missing: {out.relative_to(ROOT)}")
        return 1 if stale else 0
    OUT.mkdir(parents=True, exist_ok=True)
    for name in PHOTOS:
        if all(out not in stale for out in outputs(name)):
            continue
        original, (left, top, right, bottom), widths = variant(name)
        with Image.open(SRC / f"{original}.jpg") as im:
            im = im.convert("RGB")
            im = im.crop((round(left * im.width), round(top * im.height), round(right * im.width), round(bottom * im.height)))
            for w in widths:
                if w > im.width:
                    raise SystemExit(f"{name}: original narrower than {w}px")
                h = round(im.height * w / im.width)
                resized = im.resize((w, h), Image.LANCZOS)
                for fmt in ("avif", "webp"):
                    out = OUT / f"{name}-{w}.{fmt}"
                    resized.save(out, fmt.upper(), quality=QUALITY[fmt], **({"method": 6} if fmt == "webp" else {"speed": 4}))
                    print(f"{out.relative_to(ROOT)}  {w}x{h}  {out.stat().st_size // 1024} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main("--check" in sys.argv[1:]))
