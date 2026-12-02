import bpy
import sys
import json
from pathlib import Path

root = Path(__file__).parent.parent
glb = sys.argv[sys.argv.index('--') + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
scene = bpy.context.scene
source = next(o for o in scene.objects if o.type == 'MESH')
action = next(a for a in bpy.data.actions if a.frame_range[1] > a.frame_range[0])
first, last = map(float, action.frame_range)
frames = []
triangles = None
for i in range(8):
    frame = first + i * (last-first)/8
    scene.frame_set(int(frame), subframe=frame-int(frame))
    mesh = source.evaluated_get(bpy.context.evaluated_depsgraph_get())
    positions = [list(mesh.matrix_world @ v.co) for v in mesh.data.vertices]
    frames.append(positions)
    if triangles is None:
        mesh.data.calc_loop_triangles()
        triangles = [list(t.vertices) for t in mesh.data.loop_triangles]
average = frames[0]
center = [(min(p[i] for p in average) + max(p[i] for p in average))/2 for i in range(2)]
floor = min(p[2] for frame in frames for p in frame)
top = max(p[2] for frame in frames for p in frame)
scale=1.77/(top-floor)
frames = [[[round((p[0]-center[0])*scale,5),round((p[2]-floor)*scale,5),round(-(p[1]-center[1])*scale,5)] for p in frame] for frame in frames]
print('BAKED', action.name, first, last, len(average), len(triangles), [len(set(tuple(p) for p in frame)) for frame in frames], len(set(str(f) for f in frames)))
(root / 'character_raw.json').write_text(json.dumps({'frames':frames,'triangles':triangles},separators=(',',':')))
