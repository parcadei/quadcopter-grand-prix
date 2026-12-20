import type { ChassisId } from '../sim/types';
import type { V } from './webgl_core';

export type CadPartRange = {
  pivot: V;
  vertexOffset: number;
  indexOffset: number;
  indexCount: number;
  triangles: number;
};

export interface ChassisSockets {
  fc: V;
  sensorTop: V;
  sensorNose: V;
  tail: V;
  clock: V;
  belly: V;
  armScale: number;
  motors: readonly [V, V, V, V];
}

interface CadPackRaw {
  vertices: Uint8Array;
  indices: Uint16Array;
  parts: Record<string, CadPartRange>;
  indexOffset: number;
  sockets?: ChassisSockets;
}

export interface UploadedCadPack {
  vao: WebGLVertexArrayObject;
  parts: Record<string, CadPartRange>;
  indexOffset: number;
  sockets?: ChassisSockets;
  dispose(): void;
}

export interface UploadedChassisPack extends UploadedCadPack {
  sockets: ChassisSockets;
}

const CHASSIS_KEYS: readonly ChassisId[] = ['rigid', 'light', 'heavy', 'vector'] as const;

async function asset(file: string): Promise<Response> {
  const response = await fetch('/qnx/' + file);
  if (!response.ok) throw Error(file + ' unavailable');
  return response;
}

function isVec3(v: unknown): v is V {
  return Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
}

function validateSockets(name: string, raw: unknown): ChassisSockets {
  const s = raw as Partial<ChassisSockets> | undefined;
  if (
    !s ||
    !isVec3(s.fc) ||
    !isVec3(s.sensorTop) ||
    !isVec3(s.sensorNose) ||
    !isVec3(s.tail) ||
    !isVec3(s.clock) ||
    !isVec3(s.belly) ||
    !(typeof s.armScale === 'number' && Number.isFinite(s.armScale) && s.armScale > 0) ||
    !Array.isArray(s.motors) ||
    s.motors.length !== 4 ||
    !s.motors.every(isVec3)
  ) {
    throw Error(`Invalid QNX CAD sockets on ${name}`);
  }
  return {
    fc: s.fc,
    sensorTop: s.sensorTop,
    sensorNose: s.sensorNose,
    tail: s.tail,
    clock: s.clock,
    belly: s.belly,
    armScale: s.armScale,
    motors: [s.motors[0], s.motors[1], s.motors[2], s.motors[3]],
  };
}

function validatePack(
  name: string,
  spec: {
    vertexCount: number;
    indexOffset: number;
    indexCount: number;
    metersPerUnit: number;
    parts: Record<string, CadPartRange>;
    sockets?: unknown;
  },
  data: ArrayBuffer,
  requireSockets = false,
): CadPackRaw {
  if (
    !Number.isInteger(spec.vertexCount) ||
    spec.vertexCount >= 45000 ||
    spec.indexOffset !== spec.vertexCount * 16 ||
    data.byteLength !== spec.indexOffset + spec.indexCount * 2 ||
    !(Number.isFinite(spec.metersPerUnit) && spec.metersPerUnit > 0)
  ) {
    throw Error(`Invalid QNX CAD pack ${name}`);
  }
  const partEntries = Object.entries(spec.parts);
  let offset = spec.indexOffset;
  for (let i = 0; i < partEntries.length; i++) {
    const [pname, p] = partEntries[i];
    if (
      p.indexOffset !== offset ||
      p.indexCount !== p.triangles * 3 ||
      !Number.isInteger(p.triangles) ||
      p.triangles <= 0 ||
      p.vertexOffset % 16 !== 0 ||
      !isVec3(p.pivot)
    ) {
      throw Error(`Invalid QNX CAD part ${name}.${pname}`);
    }
    offset += p.indexCount * 2;
  }
  if (offset !== data.byteLength) throw Error(`Incomplete QNX CAD pack ${name}`);
  return {
    vertices: new Uint8Array(data, 0, spec.indexOffset),
    indices: new Uint16Array(data, spec.indexOffset),
    parts: spec.parts,
    indexOffset: spec.indexOffset,
    sockets: requireSockets ? validateSockets(name, spec.sockets) : undefined,
  };
}

