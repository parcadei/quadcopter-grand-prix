import { Geometry, Finish as F, tau, type V } from './webgl_core';
import { beacon, course } from './skydeck_world';

const gold = '#ffbd43',
  cyan = '#32ecff',
  mint = '#28ffb0';
export function ghost(g: Geometry, pos: V, time?: number, turbo = false) {
  g.local(pos, [0, 0, 0], () => {
    if (time !== undefined) {
      const trail: V[] = [];
      for (let k = 24; k >= 0; k--) {
        const u = k / 24;
        trail.push([0.78 * u, -0.09 - 0.25 * u + 0.045 * u * Math.sin(time * 3 - 7 * u), -1.18 * u]);
      }
      g.ribbon(trail, cyan, 0.075);
    }
    if (g.aircraft(cyan, 2, turbo)) return;
    for (const s of [-1, 1]) {
      for (const j of [-1, 1]) {
        const x = s * 0.49,
          z = j * 0.49;
        g.beam([0, 0, 0], [x, 0.145, z], 0.024, cyan, F.AR, 0.68);
        for (let i = 0; i < 32; i += 2) {
          const p = (k: number): V => [
            x + 0.38 * Math.cos((k * tau) / 32),
            0.145,
            z + 0.38 * Math.sin((k * tau) / 32),
          ];
          g.beam(p(i), p(i + 1.3), 0.02, cyan, F.AR, 0.82);
        }
        g.beam([s * 0.31, -0.1, j * 0.17], [s * 0.31, 0.14, j * 0.17], 0.017, cyan, F.AR, 0.71);
        g.beam([-0.31, s * 0.12, j * 0.17], [0.31, s * 0.12, j * 0.17], 0.017, cyan, F.AR, 0.71);
        g.beam([s * 0.31, j * 0.12, -0.17], [s * 0.31, j * 0.12, 0.17], 0.017, cyan, F.AR, 0.71);
      }
    }
  });
}
export function flightRibbon(g: Geometry, trail: V[], nodes: V[] = [], warning = false) {
  g.ribbon(trail, warning ? gold : mint, 0.115);
  for (const p of nodes) g.put('sphere', p, [0.196, 0.196, 0.196], gold, F.Lamp);
}
export function telemetry(g: Geometry, pos: V, t: number) {
  g.beam(beacon, pos, 0.027, gold, F.Lamp, 0.88);
  const u = (t * 1.9) % 1;
  const p = beacon.map((a, i) => a + (pos[i] - a) * u) as V;
  g.put('sphere', p, [0.125, 0.125, 0.125], gold, F.Lamp);
}
export function safety(g: Geometry, pos: V) {
  g.put('sphere', pos, [2.95, 2.95, 2.95], mint, F.Dome, 0.49);
}

export interface EnergyState {
  color: string;
  v: number;
  vNorm: number;
  xErr: number;
  vErr: number;
  scale: number;
}
export function bowls(g: Geometry, pair: EnergyState[], morph: number) {
  g.grid(6, 0.5, '#3ba7d2');
  if (morph < 1) {
    const fade = 1 - morph;
    g.local([0, 1.28, 0], [0, Math.PI / 2, 0], () => {
      g.put('plane', [0, 0, 0], [2.56, 1, 4.6], gold, F.AR, 0.07 * fade);
      for (const s of [-1, 1])
        g.beam([-1.28, 0, s * 2.3], [1.28, 0, s * 2.3], 0.018, gold, F.AR, 0.55 * fade);
      g.beam([1.28, 0, -2.3], [1.28, 0, 2.3], 0.02, gold, F.AR, 0.65 * fade);
    });
  }
  const states: V[] = [];
  pair.forEach(({ color, v, vNorm, xErr, vErr, scale }, i) => {
    const center = (i ? 2.06 : -2.06) * (1 - morph);
    const radius = scale + (1.76 - scale) * morph;
    const height = radius * 0.92;
    const point = (r: number, a: number): V => [
      center + radius * r * Math.cos(a),
      0.09 + height * r * r,
      radius * r * Math.sin(a),
    ];
    // Interleave the rings as the two surfaces converge.
    for (let j = 1; j <= 12; j++) {
      const r = j === 12 ? 1 : (j - i * morph * 0.5) / 12;
      g.put(
        'torus',
        [center, 0.09 + height * r * r, 0],
        [radius * r * 2.04, 0.63, radius * r * 2.04],
        color,
        F.AR,
        j === 12 ? 0.86 : 0.26,
      );
    }
    for (let k = 0; k < 24; k++) {
      const a = ((k + i * 0.5) * tau) / 24;
      for (let j = 0; j < 12; j++) g.beam(point(j / 12, a), point((j + 1) / 12, a), 0.013, color, F.AR, 0.35);
    }
    const energy = Math.max(0, v * (1 - morph) + vNorm * morph);
    const p = point(Math.sqrt(energy / (1 + energy)), Math.atan2(vErr, xErr));
    p[1] += 0.15;
    states.push(p);
  });
  // Keep both markers readable when the traces settle at the same equilibrium.
  if (states.length === 2) {
    const [a, b] = states;
    const gap = Math.max(0, 0.34 - Math.hypot(a[0] - b[0], a[1] - b[1]));
    const shift = (a[0] <= b[0] ? gap : -gap) / 2;
    a[0] -= shift;
    b[0] += shift;
  }
  states.forEach((p, i) => {
    const { color } = pair[i];
    g.put('sphere', p, [0.31, 0.31, 0.31], color, F.Lamp);
    g.put('sphere', p, [0.68, 0.68, 0.68], color, F.Mist, 0.65);
    g.put('sphere', [p[0] - 0.05, p[1] + 0.11, p[2] + 0.095], [0.066, 0.066, 0.066], '#ffffff', F.Lamp);
  });
}

export function uncertaintyLemon(g: Geometry, pos: V, scale: number, warning: boolean, t: number) {
  g.put(
    'sphere',
    pos,
    [2.65 * scale, 1.43 * scale, 2.17 * scale],
    warning ? '#ff481e' : gold,
    F.Lemon,
    warning ? 0.72 + 0.12 * Math.cos(t * 9) : 0.54,
  );
}

export function targetGuide(g: Geometry, [x, y, z]: V, width: number, color: string) {
  for (let i = -5; i <= 5; i++)
    g.put('box', [x + (i * width) / 11, y, z], [width * 0.06, 0.024, 0.024], color, F.AR, 0.84);
  for (const sign of [-1, 1])
    g.put('box', [x + (sign * width) / 2, y, z], [0.033, 0.22, 0.033], color, F.AR, 0.91);
}

export function slalomGuide(g: Geometry, x: number) {
  const ideal: V[] = [];
  for (let i = -18; i <= 24; i++) {
    const d = x + i / 2;
    const center = course(d);
    // Separate the ideal line from a perfectly tracked flight ribbon.
    ideal.push([d, center.y - 0.14, center.z]);
  }
  g.ribbon(ideal, cyan, 0.092);
}
