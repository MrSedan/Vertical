"""Regenerate the game meshes with Forma. Pass a directory to save quad previews."""

import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile


def read_obj(path, colors, lofts):
    points, faces, paints = [], [], []
    for line in path.read_text().splitlines():
        tag, *values = line.split()
        if tag == "o":
            part = values[0]
        elif tag == "v":
            x, y, z = map(float, values)
            points.append((x, z, -y))
        elif tag == "f":
            face = [int(value) - 1 for value in values]
            if part in lofts:
                # Loft sides can twist. Both renderers need a plane per face.
                polygons = [[face[0], a, b] for a, b in zip(face[1:], face[2:])]
            else:
                polygons = [face]
            faces.extend(polygons)
            paints.extend([colors[part]] * len(polygons))

    bounds = [(min(axis), max(axis) - min(axis)) for axis in zip(*points)]
    points = [[round((value - low) / span - .5, 5) for value, (low, span) in zip(point, bounds)]
              for point in points]
    return points, faces, paints


tools = Path(__file__).parent
source = (tools / "environment-models.forma").read_text()
common, *models = re.split(r"^# model: ", source, flags=re.MULTILINE)
previews = Path(sys.argv[1]) if len(sys.argv) > 1 else None
assets = {}

with tempfile.TemporaryDirectory() as temp:
    obj = Path(temp) / "model.obj"
    for model in models:
        name, script = model.split("\n", 1)
        colors = {part: [float(value) for value in rgb.split(",")]
                  for part, rgb in re.findall(r"^(\w+) = .*color=\(([^)]+)\)", script, re.MULTILINE)}
        lofts = set(re.findall(r"^(\w+) = loft\(", script, re.MULTILINE))
        command = ["bunx", "forma-3d@0.4.5", "eval", "--strict", "--scene", "--out", str(obj)]
        if previews:
            previews.mkdir(parents=True, exist_ok=True)
            command += ["--render", str(previews / f"{name}.png"), "--size", "512"]
        subprocess.run(command, input=common + script, text=True, check=True)
        assets[name] = read_obj(obj, colors, lofts)

lines = [f"  {name}:{json.dumps(model, separators=(',', ':'))}," for name, model in assets.items()]
output = "// Generated from environment-models.forma by prepare_environment_models.py.\n"
output += "export const environmentModels={\n" + "\n".join(lines) + "\n};\n"
(tools.parent / "assets" / "environment-models.js").write_text(output)