async function readCAD() {
  const [meta, rigidBuf, lightBuf, heavyBuf, vectorBuf, kitBuf, sky] = await Promise.all([
    asset('quad_parts_meta.json').then((r) => r.json()),
    asset('chassis_rigid.bin').then((r) => r.arrayBuffer()),
    asset('chassis_light.bin').then((r) => r.arrayBuffer()),
    asset('chassis_heavy.bin').then((r) => r.arrayBuffer()),
    asset('chassis_vector.bin').then((r) => r.arrayBuffer()),
    asset('parts_kit.bin').then((r) => r.arrayBuffer()),
    asset('bay_env_ibl.bin').then((r) => r.arrayBuffer()),
  ]);

  if (
    meta.version !== 2 ||
    meta.stride !== 16 ||
    meta.endian !== 'little' ||
    sky.byteLength !== 256 * 128 * 16
  ) {
    throw Error('Invalid QNX modular CAD v2 header or HDR panorama');
  }

  const bodies: Record<ChassisId, CadPackRaw> = {
    rigid: validatePack('chassis_rigid', meta.chassis_rigid, rigidBuf, true),
    light: validatePack('chassis_light', meta.chassis_light, lightBuf, true),
    heavy: validatePack('chassis_heavy', meta.chassis_heavy, heavyBuf, true),
    vector: validatePack('chassis_vector', meta.chassis_vector, vectorBuf, true),
  };
  const kit = validatePack('parts_kit', meta.parts_kit, kitBuf, false);
  return { bodies, kit, sky: new Float32Array(sky) };
}

let cached: ReturnType<typeof readCAD> | undefined;
export function loadCAD() {
  if (typeof window !== 'undefined' && typeof fetch === 'function') return (cached ??= readCAD());
}

function uploadPack(gl: WebGL2RenderingContext, pack: CadPackRaw): UploadedCadPack {
  const vao = gl.createVertexArray()!;
  const vertices = gl.createBuffer()!;
  const indices = gl.createBuffer()!;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
  gl.bufferData(gl.ARRAY_BUFFER, pack.vertices, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, pack.indices, gl.STATIC_DRAW);
  const layout = [
    [3, gl.SHORT, true, 0],
    [3, gl.BYTE, true, 6],
    [3, gl.UNSIGNED_BYTE, true, 9],
    [4, gl.UNSIGNED_BYTE, false, 12],
  ] as const;
  layout.forEach(([size, type, normalized, offset], i) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, size, type, normalized, 16, offset);
  });
  gl.bindVertexArray(null);
  return {
    vao,
    parts: pack.parts,
    indexOffset: pack.indexOffset,
    sockets: pack.sockets,
    dispose() {
      gl.deleteBuffer(vertices);
      gl.deleteBuffer(indices);
      gl.deleteVertexArray(vao);
    },
  };
}

export function rotorPosition(m: V, turbo: boolean, ex: number, out?: V): V {
  if (!ex) return m;
  // Lift the sleeve clear of the stator before spreading the stack.
  const spread = turbo ? Math.max(0, (ex - 0.6) / 0.4) : ex;
  out ??= [0, 0, 0];
  out[0] = m[0] + Math.sign(m[0]) * 0.14 * spread;
  out[1] = m[1] + (turbo ? 0.31 : 0.17) * ex;
  out[2] = m[2] + Math.sign(m[2]) * 0.12 * spread;
  return out;
}

export function rotorPivotsForChassis(chassis: ChassisId): readonly [V, V, V, V] {
  const k = { light: 1, heavy: 1.29, vector: 1.07, rigid: 1.13 }[chassis];
  const mx = 0.424 * k;
  const mz = 0.34 * k;
  const ry = 0.18;
  return [
    [-mx, ry, -mz],
    [mx, ry, -mz],
    [-mx, ry, mz],
    [mx, ry, mz],
  ] as const;
}

export function uploadCAD(gl: WebGL2RenderingContext, data: Awaited<ReturnType<typeof readCAD>>) {
  const bodies = {} as Record<ChassisId, UploadedChassisPack>;
  for (const key of CHASSIS_KEYS) {
    bodies[key] = uploadPack(gl, data.bodies[key]) as UploadedChassisPack;
  }
  const kit = uploadPack(gl, data.kit);

  const env = gl.createTexture()!;
  const target = gl.TEXTURE_2D;
  gl.bindTexture(target, env);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const hdr = gl.getExtension('EXT_color_buffer_float');
  const full = hdr && gl.getExtension('OES_texture_float_linear');
  if (hdr) gl.texImage2D(target, 0, full ? gl.RGBA32F : gl.RGBA16F, 256, 128, 0, gl.RGBA, gl.FLOAT, data.sky);
  else {
    gl.texImage2D(
      target,
      0,
      gl.RGBA8,
      256,
      128,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      Uint8Array.from(data.sky, (x) => Math.round(Math.min(1, Math.max(0, x)) * 255)),
    );
  }
  gl.generateMipmap(target);

  return {
    bodies,
    kit,
    env,
    dispose() {
      for (const key of CHASSIS_KEYS) bodies[key].dispose();
      kit.dispose();
      gl.deleteTexture(env);
    },
  };
}
