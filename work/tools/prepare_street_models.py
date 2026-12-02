import json
import sys
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from PIL import Image

MODELS = {
    "propPipeBend": "pipe-bend",
    "propPipe": "pipe",
    "propContainer": "container-tall",
    "propCargo": "container-wide",
    "propDisplay": "display-wall-wide",
    "propDoor": "wall-door-wide",
    "propBarrier": "structure-barrier",
    "propBalcony": "balcony-rail-center",
    "propStair": "stairs-small-edge-handrail",
    "propPanel": "wall-detail",
    "propBench": "table-inset-small",
    "propTerminal": "computer-system",
}


def convert(archive, name, texture):
    vertices, uv, faces, paints = [], [], [], []
    seen_faces = set()
    source = archive.read(f"Models/OBJ format/{name}.obj").decode()
    for line in source.splitlines():
        tags = line.split()
        if not tags:
            continue
        if tags[0] == "v":
            vertices.append([float(n) for n in tags[1:4]])
        if tags[0] == "vt":
            uv.append([float(n) for n in tags[1:3]])
        if tags[0] != "f":
            continue
        indices = [part.split("/") for part in tags[1:]]
        face = tuple(int(point[0]) - 1 for point in indices)
        coordinates = [uv[int(point[1]) - 1] for point in indices if point[1]]
        if coordinates:
            u, v = [sum(column) / len(column) for column in zip(*coordinates)]
            x = max(0, min(texture.width - 1, int(u * texture.width)))
            y = max(0, min(texture.height - 1, int((1 - v) * texture.height)))
            paint = tuple(round(channel / 255, 4) for channel in texture.getpixel((x, y)))
        else:
            paint = (0.75, 0.80, 0.80)
        key = (face, paint)
        if key in seen_faces:
            continue
        seen_faces.add(key)
        faces.append(face)
        paints.append(paint)
    axes = list(zip(*vertices))
    low, high = map(min, axes), map(max, axes)
    bounds = [(a, max(b - a, 1e-6)) for a, b in zip(low, high)]
    points = [[round((axis - origin) / scale - 0.5, 5) for axis, (origin, scale) in zip(v, bounds)] for v in vertices]
    return [points, faces, paints]


with ZipFile(sys.argv[1]) as archive:
    image_path = next(item for item in archive.namelist() if item.startswith("Models/OBJ format/") and item.endswith("colormap.png"))
    colors = Image.open(BytesIO(archive.read(image_path))).convert("RGB")
    modular = sys.argv[2:] == ["modular"]
    selected = {"propConduit": "cables", "propRibs": "template-wall-detail-a"} if modular else MODELS
    props = {key: convert(archive, name, colors) for key, name in selected.items()}
    text = 'import { models } from "./asset-meshes.js";\n\nObject.assign(models, ' + json.dumps(props, separators=(",", ":")) + ");\n"
    output = "modular-assets.js" if modular else "street-assets.js"
    (Path(__file__).parent.parent / "assets" / output).write_text(text)
