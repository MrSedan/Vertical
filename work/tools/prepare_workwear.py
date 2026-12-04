"""Convert the Forma scene OBJ from workwear.forma to normalized game shapes."""

import json
import sys
from pathlib import Path

parts = {}
offset = 1
for line in Path(sys.argv[1]).read_text().splitlines():
    tag, *values = line.split()
    if tag == 'o':
        parts[values[0]] = points, faces = [], []
        first = offset
    elif tag == 'v':
        x, y, z = map(float, values)
        points.append([x, z, -y])
        offset += 1
    elif tag == 'f':
        faces.append([int(value) - first for value in values])

for points, _ in parts.values():
    axes = list(zip(*points))
    bounds = [(min(axis), max(axis) - min(axis)) for axis in axes]
    points[:] = [[round((value - low) / span - .5, 5) for value, (low, span) in zip(point, bounds)]
                 for point in points]

lines = [f'  {name}:{json.dumps(part, separators=(",", ":"))},' for name, part in parts.items()]
output = '// Generated from workwear.forma by prepare_workwear.py.\nexport const workwear={\n' + '\n'.join(lines) + '\n};\n'
(Path(__file__).parent.parent / 'assets' / 'workwear.js').write_text(output)
