// Builds the simulated box's game art the way a real Steam library has it: for each game a
// 600x900 capsule, a hero with no text in it, and a transparent logo (Steam's library asset
// spec: https://partner.steamgames.com/doc/store/assets/libraryassets).
//
// Sources, all free to reuse:
// - Photos: 360° HDRI panoramas from Poly Haven, CC0 (https://polyhaven.com/license). Each view
//   below is a camera pointed into one panorama, then colour graded. The files are downloaded
//   once into --cache from dl.polyhaven.org, the same address the site's download button uses.
// - Logos: set in OFL-1.1 fonts from the @fontsource packages (dev dependencies).
// Game names are made up for Couch.
//
// Run from ui/: node scripts/make_art.mjs --cache <folder for the downloads>
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', '..', 'couchd', 'sim_assets', 'art');
const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const cache = resolve(arg('--cache', join(here, '..', '..', '.art-cache')));
const only = arg('--only', '');
mkdirSync(out, { recursive: true });
mkdirSync(cache, { recursive: true });

// grade: [exposure, contrast, saturation], shadows tint, highlights tint (0..1 rgb), vignette strength
// logo: font package, family, weight, size (px at 1280 wide), colours, extra CSS
const GAMES = [
  { key: 'lantern-drift', title: 'Lantern Drift', pano: 'satara_night', hero: [95, 6, 92], cap: [88, 10, 52], grade: [0.95, 1.1, 1.0], lo: [0.02, 0.05, 0.16], hi: [1.0, 0.78, 0.5], vig: 0.55,
    logo: { pkg: 'cinzel', family: 'Cinzel', weight: 700, size: 190, fill: 'linear-gradient(180deg,#fff6df,#ffc76b 70%,#e39a3b)', stroke: 'rgba(40,20,0,.35)', spacing: '0.04em' } },
  { key: 'orbit-garden', title: 'Orbit Garden', pano: 'dikhololo_night', hero: [28, 12, 95], cap: [38, 14, 50], grade: [1.35, 1.08, 1.2], lo: [0.0, 0.08, 0.12], hi: [0.7, 1.0, 0.85], vig: 0.5,
    logo: { pkg: 'comfortaa', family: 'Comfortaa', weight: 700, size: 180, fill: 'linear-gradient(180deg,#f2fff7,#9af5c0)', stroke: 'rgba(0,40,30,.75)', spacing: '-0.01em' } },
  { key: 'tidebreaker', title: 'Tidebreaker', pano: 'small_harbor_01', hero: [18, -4, 96], cap: [24, -6, 48], grade: [0.78, 1.22, 1.0], lo: [0.0, 0.07, 0.14], hi: [1.0, 0.86, 0.66], vig: 0.45,
    logo: { pkg: 'bebas-neue', family: 'Bebas Neue', weight: 400, size: 300, fill: 'linear-gradient(180deg,#ffffff,#bfe8ff)', stroke: 'rgba(0,20,40,.45)', spacing: '0.06em' } },
  { key: 'kettle-and-crown', title: 'Kettle & Crown', pano: 'old_hall', hero: [8, 6, 96], cap: [4, 6, 52], grade: [0.92, 1.15, 0.9], lo: [0.12, 0.04, 0.06], hi: [1.0, 0.82, 0.6], vig: 0.6,
    logo: { pkg: 'playfair-display', family: 'Playfair Display', weight: 900, size: 170, fill: 'linear-gradient(180deg,#fff1cf,#e8b860 60%,#b07a2a)', stroke: 'rgba(50,20,0,.5)', spacing: '0', italic: true } },
  { key: 'night-shift-diner', title: 'Night Shift Diner', pano: 'rooftop_night', hero: [-24, 4, 92], cap: [-30, 6, 50], grade: [1.2, 1.15, 1.35], lo: [0.08, 0.0, 0.16], hi: [1.0, 0.55, 0.85], vig: 0.55,
    logo: { pkg: 'pacifico', family: 'Pacifico', weight: 400, size: 170, fill: 'linear-gradient(180deg,#ffffff,#ffc2e4)', stroke: 'rgba(120,0,70,.55)', glow: '#ff4fb0' } },
  { key: 'pocket-rally', title: 'Pocket Rally', pano: 'evening_road_01', hero: [-24, -6, 98], cap: [-24, -10, 56], grade: [1.0, 1.2, 1.15], lo: [0.05, 0.05, 0.12], hi: [1.0, 0.75, 0.45], vig: 0.45,
    logo: { pkg: 'racing-sans-one', family: 'Racing Sans One', weight: 400, size: 210, fill: 'linear-gradient(180deg,#fff7e6,#ffb347 55%,#ff6a1a)', stroke: 'rgba(60,10,0,.6)', skew: -8 } },
  { key: 'hollow-pines', title: 'Hollow Pines', pano: 'misty_pines', hero: [0, 6, 96], cap: [12, 8, 52], grade: [0.9, 1.2, 0.7], lo: [0.02, 0.06, 0.06], hi: [0.86, 0.95, 0.9], vig: 0.6,
    logo: { pkg: 'im-fell-english-sc', family: 'IM Fell English SC', weight: 400, size: 200, fill: 'linear-gradient(180deg,#ffffff,#dfe8dc)', stroke: 'rgba(0,20,10,.75)', spacing: '0.05em' } },
  { key: 'starfold-tactics', title: 'Starfold Tactics', pano: 'moonless_golf', hero: [36, 14, 92], cap: [40, 18, 50], grade: [1.15, 1.35, 1.1], lo: [0.0, 0.03, 0.14], hi: [0.75, 0.85, 1.0], vig: 0.5,
    logo: { pkg: 'orbitron', family: 'Orbitron', weight: 900, size: 150, fill: 'linear-gradient(180deg,#ffffff,#a9bfff)', stroke: 'rgba(10,20,80,.5)', spacing: '0.08em' } },
  { key: 'mossy-kingdom', title: 'Mossy Kingdom', pano: 'forest_slope', hero: [30, 2, 96], cap: [20, 4, 52], grade: [1.0, 1.12, 1.2], lo: [0.02, 0.08, 0.04], hi: [1.0, 0.95, 0.7], vig: 0.5,
    logo: { pkg: 'fredoka', family: 'Fredoka', weight: 700, size: 190, fill: 'linear-gradient(180deg,#fbffe8,#c8f07a 60%,#7fbf3a)', stroke: 'rgba(20,50,0,.6)' } },
  { key: 'bubble-bakers', title: 'Bubble Bakers', pano: 'fireplace', hero: [12, -8, 100], cap: [14, -10, 56], grade: [1.6, 1.05, 1.05], lo: [0.1, 0.04, 0.08], hi: [1.0, 0.8, 0.7], vig: 0.5,
    logo: { pkg: 'lilita-one', family: 'Lilita One', weight: 400, size: 200, fill: 'linear-gradient(180deg,#ffffff,#ffd1e6 55%,#ff8fc0)', stroke: 'rgba(110,20,60,.6)' } },
  { key: 'iron-meadow', title: 'Iron Meadow', pano: 'industrial_pipe_and_valve_01', hero: [62, 2, 96], cap: [62, 2, 52], grade: [0.9, 1.25, 0.6], lo: [0.04, 0.05, 0.07], hi: [1.0, 0.82, 0.55], vig: 0.6,
    logo: { pkg: 'black-ops-one', family: 'Black Ops One', weight: 400, size: 190, fill: 'linear-gradient(180deg,#f4efe4,#d9b45e 60%,#9c7a2f)', stroke: 'rgba(30,20,0,.6)', spacing: '0.02em' } },
  { key: 'skyline-sprint', title: 'Skyline Sprint', pano: 'canary_wharf', hero: [48, 18, 96], cap: [62, 26, 52], grade: [1.0, 1.2, 1.1], lo: [0.02, 0.04, 0.14], hi: [1.0, 0.82, 0.62], vig: 0.45,
    logo: { pkg: 'russo-one', family: 'Russo One', weight: 400, size: 180, fill: 'linear-gradient(180deg,#ffffff,#ffd166)', stroke: 'rgba(40,20,80,.55)', skew: -10, spacing: '0.01em' } },
  { key: 'comet-quest', title: 'Comet Quest', pano: 'the_sky_is_on_fire', hero: [14, 10, 98], cap: [14, 14, 54], grade: [1.05, 1.15, 1.2], lo: [0.06, 0.02, 0.12], hi: [1.0, 0.7, 0.45], vig: 0.5,
    logo: { pkg: 'bungee', family: 'Bungee', weight: 400, size: 170, fill: 'linear-gradient(180deg,#fff3d6,#ffa94d 60%,#ff5e3a)', stroke: 'rgba(60,10,30,.6)' } },
  { key: 'brick-bandits', title: 'Brick Bandits', pano: 'potsdamer_platz', hero: [16, 20, 96], cap: [18, 24, 54], grade: [1.0, 1.2, 0.85], lo: [0.12, 0.03, 0.04], hi: [1.0, 0.85, 0.75], vig: 0.55,
    logo: { pkg: 'righteous', family: 'Righteous', weight: 400, size: 190, fill: 'linear-gradient(180deg,#ffffff,#ffb4a8)', stroke: 'rgba(90,10,10,.6)' } },
  { key: 'pixel-knight', title: 'Pixel Knight', pano: 'circus_arena', hero: [0, 8, 96], cap: [0, 10, 54], grade: [0.9, 1.15, 1.05], lo: [0.05, 0.02, 0.1], hi: [1.0, 0.9, 0.78], vig: 0.55,
    logo: { pkg: 'press-start-2p', family: "'Press Start 2P'", weight: 400, size: 84, fill: 'linear-gradient(180deg,#ffffff,#bfd8ff)', stroke: 'rgba(10,20,70,.7)', spacing: '0.02em' } },
  { key: 'space-mole', title: 'Space Mole', pano: 'kloppenheim_06', hero: [12, -2, 96], cap: [12, -4, 54], grade: [1.0, 1.2, 1.25], lo: [0.1, 0.02, 0.14], hi: [1.0, 0.7, 0.4], vig: 0.5,
    logo: { pkg: 'righteous', family: 'Righteous', weight: 400, size: 190, fill: 'linear-gradient(180deg,#fff8d6,#ffd34d 60%,#ff9a2e)', stroke: 'rgba(60,20,60,.6)' } },
];

