import base64
from pathlib import Path

here = Path(__file__).parent
html = (here / 'index.html').read_text()
style = (here / 'style.css').read_text()
three = (here / 'three.js').read_text().rstrip()
position = three.rfind('export{')
if position < 0:
    raise ValueError('Three.js ES module did not contain its export table.')
exports = three[position + len('export{'):three.index('};', position)]
api = ('BoxGeometry Color Group InstancedBufferAttribute InstancedMesh Mesh MeshBasicMaterial Object3D '
       'PerspectiveCamera RepeatWrapping ShaderMaterial SphereGeometry SRGBColorSpace TextureLoader '
       'Vector3 WebGLRenderer Scene BackSide Float32BufferAttribute BufferGeometry BufferAttribute MeshLambertMaterial HemisphereLight DirectionalLight Sprite SpriteMaterial WebGLRenderTarget DepthTexture UnsignedIntType OrthographicCamera MeshDepthMaterial Matrix4 Vector2 PlaneGeometry').split()
aliases = {part.split(' as ')[-1]: part.split(' as ')[0] for part in exports.split(',')}
three_object = 'return {' + ','.join(key+':'+aliases[key] for key in api) + '};'
notice = (here / 'three-license.txt').read_text().replace('*/','* /')
library = '/*\n'+notice+'\n*/\nconst THREE = (() => {\n'+three[:position]+three_object+'\n})();\n'
game = '\n'.join((here / file).read_text() for file in ('asset-meshes.js','street-assets.js','modular-assets.js','world.js','geometry.js','shafts.js','structure.js','layout.js','concourses.js','city-districts.js','districts.js','themed-districts.js','landmarks.js','preferences.js','software.js','render.js','horizon.js','orbit.js','effects.js','residents.js','inhabitants.js','city-interiors.js','interiors.js','transit.js','play.js','panels.js'))
for asset in ('CONCRETE','METAL','PANEL','FACADE','ASPHALT','SIGN','WALK'):
    game = game.replace('@' + asset + '@', base64.b64encode((here / (asset + '.webp')).read_bytes()).decode())
game = game.replace('@AMBIENCE@', base64.b64encode((here / 'ambience.ogg').read_bytes()).decode())
if '</script' in (game+library).lower():
    raise ValueError('Inline script contains a closing script tag.')
script = library + '''
try {
''' + game + '''
} catch (error) {
  console.error(error);
  const button = document.getElementById("start");
  button.textContent = "Для запуска нужен WebGL 2";
  button.disabled = true;
}
'''
output = here.parent / 'dist' / 'index.html'
output.write_text(html.replace('/* STYLE */',style).replace('/* SCRIPT */',script))
(here / 'check.mjs').write_text(script)
