"""Generate the Material Library PWA icons without any external image tooling."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "icons"
SIZE = 2048
SCALE = SIZE / 512
FONT_BOLD = r"C:\Windows\Fonts\msyhbd.ttc"


def s(value: float) -> int:
    return round(value * SCALE)


def gradient(top: tuple[int, int, int], bottom: tuple[int, int, int]) -> Image.Image:
    image = Image.new("RGB", (SIZE, SIZE), top)
    draw = ImageDraw.Draw(image)
    for y in range(SIZE):
        t = y / (SIZE - 1)
        color = tuple(round(top[i] * (1 - t) + bottom[i] * t) for i in range(3))
        draw.line([(0, y), (SIZE, y)], fill=color)
    return image.convert("RGBA")


def rounded_mask(radius: float) -> Image.Image:
    mask = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, SIZE - 1, SIZE - 1), radius=s(radius), fill=255)
    return mask


def render_mark() -> Image.Image:
    """Full-bleed artwork: parts bin with an amber lid and the character 料."""
    image = gradient((27, 75, 65), (12, 43, 38))
    draw = ImageDraw.Draw(image)

    # Subtle top-left light so the icon feels less flat on dark browser chrome.
    overlay = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    glare = ImageDraw.Draw(overlay)
    glare.ellipse((-s(180), -s(230), s(390), s(340)), fill=(116, 177, 151, 42))
    image = Image.alpha_composite(image, overlay)
    draw = ImageDraw.Draw(image)

    # Lid
    draw.rounded_rectangle((s(135), s(130), s(377), s(236)), radius=s(34), fill=(240, 164, 76, 255))
    draw.rounded_rectangle((s(226), s(164), s(286), s(180)), radius=s(8), fill=(23, 63, 56, 255))
    draw.rounded_rectangle((s(148), s(140), s(364), s(148)), radius=s(4), fill=(250, 193, 125, 150))

    # Bin body
    draw.rounded_rectangle((s(116), s(204), s(396), s(402)), radius=s(40), fill=(255, 246, 229, 255))
    draw.rounded_rectangle((s(132), s(220), s(380), s(232)), radius=s(6), fill=(238, 222, 196, 100))

    font = ImageFont.truetype(FONT_BOLD, s(142))
    draw.text((s(256), s(327)), "料", font=font, fill=(23, 63, 56, 255), anchor="mm")
    return image


def render_glossy_corner(mark: Image.Image) -> Image.Image:
    out = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    out.paste(mark, (0, 0), rounded_mask(112))
    return out


def render_maskable(mark: Image.Image, scale: float) -> Image.Image:
    full = gradient((27, 75, 65), (12, 43, 38))
    # Scale the mark into the central safe zone (80% for a maskable icon).
    inset = round(SIZE * (1 - scale) / 2)
    side = SIZE - inset * 2
    inner = mark.resize((side, side), Image.Resampling.LANCZOS)
    mask = Image.new("L", (side, side), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (0, 0, side - 1, side - 1), radius=s(112 * scale), fill=255
    )
    full.paste(inner, (inset, inset), mask)
    return full


def save_png(image: Image.Image, path: Path, size: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    resized = image.resize((size, size), Image.Resampling.LANCZOS)
    resized.save(path, format="PNG", optimize=True)
    print(f"wrote {path.relative_to(ROOT)} ({size}x{size})")


def main() -> None:
    mark = render_mark()
    regular = render_glossy_corner(mark)
    maskable = render_maskable(mark, 0.78)
    apple = render_maskable(mark, 0.88)

    save_png(regular, OUT / "icon-512.png", 512)
    save_png(regular, OUT / "icon-192.png", 192)
    save_png(maskable, OUT / "icon-maskable-512.png", 512)
    save_png(apple, OUT / "apple-touch-icon.png", 180)


if __name__ == "__main__":
    main()
