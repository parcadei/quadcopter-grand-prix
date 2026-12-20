'use client';

/**
 * Pure TypeScript zero-dependency ISO/IEC 18004 QR Code SVG renderer (Byte mode, EC Level L).
 * Versions 1–8 support up to 192 UTF-8 bytes.
 */

import React, { useMemo } from 'react';

interface QrVersionSpec {
  version: number;
  size: number;
  dataCodewords: number;
  blocks: number;
  ecPerBlock: number;
  alignment: number[];
}

const VERSIONS: readonly QrVersionSpec[] = [
  { version: 1, size: 21, dataCodewords: 19, blocks: 1, ecPerBlock: 7, alignment: [] },
  { version: 2, size: 25, dataCodewords: 34, blocks: 1, ecPerBlock: 10, alignment: [6, 18] },
  { version: 3, size: 29, dataCodewords: 55, blocks: 1, ecPerBlock: 15, alignment: [6, 22] },
  { version: 4, size: 33, dataCodewords: 80, blocks: 1, ecPerBlock: 20, alignment: [6, 26] },
  { version: 5, size: 37, dataCodewords: 108, blocks: 1, ecPerBlock: 26, alignment: [6, 30] },
  { version: 6, size: 41, dataCodewords: 136, blocks: 2, ecPerBlock: 18, alignment: [6, 34] },
  { version: 7, size: 45, dataCodewords: 156, blocks: 2, ecPerBlock: 20, alignment: [6, 22, 38] },
  { version: 8, size: 49, dataCodewords: 194, blocks: 2, ecPerBlock: 24, alignment: [6, 24, 42] }
];

// GF(256) with primitive polynomial 0x11d (ISO/IEC 18004)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly: Uint8Array = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const msg = new Uint8Array(data.length + ecCount);
  msg.set(data);
  for (let i = 0; i < data.length; i++) {
    const factor = msg[i];
    if (factor !== 0) {
      for (let j = 0; j < gen.length; j++) {
        msg[i + j] ^= gfMul(gen[j], factor);
      }
    }
  }
  return msg.slice(data.length);
}

function encodeQrMatrix(text: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  const spec = VERSIONS.find((v) => bytes.length + 2 <= v.dataCodewords);
  if (!spec) return null;
  const n = spec.size;

  // Build bit buffer: Mode 0100 (Byte), 8-bit length, payload, terminator, pad bytes
  const bits: number[] = [];
  const pushBits = (val: number, len: number): void => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);
  const maxBits = spec.dataCodewords * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (bits.length < maxBits) {
    pushBits(padBytes[padIdx % 2], 8);
    padIdx += 1;
  }

  const dataCw = new Uint8Array(spec.dataCodewords);
  for (let i = 0; i < spec.dataCodewords; i++) {
    let val = 0;
    for (let b = 0; b < 8; b++) val = (val << 1) | bits[i * 8 + b];
    dataCw[i] = val;
  }
  // Level L uses equal-length blocks through version 8.
  const length = dataCw.length / spec.blocks;
  const blocks = Array.from({ length: spec.blocks }, (_, i) =>
    dataCw.subarray(i * length, (i + 1) * length)
  );
  bits.length = 0;
  for (const group of [blocks, blocks.map(block => rsComputeEc(block, spec.ecPerBlock))]) {
    for (let i = 0; i < group[0].length; i++) {
      for (const block of group) pushBits(block[i], 8);
    }
  }

  const mat: boolean[][] = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  const reserved: boolean[][] = Array.from({ length: n }, () => Array<boolean>(n).fill(false));

  const setFixed = (r: number, c: number, dark: boolean): void => {
    if (r < 0 || c < 0 || r >= n || c >= n) return;
    mat[r][c] = dark;
    reserved[r][c] = true;
  };

  const drawFinder = (tr: number, tc: number): void => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = tr + dr;
        const c = tc + dc;
        if (r < 0 || c < 0 || r >= n || c >= n) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark =
          inOuter &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFixed(r, c, dark);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    setFixed(6, i, i % 2 === 0);
    setFixed(i, 6, i % 2 === 0);
  }

  // Alignment patterns overwrite timing lines but never finder patterns.
  for (const r of spec.alignment) {
    for (const c of spec.alignment) {
      if ((r === 6 && (c === 6 || c === n - 7)) || (r === n - 7 && c === 6)) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          setFixed(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }

  if (spec.version >= 7) {
    const versionBits = spec.version === 7 ? 0x07c94 : 0x085bc;
    for (let i = 0; i < 18; i++) {
      const a = n - 11 + i % 3;
      const b = Math.floor(i / 3);
      const dark = Boolean((versionBits >>> i) & 1);
      setFixed(a, b, dark);
      setFixed(b, a, dark);
    }
  }

  // Dark module
  setFixed(4 * spec.version + 9, 8, true);

  // Reserve format info cells
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][n - 1 - i] = true;
    reserved[n - 1 - i][8] = true;
  }

  // Place data bits in zigzag columns with mask 0 ((r + c) % 2 === 0)
  let bitIdx = 0;
  let upward = true;
  for (let col = n - 1; col >= 1; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < n; step++) {
      const r = upward ? n - 1 - step : step;
      for (const dc of [0, -1]) {
        const c = col + dc;
        if (reserved[r][c]) continue;
        const bit = bitIdx < bits.length ? bits[bitIdx] : 0;
        bitIdx += 1;
        const masked = (r + c) % 2 === 0 ? bit ^ 1 : bit;
        mat[r][c] = masked === 1;
      }
    }
    upward = !upward;
  }

  // Format info for EC Level L (01) + Mask 0 (000) -> 15-bit BCH + XOR 0x5412 = 0x77c4
  const formatBits = 0x77c4;
  const fBit = (idx: number): boolean => Boolean((formatBits >>> (14 - idx)) & 1);
  const coordsA: Array<[number, number]> = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
  ];
  const coordsB: Array<[number, number]> = [
    [n - 1, 8], [n - 2, 8], [n - 3, 8], [n - 4, 8], [n - 5, 8], [n - 6, 8], [n - 7, 8],
    [8, n - 8], [8, n - 7], [8, n - 6], [8, n - 5], [8, n - 4], [8, n - 3], [8, n - 2], [8, n - 1]
  ];
  for (let i = 0; i < 15; i++) {
    const dark = fBit(i);
    mat[coordsA[i][0]][coordsA[i][1]] = dark;
    mat[coordsB[i][0]][coordsB[i][1]] = dark;
  }

  return mat;
}

export function QrCodeSvg({
  value,
  size = 180
}: {
  value: string;
  size?: number;
}): React.ReactElement {
  const matrix = useMemo(() => encodeQrMatrix(value), [value]);
  if (!matrix) return <p role="alert">Link too long for QR. Use the URL below.</p>;
  const quiet = 4;
  const dim = matrix.length + quiet * 2;

  return (
    <svg
      shapeRendering="crispEdges"
      role="img"
      aria-label={`QR code to join room at ${value}`}
      width={size}
      height={size}
      viewBox={`0 0 ${dim} ${dim}`}
      style={{
        display: 'block',
        borderRadius: 12,
        background: '#FFFFFF',
        maxWidth: '100%',
        height: 'auto'
      }}
    >
      <rect width={dim} height={dim} fill="#FFFFFF" />
      {matrix.map((row, r) =>
        row.map((dark, c) =>
          dark ? (
            <rect
              key={`${r}-${c}`}
              x={c + quiet}
              y={r + quiet}
              width={1}
              height={1}
              fill="#0A0D12"
            />
          ) : null
        )
      )}
    </svg>
  );
}
