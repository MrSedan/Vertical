from pathlib import Path
from zipfile import ZipFile
from io import BytesIO
from PIL import Image, ImageDraw, ImageFont, ImageEnhance
import json

root = Path(__file__).parent.parent
asset_dir = root / 'assets'
facade_zip = ZipFile(root / 'facade.zip')
textures = {
    'FACADE': Image.open(BytesIO(facade_zip.read('Facade001_1K-JPG_Color.jpg'))),
    'ASPHALT': Image.open(root / 'road.jpg'),
}
for asset, image in textures.items():
    image.convert('RGB').resize((512, 512), Image.Resampling.LANCZOS).save(asset_dir / (asset + '.webp'), quality=84)

signs = Image.new('RGB', (1024, 512), '#111f25')
d = ImageDraw.Draw(signs)
filepath = '/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf'
for i, (name, sub, ink) in enumerate((
    ('НИЖНИЙ ТРАНЗИТ', 'ЛИНИЯ 01     /     ОБЩЕСТВЕННЫЙ ПЕРЕХОД', '#ffcd8b'),
    ('ТЕПЛОСЕТЬ', 'РЕМОНТ   ·   СЕРВИС   ·   РАСПРЕДЕЛЕНИЕ', '#9dede0'),
    ('СЕКТОР 07', 'ГРУЗОВОЙ ДВОР    /    ВХОД С УЛИЦЫ', '#ebaf7c'),
    ('↓  НИЗИНЫ', '0 М   /   ПЛОЩАДКА АЭРОКАРОВ', '#a8e7d8'),
)):
    x, y = 512 * (i % 2), 256 * (i // 2)
    d.rectangle((x+3,y+3,x+508,y+252),fill='#263840',outline=ink,width=4)
    d.rectangle((x+13,y+15,x+499,y+229),fill='#111d22')
    d.rectangle((x+24,y+31,x+487,y+38),fill=ink)
    d.rectangle((x+24,y+215,x+487,y+220),fill=ink)
    font=ImageFont.truetype(filepath,53 if len(name)>12 else 65)
    subfont=ImageFont.truetype(filepath,15)
    for k in range(7):
        left=x+29+k*22
        d.line((left,y+190,left+11,y+178),fill='#405963',width=2)
    d.text((x+256,y+105),name,font=font,fill=ink,anchor='mm')
    d.text((x+256,y+157),sub,font=subfont,fill='#afc2c0',anchor='mm')
signs.save(asset_dir / 'SIGN.webp',quality=93)

def convert_obj(archive, name, reverse=False):
    points=[]
    polygons=[]
    paints=[]
    colors={}
    material=None
    for line in archive.read('Models/' + name + '.mtl').decode().splitlines():
        p=line.split()
        if p and p[0]=='newmtl':
            material=p[1]
        if p and p[0]=='Kd':
            colors[material]=[float(n) for n in p[1:4]]
    for line in archive.read('Models/' + name + '.obj').decode().splitlines():
        p=line.split()
        if not p:
            continue
        if p[0]=='usemtl':
            material=p[1]
        if p[0]=='v':
            points.append([float(n) for n in p[1:4]])
        if p[0]=='f':
            f=[int(v.split('/')[0])-1 for v in p[1:]]
            polygons.append(f)
            paints.append(colors.get(material, [.64,.66,.68]))
    axes=list(zip(*points))
    lo=list(map(min,axes))
    hi=list(map(max,axes))
    points=[[round(((v-lo[i])/(hi[i]-lo[i])-.5) * (-1 if reverse and i in (0,2) else 1),5) for i,v in enumerate(p)] for p in points]
    return [points,polygons,paints]

with ZipFile(root / 'kenney.zip') as kenney:
    assets = {'module':convert_obj(kenney,'consoleScreen'), 'concourse':convert_obj(kenney,'buildingCorridorOpenEnd'),
              'speeder':convert_obj(kenney,'spaceCraft3',True), 'shuttle':convert_obj(kenney,'spaceCraft4',True)}
(asset_dir/'asset-meshes.js').write_text('const models = '+json.dumps(assets,separators=(',',':'))+';\n\nexport { models };\n')
