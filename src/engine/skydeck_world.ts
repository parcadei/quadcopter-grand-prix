import { sampleTrackCenterline } from '../sim/physics';
import type { WeatherMode } from '../sim/types';
import { Geometry, Finish as F, tau, type V } from './webgl_core';

const concrete = '#89898a',
  steel = '#939fad',
  dark = '#303a4a',
  amber = '#ffa331',
  cyan = '#32eaff',
  mint = '#21f9b3';
export const beacon: V = [115.8, 5.7, -2.5];
export const course = (x: number) => sampleTrackCenterline(x / 240);
const bank = (x: number) => course(x).z;

export function gate(g: Geometry, x: number, y: number, z: number, color: string) {
  const corners: V[] = [];
  for (const [a, b] of [
    [-1.6, -1.1],
    [-1.1, -1.6],
    [1.1, -1.6],
    [1.6, -1.1],
    [1.6, 1.1],
    [1.1, 1.6],
    [-1.1, 1.6],
    [-1.6, 1.1],
  ])
    corners.push([x, y + a, z + b]);
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % 8];
    g.beam(a, b, 0.105, color, F.Lamp);
    for (const side of [-1, 1]) {
      const dx = side * 0.155;
      g.beam([x + dx, a[1], a[2]], [x + dx, b[1], b[2]], 0.134, dark, F.Carbon);
      const mid: V = [x - dx, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      g.beam([x + dx, a[1], a[2]], mid, 0.041, steel);
      g.beam(mid, [x + dx, b[1], b[2]], 0.041, steel);
      g.beam(
        [x + dx, a[1] * 0.94 + y * 0.06, a[2] * 0.94 + z * 0.06],
        [x + dx, b[1] * 0.94 + y * 0.06, b[2] * 0.94 + z * 0.06],
        0.047,
        color,
        F.Lamp,
      );
    }
  });
  const floor = x === 30 ? 2.08 : 0;
  for (const side of [-1, 1]) {
    const foot = z + side * 1.62;
    g.put('box', [x, floor + 0.21, foot], [1.9, 0.42, 0.86], concrete, F.Concrete);
    for (const dx of [-1, 1]) {
      g.beam([x + dx * 0.72, floor + 0.42, foot], [x + dx * 0.15, y - 1, foot], 0.14, steel);
      g.beam([x + dx * 0.15, floor + 0.42, foot], [x + dx * 0.15, y - 1, foot], 0.13, dark);
    }
    g.beam(
      [x, floor + 0.02, z + side * 0.66],
      [x, floor + 0.02, z + side * 1.15],
      0.13,
      '#ede5ce',
      F.Paint,
      1,
      0.02,
    );
  }
}

