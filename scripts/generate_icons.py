"""Generate the Yacool extension icons (16, 48, 128 px) plus a 512 px preview.

Design: dark-teal rounded square (#005A61) with a white / mint capsule tilted
45 degrees. Drawn at 8x and downsampled for clean anti-aliased edges.

Usage:  python scripts/generate_icons.py
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "extension" / "icons"
DESIGN_DIR = ROOT / "design"

BRAND = (0, 90, 97, 255)       # #005A61
MINT = (43, 179, 163, 255)     # #2BB3A3
WHITE = (255, 255, 255, 255)
SEAM = (0, 70, 76, 255)        # darker line between the capsule halves


def draw_icon(size: int) -> Image.Image:
    scale = 8
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # Background tile. Tiny icons use a smaller corner radius and no padding
    # so the shape stays readable in the Chrome toolbar / menus.
    pad = 0 if size <= 16 else round(s * 0.04)
    radius = round(s * (0.22 if size > 16 else 0.18))
    d.rounded_rectangle([pad, pad, s - pad - 1, s - pad - 1], radius=radius, fill=BRAND)

    # Capsule drawn horizontally on its own layer, then rotated -45 degrees.
    cap = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    c = ImageDraw.Draw(cap)
    length = s * (0.78 if size <= 16 else 0.70)
    thickness = s * (0.36 if size <= 16 else 0.30)
    x0 = (s - length) / 2
    y0 = (s - thickness) / 2
    x1, y1 = x0 + length, y0 + thickness
    mid = s / 2
    r = thickness / 2
    c.rounded_rectangle([x0, y0, x1, y1], radius=r, fill=WHITE)
    # right half in mint
    right = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    rd = ImageDraw.Draw(right)
    rd.rounded_rectangle([x0, y0, x1, y1], radius=r, fill=MINT)
    mask = Image.new("L", (s, s), 0)
    ImageDraw.Draw(mask).rectangle([mid, 0, s, s], fill=255)
    cap.paste(right, (0, 0), Image.composite(right, Image.new("RGBA", (s, s)), mask).split()[3])
    # seam line (skip at 16 px where it would just blur)
    if size > 16:
        seam_w = max(scale, round(s * 0.018))
        c.rectangle([mid - seam_w / 2, y0, mid + seam_w / 2, y1], fill=SEAM)
        # soft highlight on the white half
        hl_h = thickness * 0.16
        c.rounded_rectangle(
            [x0 + r * 0.7, y0 + thickness * 0.2, mid - r * 0.4, y0 + thickness * 0.2 + hl_h],
            radius=hl_h / 2,
            fill=(220, 238, 236, 255),
        )

    cap = cap.rotate(45, resample=Image.BICUBIC, center=(s / 2, s / 2))
    img.alpha_composite(cap)
    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    DESIGN_DIR.mkdir(parents=True, exist_ok=True)
    for size in (16, 48, 128):
        path = OUT_DIR / f"icon{size}.png"
        draw_icon(size).save(path)
        print("wrote", path.relative_to(ROOT))
    preview = draw_icon(512)
    preview.save(DESIGN_DIR / "icon-preview-512.png")
    print("wrote", (DESIGN_DIR / "icon-preview-512.png").relative_to(ROOT))


if __name__ == "__main__":
    main()
