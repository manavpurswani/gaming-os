// Draws the invented cover art used by the simulated box (couchd/sim.py).
// Every title and picture here is made up for Couch; nothing is copied from a real game.
// Run from ui/: node scripts/make_covers.mjs   (needs the playwright dev dependency)
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'couchd', 'sim_assets', 'covers');
mkdirSync(out, { recursive: true });

// [file, title, ground, ink, shape]
const covers = [
  ['lantern-drift', 'Lantern Drift', '#16324f', '#ffcf6b', 'moon'],
  ['orbit-garden', 'Orbit Garden', '#0f3d2e', '#9cf0b8', 'rings'],
  ['tidebreaker', 'Tidebreaker', '#0b2a45', '#7fd3ff', 'waves'],
  ['kettle-and-crown', 'Kettle & Crown', '#4a1d2c', '#ffb38a', 'crown'],
  ['night-shift-diner', 'Night Shift Diner', '#251a3d', '#ff7eb6', 'neon'],
  ['pocket-rally', 'Pocket Rally', '#c2410c', '#fff1d6', 'stripes'],
  ['hollow-pines', 'Hollow Pines', '#1b2b22', '#d7e8c4', 'pines'],
  ['starfold-tactics', 'Starfold Tactics', '#141a33', '#c7d2ff', 'grid'],
  ['mossy-kingdom', 'Mossy Kingdom', '#3f6b2a', '#f6ffd9', 'hills'],
  ['bubble-bakers', 'Bubble Bakers', '#f2a7c3', '#3b1430', 'bubbles'],
  ['iron-meadow', 'Iron Meadow', '#3a3a3a', '#e8c872', 'gear'],
  ['skyline-sprint', 'Skyline Sprint', '#2b1055', '#ffd166', 'city'],
  ['comet-quest', 'Comet Quest', '#101820', '#ff9f43', 'comet'],
  ['vault-runners', 'Vault Runners', '#1f2937', '#f87171', 'vault'],
  ['paper-lanterns', 'Paper Lanterns', '#7c2d12', '#fde68a', 'moon'],
  ['brick-bandits', 'Brick Bandits', '#7f1d1d', '#fecaca', 'bricks'],
  ['pixel-knight', 'Pixel Knight', '#1e3a8a', '#bfdbfe', 'grid'],
  ['space-mole', 'Space Mole', '#312e81', '#fcd34d', 'rings'],
];

const shape = (s, ink) => ({
  moon: `<div style="position:absolute;left:150px;top:170px;width:300px;height:300px;border-radius:50%;background:${ink};box-shadow:0 0 120px ${ink}66"></div>`,
  rings: `<div style="position:absolute;left:100px;top:150px;width:400px;height:400px;border-radius:50%;border:18px solid ${ink}"></div><div style="position:absolute;left:200px;top:250px;width:200px;height:200px;border-radius:50%;background:${ink}"></div>`,
  waves: [0, 1, 2, 3].map((i) => `<div style="position:absolute;left:-60px;top:${240 + i * 70}px;width:720px;height:120px;border-radius:50%;border-top:16px solid ${ink};opacity:${1 - i * 0.2}"></div>`).join(''),
  crown: `<div style="position:absolute;left:150px;top:260px;width:300px;height:160px;background:${ink};clip-path:polygon(0 100%,0 0,25% 55%,50% 0,75% 55%,100% 0,100% 100%)"></div>`,
  neon: `<div style="position:absolute;left:120px;top:180px;width:360px;height:260px;border-radius:40px;border:14px solid ${ink};box-shadow:0 0 60px ${ink}"></div>`,
  stripes: [0, 1, 2].map((i) => `<div style="position:absolute;left:-100px;top:${200 + i * 110}px;width:800px;height:60px;background:${ink};transform:rotate(-18deg);opacity:${1 - i * 0.25}"></div>`).join(''),
  pines: [0, 1, 2].map((i) => `<div style="position:absolute;left:${80 + i * 150}px;top:${200 + (i % 2) * 60}px;width:160px;height:300px;background:${ink};clip-path:polygon(50% 0,100% 100%,0 100%);opacity:${0.6 + i * 0.2}"></div>`).join(''),
  grid: `<div style="position:absolute;left:90px;top:150px;width:420px;height:420px;background-image:linear-gradient(${ink} 6px,transparent 6px),linear-gradient(90deg,${ink} 6px,transparent 6px);background-size:70px 70px;opacity:.8"></div>`,
  hills: `<div style="position:absolute;left:-100px;top:330px;width:500px;height:500px;border-radius:50%;background:${ink};opacity:.9"></div><div style="position:absolute;left:250px;top:380px;width:500px;height:500px;border-radius:50%;background:${ink};opacity:.6"></div>`,
  bubbles: [[120, 200, 160], [330, 260, 110], [220, 400, 200], [420, 160, 80]].map(([x, y, r]) => `<div style="position:absolute;left:${x}px;top:${y}px;width:${r}px;height:${r}px;border-radius:50%;border:12px solid ${ink}"></div>`).join(''),
  gear: `<div style="position:absolute;left:150px;top:180px;width:300px;height:300px;border-radius:50%;border:50px dashed ${ink}"></div>`,
  city: [60, 150, 240, 330, 420].map((x, i) => `<div style="position:absolute;left:${x}px;top:${220 + ((i * 97) % 200)}px;width:80px;height:600px;background:${ink};opacity:${0.5 + (i % 3) * 0.25}"></div>`).join(''),
  comet: `<div style="position:absolute;left:330px;top:180px;width:140px;height:140px;border-radius:50%;background:${ink}"></div><div style="position:absolute;left:40px;top:300px;width:360px;height:40px;background:linear-gradient(90deg,transparent,${ink});transform:rotate(-28deg);border-radius:20px"></div>`,
  vault: `<div style="position:absolute;left:130px;top:170px;width:340px;height:340px;border-radius:50%;border:24px solid ${ink}"></div><div style="position:absolute;left:285px;top:200px;width:30px;height:280px;background:${ink}"></div><div style="position:absolute;left:160px;top:325px;width:280px;height:30px;background:${ink}"></div>`,
  bricks: `<div style="position:absolute;left:80px;top:200px;width:440px;height:330px;background-image:linear-gradient(${ink} 8px,transparent 8px),linear-gradient(90deg,${ink} 8px,transparent 8px);background-size:110px 55px;opacity:.85"></div>`,
})[s];

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 600, height: 900 } });
for (const [file, title, ground, ink, s] of covers) {
  await p.setContent(`<body style="margin:0"><div style="position:relative;width:600px;height:900px;overflow:hidden;background:linear-gradient(160deg,${ground},#000 140%);font-family:Helvetica,Arial,sans-serif">
  ${shape(s, ink)}
  <div style="position:absolute;left:48px;right:48px;bottom:64px;color:${ink};font-size:72px;font-weight:800;line-height:.95;letter-spacing:-2px">${title}</div></div></body>`);
  await p.screenshot({ path: join(out, `${file}.jpg`), type: 'jpeg', quality: 78 });
}
await b.close();
console.log(`wrote ${covers.length} covers to ${out}`);
