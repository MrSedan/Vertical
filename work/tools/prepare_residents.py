import json
import math
import subprocess
from pathlib import Path

from PIL import Image

WORK = Path(__file__).resolve().parents[1]


def load_models(pose="walk"):
    source = """
import { residentGeometry, residentParts, residentProfiles, residentSprite, residentSpriteCell } from "./game/residents.ts";
const pose = Bun.argv[1];
const models = residentProfiles.map((_, kind) =>
  Array.from({length: pose === "walk" ? residentSprite.phases : 1}, (_, phase) => {
    const {position, normal, color} = residentGeometry(residentParts(kind, phase, pose)).attributes;
    return Array.from({length: position.count / 3}, (_, i) => {
      const start = i * 9;
      return [...position.array.slice(start, start + 9), ...normal.array.slice(start, start + 3),
        ...color.array.slice(start, start + 3)];
    });
  }),
);
const cells = models.map((frames, kind) => frames.map((_, phase) =>
  Array.from({length: residentSprite.directions}, (_, direction) => residentSpriteCell(kind, phase, direction)),
));
console.log(JSON.stringify({models, cells, ...residentSprite}));
"""
    return json.loads(subprocess.check_output(["bun", "-e", source, pose], cwd=WORK))


def srgb(value):
    channel = 12.92 * value if value < .0031308 else 1.055 * value ** (1 / 2.4) - .055
    return round(min(1, channel) * 255)


def render(triangles, width, height, scale, ground, angle, elevation=0):
    frame = Image.new("RGBA", (width, height))
    pixels = frame.load()
    depth = [float("-inf")] * (width * height)
    sine, cosine = math.sin(angle), math.cos(angle)
    tilt, level = math.sin(elevation), math.cos(elevation)
    for triangle in triangles:
        nx, ny, nz, r, g, b = triangle[9:]
        if (-nx * sine + nz * cosine) * level + ny * tilt <= 0:
            continue
        shade = .61 + .55 * max(0, -.36 * nx + .83 * ny + .42 * nz)
        color = (*map(srgb, (r * shade, g * shade, b * shade)), 255)
        points = []
        for i in (0, 3, 6):
            x, y, z = triangle[i:i + 3]
            forward = -x * sine + z * cosine
            points.append((width / 2 + (x * cosine + z * sine) * scale,
                           ground - (y * level - forward * tilt) * scale,
                           y * tilt + forward * level))
        (ax, ay, az), (bx, by, bz), (cx, cy, cz) = points
        denominator = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(denominator) < 1e-8:
            continue
        for y in range(max(0, math.floor(min(ay, by, cy))), min(height, math.ceil(max(ay, by, cy)))):
            for x in range(max(0, math.floor(min(ax, bx, cx))), min(width, math.ceil(max(ax, bx, cx)))):
                dx, dy = x + .5 - cx, y + .5 - cy
                u = ((by - cy) * dx + (cx - bx) * dy) / denominator
                v = ((cy - ay) * dx + (ax - cx) * dy) / denominator
                w = 1 - u - v
                if min(u, v, w) < -1e-8:
                    continue
                z = u * az + v * bz + w * cz
                index = y * width + x
                if z > depth[index]:
                    pixels[x, y] = color
                    depth[index] = z
    return frame


if __name__ == "__main__":
    data = load_models()
    width, height = data["width"], data["height"]
    directions = data["directions"]
    atlas = Image.new("RGBA", (width * directions * data["columns"],
                             height * data["phases"] * data["rows"]))
    for kind, frames in enumerate(data["models"]):
        for phase, triangles in enumerate(frames):
            for direction, cell in enumerate(data["cells"][kind][phase]):
                angle = direction * math.tau / directions
                frame = render(triangles, width, height, data["pixelsPerUnit"], data["ground"], angle)
                atlas.paste(frame, (cell["column"] * width, cell["row"] * height))
    atlas.save(WORK / "assets" / "RESIDENTS.webp", quality=86, method=4)