function turbine(g: Geometry, t: number) {
  const flash = Math.pow(Math.max(0, Math.cos(t * 5)), 12);
  for (const side of [-1, 1]) {
    const foot = 121 + side * 2.72;
    g.put('box', [foot, 0.32, -6.3], [1.42, 0.64, 4.4], concrete, F.Concrete);
    for (const end of [-1, 1]) {
      g.beam([foot, 0.62, -6.3 + end * 1.86], [foot, 5.6, -6.3 + end * 0.41], 0.27, steel);
      g.beam([foot, 0.64, -6.3 + end * 1.86], [121 + side * 1.2, 3, -6.3 + end * 0.6], 0.17, dark);
    }
    g.put('sphere', [121 + side * 2.92, 5.6, -5.41], [0.22, 0.38, 0.22], amber, F.Lamp);
    g.put('sphere', [121 + side * 2.92, 5.6, -5.41], [0.8, 0.8, 0.8], amber, F.Mist, 0.6 * flash);
  }
  g.local([121, 5.6, -6.3], [0, 0, Math.PI / 2], () => {
    g.put('duct', [0, 0, 0], [6, 1.8, 6], steel, F.Metal);
    g.put('duct', [0, 0, 0], [5.54, 1.84, 5.54], '#222935');
    for (const end of [-1, 1]) {
      g.put('duct', [0, end * 0.92, 0], [6.32, 0.13, 6.32], '#c1c7ce', F.Metal);
      for (let i = 0; i < 28; i++) {
        const a = (i * tau) / 28;
        g.put('cylinder', [3.04 * Math.cos(a), end, 3.04 * Math.sin(a)], [0.092, 0.08, 0.092], dark, F.Metal);
      }
    }
    for (let i = 0; i < 10; i++) {
      g.local([0, 0.25, 0], [(i * tau) / 10 + t * 3.1, 0, 0], () => {
        g.put('blade', [0, 0, 0], [1, 1, 1], '#505866', F.Blade);
      });
      g.local([0, -0.61, 0], [(i * tau) / 10, 0, 0.42], () => {
        g.put('box', [1.52, 0, 0], [2.37, 0.08, 0.39], steel, F.Metal);
      });
    }
    g.put('cylinder', [0, -0.09, 0], [1.21, 1.56, 1.21], dark, F.Metal);
    g.put('spinner', [0, 0.64, 0], [1.22, 0.84, 1.22], steel, F.Metal);
    g.put('torus', [0, 0.73, 0], [1.24, 1, 1.24], amber, F.Lamp);
    for (let i = 0; i < 8; i++) {
      const d = 1.58 + i * 0.55;
      g.put('torus', [0, 1.04, 0], [d, 0.55, d], steel, F.Metal);
      const a = (i * tau) / 16;
      g.beam(
        [0.69 * Math.cos(a), 1.04, 0.69 * Math.sin(a)],
        [2.91 * Math.cos(a), 1.04, 2.91 * Math.sin(a)],
        0.024,
        steel,
      );
      g.beam(
        [-0.69 * Math.cos(a), 1.04, -0.69 * Math.sin(a)],
        [-2.91 * Math.cos(a), 1.04, -2.91 * Math.sin(a)],
        0.024,
        steel,
      );
    }
  });
  const [x, y, z] = beacon;
  g.put('box', [x, 0.28, z], [1.12, 0.56, 1.12], concrete, F.Concrete);
  g.put('cylinder', [x, y / 2, z], [0.134, y, 0.134], steel, F.Metal);
  g.put('box', [x, 3.93, z + 0.16], [0.39, 0.58, 0.27], '#bbc0bc', F.Metal);
  g.put('box', [x - 0.39, 4.58, z], [1.56, 0.055, 0.055], steel, F.Metal);
  g.put('strut', [x - 0.94, 4.58, z], [0.53, 0.4, 0.05], amber);
  g.put('sphere', beacon, [0.26, 0.26, 0.26], amber, F.Lamp);
  g.put('sphere', beacon, [0.74, 0.74, 0.74], amber, F.Mist, 0.19 + 0.46 * flash);
  for (let i = 0; i < 3; i++)
    g.local([x, y - 0.48, z], [t * 5 + (i * tau) / 3, 0, 0], () => {
      g.put('box', [0.34, 0, 0], [0.68, 0.05, 0.05], steel, F.Metal);
      g.put('sphere', [0.68, 0, 0], [0.34, 0.34, 0.26], steel, F.Metal);
      g.put('sphere', [0.68, 0, 0.08], [0.31, 0.31, 0.17], dark);
    });
  for (let i = 0; i < 18; i++) {
    const a = i * 2.4,
      r = 2.38 * Math.sqrt((i + 0.5) / 18);
    const phase = (t * 0.67 + i * 0.39) % 1;
    const start: V = [121 + r * Math.cos(a), 5.6 + r * Math.sin(a), -5.2 + phase * 9];
    const end: V = [start[0] + 0.19 * Math.sin(a + t), start[1] + 0.11 * Math.cos(t + a), start[2] + 3.7];
    g.beam(start, end, 0.16, '#cef1ff', F.AR, 0.16 * Math.sin(phase * Math.PI), 0.043, 'strut');
  }
  for (let dx = -6; dx <= 6; dx += 2) g.put('box', [121 + dx, 0.015, 0], [1.54, 0.023, 0.16], '#f9e7c1');
}

