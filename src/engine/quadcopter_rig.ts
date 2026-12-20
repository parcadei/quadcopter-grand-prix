import type { QuadBuild } from '../sim/types';
import { Geometry, Finish as F, type V } from './webgl_core';
import { rotorPosition } from './qnx_cad';
import { ghost } from './ar_overlays';

export function quadScale(build: QuadBuild) {
  return build.chassis === 'heavy'
    ? 1.08
    : build.chassis === 'light'
      ? 0.94
      : build.chassis === 'vector'
        ? 1.02
        : 1.0;
}

export function quadrotor(
  g: Geometry,
  pos: V,
  angles: V,
  build: QuadBuild,
  color: string,
  t: number,
  floor = 0,
  exploded = 0,
) {
  const fault = build.thruster === 'direct';
  const turbo = build.thruster === 'turbo';
  const scale = quadScale(build);
  const ex = Math.max(0, Math.min(1, exploded));
  const shadow = (1.7 + 0.25 * ex) * scale + Math.max(0, pos[1] - floor) * 0.24;

  g.put(
    'disc',
    [pos[0], floor + 0.012, pos[2]],
    [shadow, 1, shadow * 0.78],
    '#161b23',
    F.Shadow,
    0.64 / (1 + 0.32 * (pos[1] - floor) ** 2),
  );

  // Renders the exact C++-baked sculpted QNX CAD chassis + all 6 modular socket sub-assemblies.
  g.local(
    pos,
    angles,
    () => {
      if (!g.aircraft(color, fault ? 1 : 0, build, ex)) ghost(g, [0, 0, 0]);

      const sockets = g.bodies?.[build.chassis].sockets;
      if (!sockets) return;
      if (ex > 0.03) {
        const pin = ([x, y, z]: V, dx: number, dy: number, dz: number, hex: string) =>
          g.beam([z, y, -x], [z + dz * ex, y + dy * ex, -x - dx * ex], 0.0055, hex, F.AR, 0.58 * ex);
        pin(sockets.fc, 0, 0.24, 0, '#38bdf8');
        pin(sockets.sensorTop, 0, 0.14, 0.12, '#2dd4bf');
        if (build.sensor === 'ff') pin(sockets.sensorNose, 0, 0.04, 0.22, '#34d399');
        pin(sockets.clock, 0, 0.16, -0.14, '#f59e0b');
        if (build.logic === 'safety') pin(sockets.belly, 0, -0.22, 0, '#26ffcb');
        if (build.logic === 'turbo') pin(sockets.tail, 0, 0.04, -0.24, '#fb923c');
        for (const m of sockets.motors) {
          const [x, y, z] = rotorPosition(m, turbo, ex);
          g.beam([m[2], m[1], -m[0]], [z, y, -x], 0.0055, '#60a5fa', F.AR, 0.58 * ex);
        }
      }

      // Dynamic animated FX overlays strictly for active fault sparks, safety hex bubble, and boost plasma
      if (fault) {
        const arm = sockets.armScale;
        for (const s of [-1, 1]) {
          for (const j of [-1, 1]) {
            g.local([j * 0.242 * arm, 0.108 + 0.09 * ex, s * 0.302 * arm], [-j * s * 1.08, 0, 0], () => {
              g.put(
                'sphere',
                [0, 0.035, 0],
                [0.2, 0.14, 0.16],
                '#ff3307',
                F.Mist,
                0.55 + 0.35 * Math.sin(t * 24),
              );
              for (let k = 0; k < 5; k++) {
                const f = (t * 4 + k * 0.19) % 1;
                const v: V = [Math.sin(k * 7) * f * 0.14, 0.035 + f * 0.16, Math.cos(k * 4) * f * 0.11];
                g.beam(
                  v,
                  [v[0] * 1.21, v[1] + 0.025, v[2] * 1.21],
                  0.007,
                  k % 2 ? '#ffad39' : '#ff2706',
                  F.Lamp,
                  1 - f,
                );
              }
            });
          }
        }
      }

      if (build.logic === 'safety' && ex < 0.35) {
        const d = 2 * (0.544 * sockets.armScale + (turbo ? 0.35 : 0.28));
        g.put('sphere', [0, 0, 0], [d, d, d], '#26ffcb', F.Dome, 0.98 * (1 - ex / 0.35));
      }

      if (build.logic === 'turbo') {
        const [x, y, z] = sockets.tail;
        for (const s of [-1, 1]) {
          const outlet = z - 0.147 - 0.24 * ex;
          const pulse = 1 + 0.08 * Math.sin(t * 39 + s);
          for (let i = 0; i < 4; i++) {
            const width = (0.089 - 0.016 * i) * pulse;
            const center: V = [outlet - (0.042 + 0.074 * i) * pulse, y + 0.04 * ex, -x + s * 0.066];
            g.put(
              'sphere',
              center,
              [0.148 * pulse, width, width],
              i % 2 ? '#23dfff' : '#ff9323',
              F.Exhaust,
              0.62 - 0.11 * i,
            );
            g.put(
              'sphere',
              center,
              [0.085 * pulse, width * 0.45, width * 0.45],
              '#fff5bc',
              F.Exhaust,
              0.82 - 0.16 * i,
            );
          }
        }
      }
    },
    scale,
  );
}
