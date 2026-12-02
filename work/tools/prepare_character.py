from pathlib import Path
import base64
import json
import numpy as np
from PIL import Image

root = Path(__file__).parent.parent
asset_dir = root / 'assets'
mesh = json.loads((root / 'character_raw.json').read_text())
frames = np.array(mesh['frames'], dtype=np.float64)
triangles = np.array(mesh['triangles'], dtype=int)
_, order, inverse = np.unique(frames.transpose(1,0,2).reshape(len(frames[0]),-1), axis=0, return_index=True, return_inverse=True)
frames = frames[:,order,:]
triangles = inverse[triangles]
palette = np.array([[.25,.36,.38],[.40,.41,.42],[.61,.71,.64],[.18,.25,.27],[.65,.53,.42]])
rest = frames[0]
colors = np.full((len(rest),),4)
colors[rest[:,1]<1.4] = 2
colors[rest[:,1]<.94] = 0
colors[rest[:,1]<.27] = 3
colors[(rest[:,1]>.98) & (np.abs(rest[:,0])>.19)] = 1
colors[(rest[:,1]>1.44) & (rest[:,1]<1.60)] = 3
vertex_colors = palette[colors]
def encode(array):
    return base64.b64encode(array.tobytes()).decode('ascii')
data = dict(
    frames=len(frames),
    vertices=len(frames[0]),
    positions=encode((frames*10000).round().astype('<i2')),
    indices=encode(triangles.astype('<u2')),
    colors=encode((vertex_colors*255).round().astype('u1')),
)
(asset_dir / 'walk-model.js').write_text('const walkingAsset='+json.dumps(data,separators=(',',':'))+';\n')

width,height=68,96
atlas = Image.new('RGBA',(width*8,height*len(frames)))
for phase, frame in enumerate(frames):
    for direction in range(8):
        angle = direction*np.pi/4
        basis = np.array([[np.cos(angle),0,np.sin(angle)],[0,1,0],[-np.sin(angle),0,np.cos(angle)]]).T
        local = frame @ basis
        xy = local[:,:2]*46*np.array([1,-1])+[width/2,height-4]
        zbuffer = np.full((height,width),-np.inf)
        pixels = np.zeros((height,width,4),dtype='uint8')
        for tri in triangles:
            a,b,c = xy[tri]
            den = (b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
            if abs(den) < .02:
                continue
            minx,miny = np.maximum(0,np.floor(xy[tri].min(axis=0)).astype(int))
            maxx,maxy = np.minimum([width-1,height-1],np.ceil(xy[tri].max(axis=0)).astype(int))
            if minx > maxx or miny > maxy:
                continue
            yy,xx=np.mgrid[miny:maxy+1,minx:maxx+1]+.5
            u=((b[1]-c[1])*(xx-c[0])+(c[0]-b[0])*(yy-c[1]))/den
            v=((c[1]-a[1])*(xx-c[0])+(a[0]-c[0])*(yy-c[1]))/den
            w=1-u-v
            z=u*local[tri[0],2]+v*local[tri[1],2]+w*local[tri[2],2]
            view=zbuffer[miny:maxy+1,minx:maxx+1]
            mask = (u>=-.00001) & (v>=-.00001) & (w>=-.00001) & (z>view)
            if not mask.any():
                continue
            view[mask] = z[mask]
            shade = np.cross(local[tri[1]]-local[tri[0]],local[tri[2]]-local[tri[0]])
            light = (.64 + .40 * max(0, np.dot(shade, [.4,.7,.5]) / max(np.linalg.norm(shade),.00001)))
            result = np.clip(vertex_colors[tri].mean(axis=0) * (light*255), 0, 255).astype('uint8')
            color = pixels[miny:maxy+1,minx:maxx+1]
            color[mask] = [*result,255]
        atlas.paste(Image.fromarray(pixels), (direction*width, phase*height))
atlas.save(asset_dir / 'WALK.webp',quality=84,method=4)