export function weatherStrength(weather: WeatherMode | undefined, t: number) {
  const age = t % 8;
  return weather === 'TURBULENCE'
    ? 1 - 0.52 * (1 - Math.exp(-age * 12)) ** 2 * Math.exp(-age * 3.6)
    : weather === 'GALE_WIND'
      ? 0.6
      : 0;
}

// Bake fixed trusses and deck furniture once for both panes.
const sections: Geometry[] = [];
for (let x = -12; x <= 248; x += 4) {
  const g = new Geometry();
  sections.push(g);
  g.put('box', [x, -0.076, 0], [4, 0.15, 38], '#888684', F.Wet);
  for (const s of [-1, 1]) {
    const z = 18.76 * s;
    g.put('box', [x, 0.006, 5 * s], [3.1, 0.01, 0.065], steel);
    g.put('box', [x, 0.37, z], [3.994, 0.74, 0.46], concrete, F.Concrete);
    g.put('box', [x, 0.78, z], [3.99, 0.08, 0.52], '#b4b0a8', F.Concrete);
    g.put('cylinder', [x, 1.08, z], [0.076, 0.62, 0.076], steel, F.Metal);
    for (const h of [1.03, 1.33]) g.put('box', [x, h, z], [4, 0.024, 0.024], steel, F.Metal);
    g.put('box', [x, 0.45, z - s * 0.23], [0.68, 0.14, 0.04], dark);
    g.put('box', [x, 0.45, z - s * 0.255], [0.55, 0.061, 0.024], '#ffbc74', F.Lamp);
  }
}
const pad = new Geometry();
{
  const g = pad;
  g.put('cylinder', [0, 0.18, 0], [4.1, 0.36, 4.1], dark, F.Metal);
  g.put('cylinder', [0, 0.374, 0], [3.76, 0.04, 3.76], '#313b49', F.Carbon);
  for (const r of [2.9, 3.72]) g.put('torus', [0, 0.399, 0], [r, 0.65, r], cyan, F.Lamp);
  for (let i = 0; i < 48; i++)
    g.local([0, 0.4, 0], [(i * tau) / 48, 0, 0], () =>
      g.put('box', [1.64, 0, 0], [i % 4 ? 0.089 : 0.23, 0.014, 0.016], steel),
    );
}
const slalom = new Geometry();
{
  const g = slalom;
  g.local([24, 1.47, 0], [0, 0.074, 0], () => {
    g.put('box', [0, 0, 0], [38, 0.34, 8], '#586376', F.Wet);
    for (let x = -16; x <= 18; x += 4)
      for (const s of [-1, 1])
        g.beam([x, 0.19, s * 3.7], [x + 1.4, 0.19, s * 1.8], 0.14, amber, F.Lamp, 1, 0.032);
  });
  for (let x = 53; x < 96; x += 12) gate(g, x, course(x).y, course(x).z, x % 24 === 5 ? mint : cyan);
}
export function skydeck(
  g: Geometry,
  eye: V,
  target: V,
  t: number,
  drift: number,
  storm: number,
  bench = false,
) {
  const [center, cy, cz] = target;
  if (storm > 0.1) {
    const span = Math.max(3, Math.hypot(center - eye[0], cy - eye[1], cz - eye[2]));
    for (let i = 0; i < 220; i++) {
      const gust = i < 32;
      const shear = storm > 0.65 && i < 15;
      const phase = i * 2.31 + t * 6;
      const x = center + span * (((i * 0.681 + drift * 0.18) % 2) - 1);
      const y = cy + span * (0.7 - ((i * 0.419 + t * (gust ? 0.14 : 1.8)) % 1.4));
      const z = cz + span * (((i * 0.327 + drift * 0.104) % 1.6) - 0.8);
      const length = span * (gust ? 0.29 : 0.054);
      const dy = shear ? Math.cos(phase) : gust ? 0.14 : 1.45;
      g.beam([x, y, z], [x + length, y - length * dy, z + length * (shear ? Math.sin(phase) : 0.58)],
        span * (gust ? 0.0022 : 0.001), '#c5eaff', F.AR, 0.34 + 0.28 * (i % 7) / 6);
    }
  }
  g.put('sphere', eye, [680, 680, 680], steel, F.Sky);
  g.put('box', [117, -0.59, 0], [272, 1.1, 38], dark, F.Metal);
  for (let i = 0; i < sections.length; i++)
    if (Math.abs(center - (i * 4 - 12)) <= 96) g.appendWorld(sections[i]);
  if (bench) g.appendWorld(pad);
  if (center < 100) g.appendWorld(slalom);
  if (Math.abs(center - 119) < 48) turbine(g, t);
  if (Math.abs(center - 168) < 75) {
    for (let x = 145; x < 192; x += 2)
      for (const s of [-1, 1]) {
        g.beam([x, 0.015, s * 3], [x + 1, 0.015, s * 4.7], 0.88, '#ffb836', F.Paint, 1, 0.02);
        g.beam([x + 1, 0.015, s * 3], [x + 2, 0.015, s * 4.7], 0.88, dark, F.Paint, 1, 0.02);
      }
    for (let i = 0; i < 24; i++) {
      const phase = (t * 0.54 + i / 6) % 1,
        x = 150 + 10 * Math.floor(i / 6);
      const d = 1.1 + phase * 2.6;
      g.local(
        [x + 0.42 * Math.cos(i + t * 4), 0.14 + phase * 7, 0.63 * Math.sin(i + t * 4)],
        [t, 0.15 * Math.cos(i + t * 5), 0.26],
        () => {
          g.put('torus', [0, 0, 0], [d, 1, d], amber, F.Lamp, 0.31 * Math.sin(phase * Math.PI));
        },
      );
    }
  }
  if (center > 143) {
    for (let x = 192; x < 240; x += 2)
      for (const s of [-1, 1]) {
        const z = bank(x + 1) + s * 4.35;
        g.local([x + 1, 2.23, z], [-Math.atan((bank(x + 2) - bank(x)) / 2), 0, s * 0.39], () => {
          g.put('box', [0, 0, 0], [2.6, 5, 0.48], '#899198', F.Wet);
          g.put('box', [0, 2.51, 0], [2.58, 0.052, 0.25], s === 1 ? mint : amber, F.Lamp);
        });
      }
    for (const s of [-1, 1]) {
      g.put('box', [240, 4.25, 4 * s], [0.85, 8.5, 0.7], dark, F.Metal);
      g.put('box', [239.54, 4.25, 4 * s], [0.12, 8.5, 0.19], mint, F.Lamp);
    }
    g.put('box', [240, 8.5, 0], [0.9, 1.12, 8.7], dark, F.Metal);
    for (let i = 0; i < 20; i++)
      for (let j = 0; j < 2; j++)
        if ((i + j) % 2)
          g.put('box', [240, 8.3 + j * 0.4, i * 0.4 - 3.8], [0.94, 0.4, 0.4], '#deefff', F.Lamp);
  }
  for (let i = 0; i < 70 + storm * 75; i++) {
    const fade = i < 45 ? Math.min(1, Math.max(0, (Math.abs(center - 120) - 32) / 5)) : 1;
    if (!fade) continue;
    const x = center + ((i * 17.19 + drift - (center % 48) + 48) % 48) - 24;
    const z = ((i * 5.19 + drift) % 18) - 9;
    const y = 0.35 + ((i * 1.239) % 5) + storm * 0.55 * Math.sin(i + t * 5);
    const distance = Math.hypot(x - eye[0], y - eye[1], z - eye[2]);
    const opacity = fade * Math.min(1, distance - 2, 24 - Math.abs(x - center), 9 - Math.abs(z));
    if (opacity <= 0) continue;
    g.put('sphere', [x, y, z], [1.3, 0.064, 0.39], '#d3edff', F.Mist, opacity * (0.042 + storm * 0.13));
  }
}
