"""Create Android launcher icons (adaptive foreground + legacy PNGs) from the app mark."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "android" / "res"
SOURCE_ICON = ROOT / "public" / "icons" / "icon-512.png"
FONT_BOLD = r"C:\Windows\Fonts\msyhbd.ttc"
BASE = 1024
S = BASE / 512

LEGACY = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
FOREGROUND = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}


def px(value: float) -> int:
    return round(value * S)


def draw_mark() -> Image.Image:
    """Transparent foreground in the same proportions as the PWA mark."""
    image = Image.new("RGBA", (BASE, BASE), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)

    # Amber lid
    draw.rounded_rectangle((px(135), px(130), px(377), px(236)), radius=px(34), fill=(240, 164, 76, 255))
    draw.rounded_rectangle((px(226), px(164), px(286), px(180)), radius=px(8), fill=(23, 63, 56, 255))
    draw.rounded_rectangle((px(148), px(140), px(364), px(148)), radius=px(4), fill=(250, 193, 125, 150))

    # Cream bin body
    draw.rounded_rectangle((px(116), px(204), px(396), px(402)), radius=px(40), fill=(255, 246, 229, 255))
    draw.rounded_rectangle((px(132), px(220), px(380), px(232)), radius=px(6), fill=(238, 222, 196, 100))

    font = ImageFont.truetype(FONT_BOLD, px(142))
    draw.text((px(256), px(327)), "料", font=font, fill=(23, 63, 56, 255), anchor="mm")
    return image


def main() -> None:
    mark = draw_mark()
    source = Image.open(SOURCE_ICON).convert("RGBA")
    for density, size in LEGACY.items():
        folder = RES / f"mipmap-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        source.resize((size, size), Image.Resampling.LANCZOS).save(folder / "ic_launcher.png", optimize=True)
        foreground = mark.resize((FOREGROUND[density], FOREGROUND[density]), Image.Resampling.LANCZOS)
        foreground.save(folder / "ic_launcher_foreground.png", optimize=True)
        print(f"wrote mipmap-{density}: {size}px legacy, {FOREGROUND[density]}px foreground")


if __name__ == "__main__":
    main()
