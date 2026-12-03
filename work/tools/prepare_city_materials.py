"""Bake the city material maps used by the distance tiers."""
from pathlib import Path
from PIL import Image, ImageDraw

ASSETS = Path(__file__).resolve().parents[1] / "assets"
atlas = Image.new("RGB", (4096, 4096), (98, 107, 120))
draw = ImageDraw.Draw(atlas)
for row in range(32):
    for column in range(16):
        x, y = column * 256, row * 128
        tone = 83 + (column * 13 + row * 17) % 29
        draw.rectangle((x + 2, y + 2, x + 253, y + 125),
                       fill=(tone, tone + 8, tone + 20), outline=(55, 66, 83), width=3)
        draw.line((x + 6, y + 6, x + 246, y + 6), fill=(143, 156, 169), width=2)
        for bolt in (x + 12, x + 244):
            draw.ellipse((bolt - 3, y + 12, bolt + 3, y + 18), fill=(163, 172, 182))
atlas.save(ASSETS / "CITY_DURASTEEL_4K.webp", quality=88, method=6)

normal = Image.new("RGB", (2048, 2048), (128, 128, 255))
draw = ImageDraw.Draw(normal)
for x in range(0, 2048, 128):
    draw.line((x, 0, x, 2047), fill=(73, 128, 229), width=2)
    draw.line((x + 2, 0, x + 2, 2047), fill=(181, 128, 229), width=2)
for y in range(0, 2048, 64):
    draw.line((0, y, 2047, y), fill=(128, 78, 239), width=2)
    draw.line((0, y + 2, 2047, y + 2), fill=(128, 170, 239), width=2)
normal.save(ASSETS / "CITY_DURASTEEL_2K.webp", lossless=True, method=6)

packed = atlas.resize((512, 512), Image.Resampling.LANCZOS)
packed.putalpha(packed.convert("L").point(lambda value: round(94 - 0.3 * value)))
packed.save(ASSETS / "CITY_DURASTEEL_PACKED.webp", lossless=True, method=6)

emission = Image.new("RGB", (128, 128))
draw = ImageDraw.Draw(emission)
for y in range(3, 128, 8):
    for x in range(2, 128, 12):
        if (x + y * 3) % 11 < 6:
            draw.rectangle((x, y, min(127, x + 5), y + 1), fill=(87, 136, 179))
emission.save(ASSETS / "CITY_DURASTEEL_EMISSIVE.webp", lossless=True, method=6)
