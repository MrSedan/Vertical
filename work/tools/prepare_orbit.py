"""Generate the city lights sampled by both orbit renderers."""
import math
import random
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

SIZE = 1536
rng = random.Random(4748)


def rgb(strength):
    return tuple(round(min(255, strength * c)) for c in (1, .61, .28))


def make_city():
    lights = Image.new("RGB", (SIZE, SIZE))
    draw = ImageDraw.Draw(lights)
    hubs = []
    for _ in range(1200):
        x, y = (rng.uniform(.03, .97) for _ in range(2))
        if (x - .5) ** 2 + (y - .5) ** 2 > .24:
            continue
        if any(math.hypot(x - u, y - v) < max(.035, radius * .57) for u, v, radius in hubs):
            continue
        radius = rng.uniform(.020, .071) * rng.uniform(.38, 1)
        hubs.append((x, y, radius))

    for x, y, radius in hubs:
        px, py = x * SIZE, y * SIZE
        angle = rng.uniform(-math.pi, math.pi)
        cos, sin = math.cos(angle), math.sin(angle)
        outline = radius * SIZE
        for _ in range(round(10 * outline)):
            u, v = rng.uniform(-outline, outline), rng.uniform(-outline, outline)
            falloff = 1 - math.hypot(u, v) / outline
            if falloff < 0 or rng.random() > .38 + falloff:
                continue
            intensity = (29 + 160 * falloff ** .68) * rng.uniform(.22, 1)
            u, v = round(u / 2.4) * 2.4, round(v / 1.8) * 1.8
            a, b = px + u * cos + v * sin, py - u * sin + v * cos
            draw.line(((a, b), (a + cos * 1.3, b - sin * 1.3)), fill=rgb(intensity))

    links = set()
    for i, (x, y, radius) in enumerate(hubs):
        px, py, r = x * SIZE, y * SIZE, radius * SIZE
        neighbors = sorted(
            (math.dist((x, y), (u, v)), j, u, v)
            for j, (u, v, _) in enumerate(hubs) if j != i
        )
        for distance, j, u, v in neighbors[:3 if r > 39 else 2]:
            link = min(i, j), max(i, j)
            if distance > .19 or link in links:
                continue
            links.add(link)
            bx, by = u * SIZE, v * SIZE
            bend = rng.uniform(.24, .76)
            mx = px + (bx - px) * bend
            my = py + (by - py) * (1 - bend)
            draw.line(((px, py), (mx, my), (bx, by)), fill=rgb(rng.uniform(53, 146)), width=1 if r < 40 else 2)
        if r < 20:
            continue
        for scale in ([.21, .43, .69] if r > 45 else [.29, .57]):
            ring = r * scale
            tilt = rng.randrange(360)
            draw.arc((px-ring, py-ring, px+ring, py+ring), tilt, tilt+rng.randrange(245, 359),
                     fill=rgb(rng.uniform(102, 207)), width=1 if r < 42 else 2)
        draw.ellipse((px-1.6, py-1.6, px+1.6, py+1.6), fill=rgb(231))

    bloom = lights.filter(ImageFilter.GaussianBlur(2.4))
    return ImageChops.add(lights, bloom, scale=1, offset=0)


if __name__ == "__main__":
    path = Path(__file__).resolve().parents[1] / "assets" / "ORBIT.webp"
    make_city().save(path, quality=91, method=5)