async function download(name) {
  const file = join(cache, `${name}.jpg`);
  if (existsSync(file)) return file;
  const url = `https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/${name}.jpg`;
  const res = await fetch(url, { headers: { 'User-Agent': 'couch-art-build/1.0' } });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return file;
}

// A pinhole camera inside the panorama, plus a colour grade. Runs in the page.
const RENDER = `
async function render(src, w, h, yaw, pitch, hfov, grade, lo, hi, vig) {
  const img = new Image(); img.src = src; await img.decode();
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const gl = c.getContext('webgl2', { preserveDrawingBuffer: true });
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\\nin vec2 a; out vec2 v; void main(){ v=a; gl_Position=vec4(a,0.,1.); }'));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, \`#version 300 es
  precision highp float; in vec2 v; out vec4 o; uniform sampler2D t; uniform vec2 res; uniform float yaw, pitch, fov; uniform vec3 g, lo, hi; uniform float vig;
  const float PI = 3.14159265;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
  vec3 sampleDir(vec3 d){ float u = 0.5 + atan(d.x, -d.z) / (2.0*PI); float vv = 0.5 - asin(clamp(d.y,-1.,1.)) / PI; return texture(t, vec2(u, vv)).rgb; }
  void main(){
    float f = 1.0 / tan(fov * 0.5);
    vec2 q = v * vec2(1.0, res.y / res.x);
    vec3 d = normalize(vec3(q.x, q.y, -f));
    float cp = cos(pitch), sp = sin(pitch); d = vec3(d.x, d.y*cp - d.z*sp, d.y*sp + d.z*cp);
    float cy = cos(yaw), sy = sin(yaw); d = vec3(d.x*cy - d.z*sy, d.y, d.x*sy + d.z*cy);
    vec3 col = sampleDir(d);
    // a soft glow from the bright parts, so lights bloom like a render
    vec3 glow = vec3(0.0);
    for (int i = 0; i < 8; i++) { float a = float(i) * 0.785; vec3 e = normalize(d + 0.012 * vec3(cos(a), sin(a), 0.0)); vec3 s = sampleDir(e); glow += max(s - 0.82, 0.0); }
    col += glow * 0.14;
    col *= g.x;
    col = (col - 0.5) * g.y + 0.5;
    float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(l), col, g.z);
    col = mix(col * (0.55 + lo * 0.9), col, smoothstep(0.0, 0.6, l));
    col = mix(col, col * (0.6 + hi * 0.5), smoothstep(0.45, 1.0, l));
    vec2 uv = v * 0.5 + 0.5;
    float r = length((uv - 0.5) * vec2(1.0, res.y / res.x * 1.4));
    col *= 1.0 - vig * smoothstep(0.35, 0.95, r);
    col += (hash(uv * res) - 0.5) * 0.025;
    o = vec4(clamp(col, 0.0, 1.0), 1.0);
  }\`));
  gl.linkProgram(p); gl.useProgram(p);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  const u = (n) => gl.getUniformLocation(p, n);
  gl.uniform2f(u('res'), w, h); gl.uniform1f(u('yaw'), yaw * Math.PI / 180); gl.uniform1f(u('pitch'), pitch * Math.PI / 180); gl.uniform1f(u('fov'), hfov * Math.PI / 180);
  gl.uniform3fv(u('g'), grade); gl.uniform3fv(u('lo'), lo); gl.uniform3fv(u('hi'), hi); gl.uniform1f(u('vig'), vig);
  gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  return c.toDataURL('image/jpeg', 0.8);
}`;

const fontFace = (g) => {
  const dir = join(here, '..', 'node_modules', '@fontsource', g.logo.pkg, 'files');
  const w = g.logo.weight;
  const name = `${g.logo.pkg}-latin-${w}-${g.logo.italic ? 'italic' : 'normal'}.woff2`;
  const file = existsSync(join(dir, name)) ? name : `${g.logo.pkg}-latin-${w}-normal.woff2`;
  return `@font-face{font-family:${g.logo.family};src:url(data:font/woff2;base64,${readFileSync(join(dir, file)).toString('base64')}) format('woff2');font-weight:${w};font-style:${g.logo.italic ? 'italic' : 'normal'}}`;
};

const logoHtml = (g) => {
  const L = g.logo;
  const glow = L.glow ? `filter:drop-shadow(0 0 18px ${L.glow}) drop-shadow(0 0 40px ${L.glow}88);` : 'filter:drop-shadow(0 5px 0 rgba(0,0,0,.4)) drop-shadow(0 0 26px rgba(0,0,0,.6)) drop-shadow(0 14px 24px rgba(0,0,0,.45));';
  return `<style>${fontFace(g)} body{margin:0;background:transparent} #box{width:1280px;height:720px;display:flex;align-items:center;justify-content:center}
  #logo{font-family:${L.family};font-weight:${L.weight};font-style:${L.italic ? 'italic' : 'normal'};font-size:${L.size}px;line-height:.95;letter-spacing:${L.spacing ?? '0'};text-align:center;max-width:var(--mw,1180px);
  padding:40px 50px;${glow}transform:skewX(${L.skew ?? 0}deg)}
  #logo span{background:${L.fill};-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-stroke:${Math.round(L.size / 40)}px ${L.stroke};paint-order:stroke fill}</style>
  <div id="box"><div id="logo" style="--mw:${g.title.length > 9 ? Math.round(L.size * 5.2) + 'px' : '1180px'}"><span>${g.title.replace('&', '&amp;')}</span></div></div>`;
};

const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--allow-file-access-from-files'] });
const page = await b.newPage({ viewport: { width: 1920, height: 1080 } });
const work = join(cache, '_work.html');
writeFileSync(work, `<!doctype html><script>${RENDER}</script>`);
for (const g of GAMES) {
  if (only && !only.split(',').includes(g.key)) continue;
  const pano = await download(g.pano);
  const dir = join(out, g.key);
  mkdirSync(dir, { recursive: true });
  await page.goto('file://' + work);
  const src = 'file://' + pano;
  const shot = async (w, h, [yaw, pitch, fov]) => Buffer.from((await page.evaluate(([a, w, h, y, p, f, gr, lo, hi, vig]) => window.render(a, w, h, y, p, f, gr, lo, hi, vig), [src, w, h, yaw, pitch, fov, g.grade, g.lo, g.hi, g.vig])).split(',')[1], 'base64');
  writeFileSync(join(dir, 'hero.jpg'), await shot(1920, 620, g.hero));
  const capBg = await shot(600, 900, g.cap);

  // Logo: transparent PNG, cropped to the lettering.
  const lp = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await lp.setContent(logoHtml(g));
  await lp.evaluate(async () => { await document.fonts.ready; const el = document.getElementById('logo'); let s = parseFloat(getComputedStyle(el).fontSize); while ((el.scrollWidth > 1180 || el.offsetHeight > 700) && s > 20) { s -= 4; el.style.fontSize = s + 'px'; } });
  const raw = await lp.locator('#logo').screenshot({ omitBackground: true });
  // Trim to the lettering (plus a little room for its shadow), so it lines up with text beside it.
  const logo = Buffer.from((await lp.evaluate(async (src) => {
    const img = new Image(); img.src = src; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 24) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const m = 10; x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(c.width - 1, x1 + m); y1 = Math.min(c.height - 1, y1 + m);
    const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
    o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
    return o.toDataURL('image/png');
  }, 'data:image/png;base64,' + raw.toString('base64'))).split(',')[1], 'base64');
  writeFileSync(join(dir, 'logo.png'), logo);
  await lp.close();

  // Capsule: the art, a scrim at the bottom so the logo always reads, the logo on top.
  const cp = await b.newPage({ viewport: { width: 600, height: 900 } });
  await cp.setContent(`<body style="margin:0"><div style="position:relative;width:600px;height:900px;overflow:hidden">
    <img src="data:image/jpeg;base64,${capBg.toString('base64')}" style="position:absolute;inset:0;width:100%;height:100%">
    <div style="position:absolute;inset:auto 0 0 0;height:55%;background:linear-gradient(to top,rgba(0,0,0,.78),rgba(0,0,0,.45) 45%,transparent)"></div>
    <img src="data:image/png;base64,${logo.toString('base64')}" style="position:absolute;left:36px;right:36px;bottom:48px;width:528px;max-height:330px;object-fit:contain;object-position:bottom">
  </div></body>`);
  await cp.waitForTimeout(50);
  writeFileSync(join(dir, 'capsule.jpg'), await cp.screenshot({ type: 'jpeg', quality: 82 }));
  await cp.close();
  console.log('made', g.key);
}
await b.close();
