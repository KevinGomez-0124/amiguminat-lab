import type {
  CloseStyle,
  LoopMode,
  ParsedPiece,
  ParsedRound,
  PieceOrientation,
  PieceShapeMode,
  StartStyle,
  StitchBodyType,
  StitchStyle,
  StitchUnit,
  StuffingLevel,
} from '../types/amigurumi';
import { detectNeckTubeInfo } from '../engine/assemblyGraph';

export interface StitchStyleParams {
  style: StitchStyle;
  stitchWidth: number;
  pbHeight: number;
}

export const STITCH_STYLE_PARAMS: Record<StitchStyle, StitchStyleParams> = {
  X: { style: 'X', stitchWidth: 0.352, pbHeight: 0.394 },
  V: { style: 'V', stitchWidth: 0.36, pbHeight: 0.424 },
};

const BODY_HEIGHT_MULT: Record<StitchBodyType, number> = {
  pd: 0.42,
  pb: 1.0,
  pma: 1.48,
  pa: 1.98,
  dpa: 2.55,
  tpa: 3.1,
  cad: 0.62,
  bobble: 1.15,
  puff: 1.22,
  fp: 1.08,
  bp: 1.04,
  cangrejo: 0.92,
  picot: 1.32,
};

const BODY_WIDTH_MULT: Record<StitchBodyType, number> = {
  pd: 0.85,
  pb: 1.0,
  pma: 1.0,
  pa: 1.0,
  dpa: 1.0,
  tpa: 1.0,
  cad: 0.96,
  bobble: 1.08,
  puff: 1.1,
  fp: 1.0,
  bp: 1.0,
  cangrejo: 1.06,
  picot: 0.94,
};

export interface TopologyEdge {
  a: number;
  b: number;
  rest: number;
  kind: 'horizontal' | 'vertical' | 'cap';
  strain: number;
}

export interface RingSliceInfo {
  roundIndex: number;
  round: ParsedRound;
  nodeStart: number;
  count: number;
  parentCount: number;
  /** Mapped parent interval [start, end) in continuous parent-ring index units */
  parentSpanStart: Float32Array;
  parentSpanEnd: Float32Array;
}

export interface SolvedPiece {
  positions: Float32Array;
  normals: Float32Array;
  nodeCount: number;
  hasBottomCap: boolean;
  bottomCapNode: number;
  hasTopCap: boolean;
  topCapNode: number;
  rings: RingSliceInfo[];
  edges: TopologyEdge[];
  nodeStrain: Float32Array;
  nodeLoopMode: LoopMode[];
  minY: number;
  maxY: number;
  height: number;
  torsoHeight: number;
  headRegion: { startY: number; endY: number; maxRadius: number } | null;
  maxRadius: number;
  lateralRadius: number;
  topRingRadius: number;
  centroidX: number;
  centroidZ: number;
  meanStrain: number;
  orientation: PieceOrientation;
  shapeMode: PieceShapeMode;
  isOpenRows: boolean;
  ringAvgY: number[];
  ringAvgZ: number[];
}

interface DistanceConstraint {
  a: number;
  b: number;
  rest: number;
  stretchStiff: number;
  compressStiff: number;
  kind?: 'horizontal' | 'vertical' | 'cap' | 'seam' | 'tie';
}

type Vec3 = [number, number, number];

function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function norm3(a: Vec3): Vec3 {
  const l = Math.hypot(a[0], a[1], a[2]);
  if (l < 1e-8) return [0, 1, 0];
  return [a[0] / l, a[1] / l, a[2] / l];
}

function rotateAroundAxis(v: Vec3, axis: Vec3, angle: number): Vec3 {
  if (Math.abs(angle) < 1e-7) return v;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const kxv = cross3(axis, v);
  const kdv = dot3(axis, v) * (1 - c);
  return [
    v[0] * c + kxv[0] * s + axis[0] * kdv,
    v[1] * c + kxv[1] * s + axis[1] * kdv,
    v[2] * c + kxv[2] * s + axis[2] * kdv,
  ];
}

function getStitchWidth(stitch: StitchUnit | undefined, params: StitchStyleParams): number {
  const mult = stitch ? BODY_WIDTH_MULT[stitch.bodyType] ?? 1.0 : 1.0;
  return params.stitchWidth * mult;
}

function getStitchHeight(stitch: StitchUnit | undefined, params: StitchStyleParams): number {
  const mult = stitch ? BODY_HEIGHT_MULT[stitch.bodyType] ?? 1.0 : 1.0;
  return params.pbHeight * mult;
}

function averageAngle(angles: number[]): number {
  let sx = 0;
  let sy = 0;
  for (const a of angles) {
    sx += Math.cos(a);
    sy += Math.sin(a);
  }
  if (Math.hypot(sx, sy) < 1e-6) return angles[0] ?? 0;
  return Math.atan2(sy, sx);
}

function wrapIndex(idx: number, count: number): number {
  if (count <= 0) return 0;
  return ((idx % count) + count) % count;
}

function buildFallbackUnit(round: ParsedRound): StitchUnit {
  return {
    type: 'pb',
    bodyType: 'pb',
    shaping: 'normal',
    parentIndices: [],
    colorName: round.colorName,
    colorHex: round.colorHex,
    heightFactor: round.heightFactor || 1.0,
    yarnFactor: 1.0,
    loopMode: round.loopMode,
  };
}

function computeVertexNormals(
  positions: Float32Array,
  normals: Float32Array,
  rings: RingSliceInfo[],
  bottomCapNode: number,
  topCapNode: number
) {
  normals.fill(0);

  for (let r = 0; r < rings.length; r += 1) {
    const ring = rings[r];
    const count = ring.count;
    if (count === 0) continue;

    const isShort = ring.round.isShortRow === true;
    for (let j = 0; j < count; j += 1) {
      const idx = ring.nodeStart + j;
      const prev = ring.nodeStart + (isShort ? Math.max(0, j - 1) : wrapIndex(j - 1, count));
      const next = ring.nodeStart + (isShort ? Math.min(count - 1, j + 1) : wrapIndex(j + 1, count));

      // Horizontal tangent T_u (along increasing theta)
      const tux = positions[next * 3] - positions[prev * 3];
      const tuy = positions[next * 3 + 1] - positions[prev * 3 + 1];
      const tuz = positions[next * 3 + 2] - positions[prev * 3 + 2];

      // Meridional tangent T_v (along increasing round r)
      let tvx = 0;
      let tvy = 1;
      let tvz = 0;

      if (r > 0 && r < rings.length - 1) {
        const below = rings[r - 1];
        const above = rings[r + 1];
        const pb = below.nodeStart + wrapIndex(Math.round((j / count) * below.count), below.count);
        const pa = above.nodeStart + wrapIndex(Math.round((j / count) * above.count), above.count);
        tvx = positions[pa * 3] - positions[pb * 3];
        tvy = positions[pa * 3 + 1] - positions[pb * 3 + 1];
        tvz = positions[pa * 3 + 2] - positions[pb * 3 + 2];
      } else if (r === 0 && rings.length > 1) {
        const above = rings[1];
        const pa = above.nodeStart + wrapIndex(Math.round((j / count) * above.count), above.count);
        const baseIdx = bottomCapNode >= 0 ? bottomCapNode : idx;
        tvx = positions[pa * 3] - positions[baseIdx * 3];
        tvy = positions[pa * 3 + 1] - positions[baseIdx * 3 + 1];
        tvz = positions[pa * 3 + 2] - positions[baseIdx * 3 + 2];
      } else if (r === rings.length - 1 && rings.length > 1) {
        const below = rings[r - 1];
        const pb = below.nodeStart + wrapIndex(Math.round((j / count) * below.count), below.count);
        const topIdx = topCapNode >= 0 ? topCapNode : idx;
        tvx = positions[topIdx * 3] - positions[pb * 3];
        tvy = positions[topIdx * 3 + 1] - positions[pb * 3 + 1];
        tvz = positions[topIdx * 3 + 2] - positions[pb * 3 + 2];
      }

      // Right-hand cross product: T_v × T_u points OUTWARD when theta goes CCW from +Y
      const nx = tvy * tuz - tvz * tuy;
      const ny = tvz * tux - tvx * tuz;
      const nz = tvx * tuy - tvy * tux;
      const nLen = Math.hypot(nx, ny, nz);
      if (nLen > 1e-6) {
        normals[idx * 3] = nx / nLen;
        normals[idx * 3 + 1] = ny / nLen;
        normals[idx * 3 + 2] = nz / nLen;
      } else {
        normals[idx * 3 + 1] = 1;
      }
    }
  }

  if (bottomCapNode >= 0 && rings.length > 0) {
    const r0 = rings[0];
    const cx = positions[bottomCapNode * 3];
    const cy = positions[bottomCapNode * 3 + 1];
    const cz = positions[bottomCapNode * 3 + 2];
    let snx = 0;
    let sny = 0;
    let snz = 0;
    for (let j = 0; j < r0.count; j += 1) {
      const i0 = r0.nodeStart + j;
      const i1 = r0.nodeStart + wrapIndex(j + 1, r0.count);
      const ax = positions[i0 * 3] - cx;
      const ay = positions[i0 * 3 + 1] - cy;
      const az = positions[i0 * 3 + 2] - cz;
      const bx = positions[i1 * 3] - cx;
      const by = positions[i1 * 3 + 1] - cy;
      const bz = positions[i1 * 3 + 2] - cz;
      snx += ay * bz - az * by;
      sny += az * bx - ax * bz;
      snz += ax * by - ay * bx;
    }
    const len = Math.hypot(snx, sny, snz);
    if (len > 1e-6) {
      normals[bottomCapNode * 3] = snx / len;
      normals[bottomCapNode * 3 + 1] = sny / len;
      normals[bottomCapNode * 3 + 2] = snz / len;
    } else {
      normals[bottomCapNode * 3] = 0;
      normals[bottomCapNode * 3 + 1] = -1;
      normals[bottomCapNode * 3 + 2] = 0;
    }
  }
  if (topCapNode >= 0 && rings.length > 0) {
    const lastR = rings[rings.length - 1];
    const cx = positions[topCapNode * 3];
    const cy = positions[topCapNode * 3 + 1];
    const cz = positions[topCapNode * 3 + 2];
    let snx = 0;
    let sny = 0;
    let snz = 0;
    for (let j = 0; j < lastR.count; j += 1) {
      const i0 = lastR.nodeStart + j;
      const i1 = lastR.nodeStart + wrapIndex(j + 1, lastR.count);
      const ax = positions[i1 * 3] - cx;
      const ay = positions[i1 * 3 + 1] - cy;
      const az = positions[i1 * 3 + 2] - cz;
      const bx = positions[i0 * 3] - cx;
      const by = positions[i0 * 3 + 1] - cy;
      const bz = positions[i0 * 3 + 2] - cz;
      snx += ay * bz - az * by;
      sny += az * bx - ax * bz;
      snz += ax * by - ay * bx;
    }
    const len = Math.hypot(snx, sny, snz);
    if (len > 1e-6) {
      normals[topCapNode * 3] = snx / len;
      normals[topCapNode * 3 + 1] = sny / len;
      normals[topCapNode * 3 + 2] = snz / len;
    } else {
      normals[topCapNode * 3] = 0;
      normals[topCapNode * 3 + 1] = 1;
      normals[topCapNode * 3 + 2] = 0;
    }
  }
}

function applyRigidOrientation(
  positions: Float32Array,
  normals: Float32Array,
  nodeCount: number,
  orientation: PieceOrientation
) {
  if (orientation === 'abajo-arriba' || nodeCount === 0) return;

  let rawMinY = Infinity;
  let rawMaxY = -Infinity;
  for (let i = 0; i < nodeCount; i += 1) {
    const y = positions[i * 3 + 1];
    if (y < rawMinY) rawMinY = y;
    if (y > rawMaxY) rawMaxY = y;
  }
  const rawH = Math.max(0.01, rawMaxY - rawMinY);

  if (orientation === 'arriba-abajo') {
    // 180° rigid rotation around Z (det = +1): preserves outward winding and keeps +Z front facing forward
    for (let i = 0; i < nodeCount; i += 1) {
      positions[i * 3] = -positions[i * 3];
      positions[i * 3 + 1] = rawMaxY - positions[i * 3 + 1];
      normals[i * 3] = -normals[i * 3];
      normals[i * 3 + 1] = -normals[i * 3 + 1];
    }
    return;
  }

  // 'horizontal': -90° rigid rotation around X (det = +1):
  // canonical y=0 (nose tip) -> +Z front, y=H (occiput) -> -Z back, +Z (forehead) -> +Y up, -Z (throat) -> -Y down
  const zShift = rawH * 0.45;
  for (let i = 0; i < nodeCount; i += 1) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1] - rawMinY;
    const z = positions[i * 3 + 2];
    positions[i * 3] = x;
    positions[i * 3 + 1] = z;
    positions[i * 3 + 2] = -y + zShift;

    const nx = normals[i * 3];
    const ny = normals[i * 3 + 1];
    const nz = normals[i * 3 + 2];
    normals[i * 3] = nx;
    normals[i * 3 + 1] = nz;
    normals[i * 3 + 2] = -ny;
  }
}

function finalizeRingMetrics(
  positions: Float32Array,
  rings: RingSliceInfo[],
  nodeCount: number
): {
  minY: number;
  maxY: number;
  height: number;
  centroidX: number;
  centroidZ: number;
  maxRadius: number;
  lateralRadius: number;
  topRingRadius: number;
  ringAvgY: number[];
  ringAvgZ: number[];
} {
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < nodeCount; i += 1) {
    const y = positions[i * 3 + 1];
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minY)) minY = 0;
  for (let i = 0; i < nodeCount; i += 1) {
    positions[i * 3 + 1] -= minY;
  }
  maxY = Number.isFinite(maxY) ? maxY - minY : 0;
  minY = 0;

  let sumX = 0;
  let sumZ = 0;
  for (let i = 0; i < nodeCount; i += 1) {
    sumX += positions[i * 3];
    sumZ += positions[i * 3 + 2];
  }
  const centroidX = nodeCount > 0 ? sumX / nodeCount : 0;
  const centroidZ = nodeCount > 0 ? sumZ / nodeCount : 0;

  let maxRadius = 0.25;
  let lateralRadius = 0.25;
  for (let i = 0; i < nodeCount; i += 1) {
    const absX = Math.abs(positions[i * 3] - centroidX);
    if (absX > lateralRadius) lateralRadius = absX;
    const rad = Math.hypot(positions[i * 3] - centroidX, positions[i * 3 + 2] - centroidZ);
    if (rad > maxRadius) maxRadius = rad;
  }

  let topRingRadius = maxRadius;
  if (rings.length > 0) {
    const top = rings[rings.length - 1];
    let rSum = 0;
    for (let j = 0; j < top.count; j += 1) {
      const idx = top.nodeStart + j;
      rSum += Math.hypot(positions[idx * 3] - centroidX, positions[idx * 3 + 2] - centroidZ);
    }
    topRingRadius = Math.max(0.18, rSum / Math.max(1, top.count));
  }

  const ringAvgY: number[] = [];
  const ringAvgZ: number[] = [];
  for (let r = 0; r < rings.length; r += 1) {
    const rr = rings[r];
    let sy = 0;
    let sz = 0;
    for (let j = 0; j < rr.count; j += 1) {
      const idx = rr.nodeStart + j;
      sy += positions[idx * 3 + 1];
      sz += positions[idx * 3 + 2];
    }
    ringAvgY.push(sy / Math.max(1, rr.count));
    ringAvgZ.push(sz / Math.max(1, rr.count));
  }

  return {
    minY,
    maxY,
    height: Math.max(0, maxY - minY),
    centroidX,
    centroidZ,
    maxRadius,
    lateralRadius,
    topRingRadius,
    ringAvgY,
    ringAvgZ,
  };
}

function solveOpenRowsPiece(
  visibleRounds: ParsedRound[],
  params: StitchStyleParams,
  orientation: PieceOrientation,
  shapeMode: PieceShapeMode
): SolvedPiece {
  const rings: RingSliceInfo[] = [];
  const nodeLoopMode: LoopMode[] = [];
  let nextNode = 0;
  for (let r = 0; r < visibleRounds.length; r += 1) {
    const round = visibleRounds[r];
    const count = Math.max(1, round.producedCount);
    const parentCount = r > 0 ? Math.max(1, visibleRounds[r - 1].producedCount) : 0;
    const nodeStart = nextNode;
    nextNode += count;
    for (let j = 0; j < count; j += 1) {
      const unit = round.stitches[j];
      nodeLoopMode.push(unit ? unit.loopMode : round.loopMode);
    }
    rings.push({
      roundIndex: r,
      round,
      nodeStart,
      count,
      parentCount,
      parentSpanStart: new Float32Array(count),
      parentSpanEnd: new Float32Array(count),
    });
  }

  const nodeCount = nextNode;
  const positions = new Float32Array(nodeCount * 3);
  const normals = new Float32Array(nodeCount * 3);
  const edges: TopologyEdge[] = [];

  let cursorY = 0;
  const rowWidths: number[] = [];
  const rowHeights: number[] = [];
  for (let r = 0; r < rings.length; r += 1) {
    const rr = rings[r];
    let w = 0;
    let h = 0;
    for (let j = 0; j < rr.count; j += 1) {
      const unit = rr.round.stitches[j] ?? buildFallbackUnit(rr.round);
      w += getStitchWidth(unit, params);
      h += getStitchHeight(unit, params);
    }
    rowWidths.push(Math.max(params.stitchWidth * 0.64, w));
    rowHeights.push(h / Math.max(1, rr.count));
  }

  const totalH = Math.max(0.2, rowHeights.reduce((acc, h) => acc + h, 0) - rowHeights[0] * 0.4);
  const maxW = Math.max(0.3, ...rowWidths);

  for (let r = 0; r < rings.length; r += 1) {
    const rr = rings[r];
    const count = rr.count;
    const isOuterRow = rings.length >= 3 && (r === 0 || r === rings.length - 1);
    const width = rowWidths[r] * (isOuterRow ? 0.92 : 1.0);
    const yNorm = r / Math.max(1, rings.length - 1);
    if (r > 0) cursorY += rowHeights[r] * 0.92;

    for (let j = 0; j < count; j += 1) {
      const t = count === 1 ? 0.5 : j / (count - 1);
      const x = (t - 0.5) * width;
      const xNorm = x / Math.max(0.2, maxW * 0.5);
      // Soft C-cupped organic curvature along flat crocheted ear/flap
      const z = -0.15 * xNorm * xNorm + 0.065 * Math.sin(Math.PI * yNorm);
      const idx = rr.nodeStart + j;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = cursorY;
      positions[idx * 3 + 2] = z;

      // Approximate smooth +Z normal tilted slightly outward at edges
      const nx = xNorm * 0.24;
      const ny = (0.5 - yNorm) * 0.08;
      const nz = 1.0;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      normals[idx * 3] = nx / nLen;
      normals[idx * 3 + 1] = ny / nLen;
      normals[idx * 3 + 2] = nz / nLen;

      if (r > 0) {
        const prevCount = rings[r - 1].count;
        rr.parentSpanStart[j] = (j / count) * prevCount;
        rr.parentSpanEnd[j] = ((j + 1) / count) * prevCount;
      }
      if (j > 0) {
        edges.push({
          a: idx - 1,
          b: idx,
          rest: width / Math.max(1, count - 1),
          kind: 'horizontal',
          strain: 1,
        });
      }
    }
  }

  applyRigidOrientation(positions, normals, nodeCount, orientation);
  const metrics = finalizeRingMetrics(positions, rings, nodeCount);

  return {
    positions,
    normals,
    nodeCount,
    hasBottomCap: false,
    bottomCapNode: -1,
    hasTopCap: false,
    topCapNode: -1,
    rings,
    edges,
    nodeStrain: new Float32Array(nodeCount).fill(1),
    nodeLoopMode,
    minY: metrics.minY,
    maxY: metrics.maxY,
    height: Math.max(totalH * 0.4, metrics.height),
    torsoHeight: metrics.height,
    headRegion: null,
    maxRadius: Math.max(maxW * 0.5, metrics.maxRadius),
    lateralRadius: Math.max(maxW * 0.5, metrics.lateralRadius),
    topRingRadius: metrics.topRingRadius,
    centroidX: metrics.centroidX,
    centroidZ: metrics.centroidZ,
    meanStrain: 1,
    orientation,
    shapeMode,
    isOpenRows: true,
    ringAvgY: metrics.ringAvgY,
    ringAvgZ: metrics.ringAvgZ,
  };
}

export function solveCrochetPiece(
  _piece: ParsedPiece,
  visibleRounds: ParsedRound[],
  stitchStyle: StitchStyle = 'X',
  shapeModeOverride?: PieceShapeMode
): SolvedPiece {
  const params = STITCH_STYLE_PARAMS[stitchStyle] ?? STITCH_STYLE_PARAMS.X;
  const shapeMode: PieceShapeMode = shapeModeOverride ?? _piece.shapeMode ?? 'normal';
  const orientation: PieceOrientation = _piece.orientation ?? 'abajo-arriba';

  if (visibleRounds.length === 0) {
    return {
      positions: new Float32Array(0),
      normals: new Float32Array(0),
      nodeCount: 0,
      hasBottomCap: false,
      bottomCapNode: -1,
      hasTopCap: false,
      topCapNode: -1,
      rings: [],
      edges: [],
      nodeStrain: new Float32Array(0),
      nodeLoopMode: [],
      minY: 0,
      maxY: 0,
      height: 0,
      torsoHeight: 0,
      headRegion: null,
      maxRadius: 0,
      lateralRadius: 0,
      topRingRadius: 0,
      centroidX: 0,
      centroidZ: 0,
      meanStrain: 1,
      orientation,
      shapeMode,
      isOpenRows: false,
      ringAvgY: [],
      ringAvgZ: [],
    };
  }

  // Dedicated true flat back-and-forth turned rows solver (e.g. dog ears, capes, flaps)
  if (shapeMode === 'filas') {
    return solveOpenRowsPiece(visibleRounds, params, orientation, shapeMode);
  }

  // Guarantee single-round pieces always emit a bottom fan so no 0-triangle mesh is ever sent to WebGL
  const hasBottomCap =
    visibleRounds.length === 1 ||
    visibleRounds[0].isMagicRing ||
    visibleRounds[0].producedCount <= 12;
  let nextNode = 0;
  const bottomCapNode = hasBottomCap ? nextNode++ : -1;

  const rings: RingSliceInfo[] = [];
  const ringAngles: number[][] = [];
  const nodeLoopMode: LoopMode[] = [];
  if (hasBottomCap) nodeLoopMode.push('BOTH');

  for (let r = 0; r < visibleRounds.length; r += 1) {
    const round = visibleRounds[r];
    const count = Math.max(1, round.producedCount);
    const parentCount = r > 0 ? Math.max(1, visibleRounds[r - 1].producedCount) : 0;
    const nodeStart = nextNode;
    nextNode += count;

    for (let j = 0; j < count; j += 1) {
      const unit = round.stitches[j];
      nodeLoopMode.push(unit ? unit.loopMode : round.loopMode);
    }

    rings.push({
      roundIndex: r,
      round,
      nodeStart,
      count,
      parentCount,
      parentSpanStart: new Float32Array(count),
      parentSpanEnd: new Float32Array(count),
    });
    ringAngles.push(new Array(count).fill(0));
  }

  const lastRound = visibleRounds[visibleRounds.length - 1];
  const prevRound = visibleRounds.length >= 2 ? visibleRounds[visibleRounds.length - 2] : null;
  const effectiveStartStyle: StartStyle =
    _piece.startStyle === 'cadena-oval' ||
    (_piece.startStyle !== 'anillo' &&
      visibleRounds.length >= 2 &&
      visibleRounds[0].stitches.length >= 3 &&
      visibleRounds[0].stitches.every((s) => s.type === 'cad') &&
      visibleRounds[1].consumedCount > visibleRounds[0].producedCount)
      ? 'cadena-oval'
      : 'anillo';
  const rawTopCap =
    visibleRounds.length >= 3 &&
    prevRound !== null &&
    !lastRound.isShortRow &&
    lastRound.producedCount <= 8 &&
    lastRound.producedCount < prevRound.producedCount;
  const effectiveCloseStyle: CloseStyle =
    _piece.closeStyle === 'doblado' || shapeMode === 'borde-aplanado'
      ? 'doblado'
      : _piece.closeStyle === 'anillo' || (_piece.closeStyle !== 'abierto' && rawTopCap)
        ? 'anillo'
        : 'abierto';
  const hasTopCap = effectiveCloseStyle === 'anillo' && rawTopCap;
  const topCapNode = hasTopCap ? nextNode++ : -1;
  if (hasTopCap) nodeLoopMode.push('BOTH');

  // Detect early flat standing BLO sole (e.g. boots/shoes/feet worked in BLO around ring 2-4)
  let soleEndRingIdx = -1;
  if (shapeMode === 'normal' && rings.length >= 4) {
    const searchLimit = Math.min(5, rings.length - 2);
    for (let r = 1; r <= searchLimit; r += 1) {
      const rr = rings[r];
      const bloCount =
        rr.round.stitches.length > 0
          ? rr.round.stitches.filter((s) => s.loopMode === 'BLO').length
          : rr.round.loopMode === 'BLO'
            ? rr.count
            : 0;
      if (bloCount >= rr.count * 0.7 && rings[r - 1].count >= rings[0].count) {
        soleEndRingIdx = r;
        break;
      }
    }
  }

  const isClosedLike = hasTopCap || (rings.length >= 4 && rings[rings.length - 1].count <= 12);
  const isMonotonicOpenDisk =
    !hasTopCap &&
    effectiveCloseStyle !== 'doblado' &&
    effectiveStartStyle !== 'cadena-oval' &&
    soleEndRingIdx === -1 &&
    rings.length >= 2 &&
    rings.every((rr, idx) => !rr.round.isShortRow && (idx === 0 || rr.count > rings[idx - 1].count));

  const effectiveStuffing: StuffingLevel =
    _piece.stuffingLevel && _piece.stuffingLevel !== 'auto'
      ? _piece.stuffingLevel
      : shapeMode === 'plana' || shapeMode === 'parche' || shapeMode === 'hoja' || isMonotonicOpenDisk
        ? 'sin-relleno'
        : effectiveCloseStyle === 'doblado'
          ? 'ligero'
          : isClosedLike
            ? 'firme'
            : 'ligero';

  const nodeCount = nextNode;
  const positions = new Float32Array(nodeCount * 3);
  const invMass = new Float32Array(nodeCount).fill(1);
  if (bottomCapNode >= 0) {
    invMass[bottomCapNode] = 0; // Pin ring0 center at (0,0,0)
  }

  // Incremental 3D tangent-frame (Bishop / parallel-transport) ring initialization
  const ringFrames: Array<{ C: Vec3; U: Vec3; V: Vec3; N: Vec3 }> = new Array(rings.length);
  const ringBaseRadii: number[] = new Array(rings.length).fill(0.35);
  const ringIsBalancedBend: boolean[] = new Array(rings.length).fill(false);
  const stitchParentNodeList: number[][] = Array.from({ length: nodeCount }, () => []);
  const ovalBaseHalfL =
    effectiveStartStyle === 'cadena-oval'
      ? Math.max(
          params.stitchWidth * 0.48,
          (Math.max(2, rings[0].count - 1) * params.stitchWidth * 0.46) * 0.5
        )
      : 0;
  const ovalBaseRCap = effectiveStartStyle === 'cadena-oval' ? params.stitchWidth * 0.36 : 0;

  let isHyperbolicSurface = false;

  for (let r = 0; r < rings.length; r += 1) {
    const ring = rings[r];
    const count = ring.count;
    const stitches = ring.round.stitches;

    let circ = 0;
    let avgH = 0;
    for (let j = 0; j < count; j += 1) {
      const unit = stitches[j] ?? buildFallbackUnit(ring.round);
      circ += getStitchWidth(unit, params);
      avgH += getStitchHeight(unit, params);
    }
    avgH /= count;
    const radius = Math.max(params.stitchWidth * 0.45, circ / (2 * Math.PI));
    ringBaseRadii[r] = radius;

    if (r === 0) {
      ringFrames[0] = { C: [0, 0, 0], U: [1, 0, 0], V: [0, 0, 1], N: [0, 1, 0] };
      if (effectiveStartStyle === 'cadena-oval') {
        for (let j = 0; j < count; j += 1) {
          // Stadium/capsule around central chain spine along U (±X); preserves same winding as circular r=0
          const phi = Math.PI + (j / count) * Math.PI * 2;
          ringAngles[0][j] = phi;
          const cp = Math.cos(phi);
          const sp = Math.sin(phi);
          const x = Math.sign(cp) * Math.pow(Math.abs(cp), 0.72) * (ovalBaseHalfL + ovalBaseRCap);
          const z = Math.sign(sp) * Math.pow(Math.abs(sp), 0.72) * ovalBaseRCap;
          const idx = ring.nodeStart + j;
          positions[idx * 3] = x;
          positions[idx * 3 + 1] = 0;
          positions[idx * 3 + 2] = z;
        }
      } else {
        for (let j = 0; j < count; j += 1) {
          // j=0 sits at back (-Z) hiding seam; j=count/2 sits dead-center front (+Z) for tapestry
          const theta = -Math.PI / 2 + (j / count) * Math.PI * 2;
          ringAngles[0][j] = theta;
          const idx = ring.nodeStart + j;
          positions[idx * 3] = Math.cos(theta) * radius;
          positions[idx * 3 + 1] = 0;
          positions[idx * 3 + 2] = Math.sin(theta) * radius;
        }
      }
      continue;
    }

    if (ring.round.isShortRow) {
      let baseIdx = r - 1;
      let shortDepth = 1;
      while (baseIdx > 0 && rings[baseIdx].round.isShortRow) {
        baseIdx -= 1;
        shortDepth += 1;
      }
      const baseR = ringBaseRadii[baseIdx];
      const baseFrame = ringFrames[baseIdx];
      ringBaseRadii[r] = baseR;
      ringFrames[r] = baseFrame;
      const avgW = circ / Math.max(1, count);
      const halfArc = Math.min(
        Math.PI * 0.72,
        ((Math.max(1, count - 1) * avgW) / Math.max(0.3, baseR)) * 0.5
      );
      const lift = avgH * 0.85 * shortDepth;
      const prevRowRing = rings[r - 1];
      const prevRowAngles = ringAngles[r - 1];
      for (let j = 0; j < count; j += 1) {
        const t = count === 1 ? 0.5 : j / (count - 1);
        const ang = Math.PI / 2 + (t - 0.5) * 2 * halfArc;
        ringAngles[r][j] = ang;
        const arch = Math.sin(t * Math.PI);
        const localR = baseR + avgH * 0.14 * arch;
        const uCoord = Math.cos(ang) * localR;
        const vCoord = Math.sin(ang) * localR;
        const nCoord = lift * (0.65 + 0.35 * arch);
        const idx = ring.nodeStart + j;
        positions[idx * 3] =
          baseFrame.C[0] + baseFrame.U[0] * uCoord + baseFrame.V[0] * vCoord + baseFrame.N[0] * nCoord;
        positions[idx * 3 + 1] =
          baseFrame.C[1] + baseFrame.U[1] * uCoord + baseFrame.V[1] * vCoord + baseFrame.N[1] * nCoord;
        positions[idx * 3 + 2] =
          baseFrame.C[2] + baseFrame.U[2] * uCoord + baseFrame.V[2] * vCoord + baseFrame.N[2] * nCoord;

        let bestP = 0;
        let bestDiff = Infinity;
        for (let pj = 0; pj < prevRowRing.count; pj += 1) {
          const d = Math.abs(
            Math.atan2(Math.sin(prevRowAngles[pj] - ang), Math.cos(prevRowAngles[pj] - ang))
          );
          if (d < bestDiff) {
            bestDiff = d;
            bestP = pj;
          }
        }
        stitchParentNodeList[idx] = [prevRowRing.nodeStart + bestP];
        if (prevRowRing.round.isShortRow) {
          const s0 = (j / count) * Math.max(1, prevRowRing.count - 1);
          const s1 = ((j + 1) / count) * Math.max(1, prevRowRing.count - 1);
          ring.parentSpanStart[j] = s0 + 0.5;
          ring.parentSpanEnd[j] = s1 + 0.5;
        } else {
          const angStart = Math.PI / 2 + (j / count - 0.5) * 2 * halfArc;
          const angEnd = Math.PI / 2 + ((j + 1) / count - 0.5) * 2 * halfArc;
          const s0 = ((angStart + Math.PI / 2) / (Math.PI * 2)) * prevRowRing.count;
          const s1 = ((angEnd + Math.PI / 2) / (Math.PI * 2)) * prevRowRing.count;
          ring.parentSpanStart[j] = s0 + 0.5;
          ring.parentSpanEnd[j] = s1 + 0.5;
        }
      }
      continue;
    }

    let prevFullIdx = r - 1;
    while (prevFullIdx > 0 && rings[prevFullIdx].round.isShortRow) {
      prevFullIdx -= 1;
    }
    const prevRing = rings[prevFullIdx];
    const prevCount = prevRing.count;
    const prevR = ringBaseRadii[prevFullIdx];
    const prevFrame = ringFrames[prevFullIdx];
    const dr = radius - prevR;
    let prevCirc = 0;
    for (let pj = 0; pj < prevCount; pj += 1) {
      prevCirc += getStitchWidth(prevRing.round.stitches[pj], params);
    }
    const prevAvgW = prevCirc / Math.max(1, prevCount);

    // Group siblings sharing the same single parent (increases) to split angular sector cleanly
    const parentGroups = new Map<number, number[]>();
    const isOvalRound1 = r === 1 && effectiveStartStyle === 'cadena-oval';
    const hasReliableParents =
      !isOvalRound1 &&
      ring.round.consumedCount === prevCount &&
      stitches.length === count &&
      stitches.some((s) => s.parentIndices.length > 0);

    for (let j = 0; j < count; j += 1) {
      const unit = stitches[j];
      if (hasReliableParents && unit && unit.parentIndices.length > 0) {
        const pIndices = unit.parentIndices.map((p) => wrapIndex(p, prevCount));
        if (pIndices.length === 1) {
          const pk = pIndices[0];
          const grp = parentGroups.get(pk);
          if (grp) grp.push(j);
          else parentGroups.set(pk, [j]);
        }
        ring.parentSpanStart[j] = Math.min(...pIndices);
        ring.parentSpanEnd[j] = Math.max(...pIndices) + 1;
        stitchParentNodeList[ring.nodeStart + j] = pIndices.map((p) => prevRing.nodeStart + p);
      } else {
        // Uniform continuous wrapping (oval chain round 2 or temporarily mismatched counts while editing)
        const s0 = (j / count) * prevCount;
        const s1 = ((j + 1) / count) * prevCount;
        ring.parentSpanStart[j] = s0;
        ring.parentSpanEnd[j] = s1;
        const pMid = wrapIndex(Math.floor((s0 + s1) * 0.5), prevCount);
        stitchParentNodeList[ring.nodeStart + j] = [prevRing.nodeStart + pMid];
      }
    }

    // Inherit smooth circular angles and subtract circular mean drift so tapestry stays dead-center (+Z)
    const prevAngles = ringAngles[prevFullIdx];
    const basePhase = effectiveStartStyle === 'cadena-oval' ? Math.PI : -Math.PI / 2;
    let driftSin = 0;
    let driftCos = 0;

    for (let j = 0; j < count; j += 1) {
      const pNodes = stitchParentNodeList[ring.nodeStart + j];
      let baseAngle = basePhase + (j / count) * Math.PI * 2;
      if (hasReliableParents && pNodes.length > 0) {
        const localP = pNodes.map((n) => n - prevRing.nodeStart);
        baseAngle = averageAngle(localP.map((p) => prevAngles[p]));
        if (localP.length === 1) {
          const grp = parentGroups.get(localP[0]);
          if (grp && grp.length > 1) {
            const posInGrp = grp.indexOf(j);
            const sector = (Math.PI * 2) / prevCount;
            const spread = ((posInGrp + 0.5) / grp.length - 0.5) * sector * 0.72;
            baseAngle += spread;
          }
        }
      }
      const targetAngle = basePhase + (j / count) * Math.PI * 2;
      const angDiff = Math.atan2(
        Math.sin(baseAngle - targetAngle),
        Math.cos(baseAngle - targetAngle)
      );
      const blendedAngle = targetAngle + angDiff * 0.25;
      ringAngles[r][j] = blendedAngle;
      driftSin += Math.sin(blendedAngle - targetAngle);
      driftCos += Math.cos(blendedAngle - targetAngle);
    }

    const meanDrift = Math.atan2(driftSin, driftCos);

    // Fix exact parent span continuity across wrap-around seams BEFORE computing excess arc length
    if (hasReliableParents) {
      for (let j = 0; j < count; j += 1) {
        const unit = stitches[j];
        if (!unit || unit.parentIndices.length === 0) continue;
        const pIndices = unit.parentIndices;
        if (pIndices.length === 1) {
          const pk = wrapIndex(pIndices[0], prevCount);
          const grp = parentGroups.get(pk) ?? [j];
          const k = grp.indexOf(j);
          const gLen = grp.length;
          ring.parentSpanStart[j] = pk + k / gLen;
          ring.parentSpanEnd[j] = pk + (k + 1) / gLen;
        } else {
          const p0 = wrapIndex(pIndices[0], prevCount);
          ring.parentSpanStart[j] = p0;
          ring.parentSpanEnd[j] = p0 + pIndices.length;
        }
      }
    }

    // Discrete curvature dipoles: excess arc length (inc/dec asymmetry) & differential stitch height
    let eU = 0;
    let eV = 0;
    let incSum = 0;
    let decSum = 0;
    let hU = 0;
    let hV = 0;
    let vecX = 0;
    let vecZ = 0;
    let shapingWeight = 0;

    for (let j = 0; j < count; j += 1) {
      const baseAngle = ringAngles[r][j] - meanDrift;
      ringAngles[r][j] = baseAngle;
      const ca = Math.cos(baseAngle);
      const sa = Math.sin(baseAngle);
      const unit = stitches[j] ?? buildFallbackUnit(ring.round);
      const wj = getStitchWidth(unit, params);
      const hj = getStitchHeight(unit, params);
      const span = Math.max(0.1, ring.parentSpanEnd[j] - ring.parentSpanStart[j]);
      const excess = wj - span * prevAvgW;
      eU += excess * ca;
      eV += excess * sa;
      if (excess > 0) incSum += excess;
      else decSum += -excess;

      const dh = hj - avgH;
      hU += dh * ca;
      hV += dh * sa;

      const sw = unit.shaping === 'inc' ? 1 : unit.shaping === 'dec' ? -1 : 0;
      if (sw !== 0) {
        vecX += ca * sw;
        vecZ += sa * sw;
        shapingWeight += Math.abs(sw);
      }
    }
    hU *= 2 / count;
    hV *= 2 / count;

    const eMag = Math.hypot(eU, eV);
    const hMag = Math.hypot(hU, hV);
    const avgR = Math.max(params.stitchWidth * 0.6, (radius + prevR) * 0.5);
    const isBalancedBend =
      !isMonotonicOpenDisk &&
      effectiveStartStyle !== 'cadena-oval' &&
      Math.min(incSum, decSum) > 0.25 * params.stitchWidth &&
      eMag > 0.12 * params.stitchWidth;
    ringIsBalancedBend[r] = isBalancedBend;

    const asymMag = shapingWeight > 0 ? Math.hypot(vecX, vecZ) : 0;
    const asymmetry = shapingWeight > 0 ? Math.min(1, asymMag / shapingWeight) : 0;
    const hasAsym = !isBalancedBend && asymmetry > 0.25 && asymMag > 1e-4;
    const pxDir = hasAsym ? vecX / asymMag : 0;
    const pzDir = hasAsym ? vecZ / asymMag : 0;

    // Tilt ring plane toward the SHORT side (-eDir) for balanced bends and/or shorter stitch side (-hDir)
    let tiltDU = 0;
    let tiltDV = 0;
    if (isBalancedBend) {
      const bendRad = Math.min(0.48, Math.max(0, (eMag / (Math.PI * avgR)) * 0.72));
      tiltDU += (-eU / eMag) * bendRad;
      tiltDV += (-eV / eMag) * bendRad;
    }
    if (hMag > 0.08 * params.pbHeight) {
      const heightRad = Math.min(0.28, Math.max(0, (hMag / (2 * avgR)) * 0.45));
      tiltDU += (-hU / hMag) * heightRad;
      tiltDV += (-hV / hMag) * heightRad;
    }

    const tiltAngle = Math.hypot(tiltDU, tiltDV);
    let currU = prevFrame.U;
    let currV = prevFrame.V;
    let currN = prevFrame.N;
    if (tiltAngle > 1e-4 && !isMonotonicOpenDisk) {
      const dirWorld = norm3([
        (tiltDU * prevFrame.U[0] + tiltDV * prevFrame.V[0]) / tiltAngle,
        (tiltDU * prevFrame.U[1] + tiltDV * prevFrame.V[1]) / tiltAngle,
        (tiltDU * prevFrame.U[2] + tiltDV * prevFrame.V[2]) / tiltAngle,
      ]);
      const axis = norm3(cross3(prevFrame.N, dirWorld));
      currN = norm3(rotateAroundAxis(prevFrame.N, axis, tiltAngle));
      currU = norm3(rotateAroundAxis(prevFrame.U, axis, tiltAngle));
      currV = norm3(cross3(currU, currN));
      currU = norm3(cross3(currN, currV));
    }

    const nMid = norm3([
      prevFrame.N[0] + currN[0],
      prevFrame.N[1] + currN[1],
      prevFrame.N[2] + currN[2],
    ]);

    // Step height according to discrete Gaussian curvature regime (hyperbolic K<0 vs Euclidean K=0 vs spherical K>0)
    const isHyperbolicStep = isMonotonicOpenDisk && dr > avgH * 1.02;
    if (isHyperbolicStep) {
      isHyperbolicSurface = true;
    }
    let dy: number;
    if (isHyperbolicStep) {
      dy = avgH * 0.18;
    } else if (isMonotonicOpenDisk && dr > avgH * 0.65) {
      dy = Math.sqrt(Math.max(0.01, avgH * avgH - Math.min(dr, avgH * 0.96) ** 2)) * 0.45;
    } else {
      const drClamped = Math.min(Math.abs(dr), avgH * 0.94);
      dy = Math.sqrt(Math.max(0.11 * avgH * avgH, avgH * avgH - drClamped * drClamped));
    }

    // Advance centroid along Bishop midpoint normal + asymmetric expansion shift
    const shiftMag = hasAsym ? Math.abs(dr) * asymmetry * 0.92 : 0;
    const shiftU = hasAsym ? pxDir * shiftMag : 0;
    const shiftV = hasAsym ? pzDir * shiftMag : 0;
    const currC: Vec3 = [
      prevFrame.C[0] + nMid[0] * dy + prevFrame.U[0] * shiftU + prevFrame.V[0] * shiftV,
      prevFrame.C[1] + nMid[1] * dy + prevFrame.U[1] * shiftU + prevFrame.V[1] * shiftV,
      prevFrame.C[2] + nMid[2] * dy + prevFrame.U[2] * shiftU + prevFrame.V[2] * shiftV,
    ];
    ringFrames[r] = { C: currC, U: currU, V: currV, N: currN };

    // Oval cross-section eccentricity smoothly propagated from foundation chain spine
    let scaleU = 1;
    let scaleV = 1;
    if (effectiveStartStyle === 'cadena-oval') {
      const ovalRatio = Math.max(0, (ovalBaseHalfL / Math.max(0.35, radius)) * 0.95);
      const ovalEcc = Math.min(0.28, ovalRatio);
      const decay = r <= 3 ? 1.0 : Math.max(0.42, 1 - (r - 3) * 0.08);
      scaleU = 1 + ovalEcc * decay;
      scaleV = Math.max(0.66, 1 - ovalEcc * 0.62 * decay);
    }

    // Hyperbolic ruffle buckling amplitude (spontaneous saddle waves when circumference grows faster than 2π·h)
    const rGeom = isHyperbolicStep ? prevR + avgH * 0.92 : radius;
    const waveFreq = Math.max(3, Math.min(8, Math.round(count / 6)));
    const waveAmp = isHyperbolicStep
      ? Math.min(avgH * 1.45, Math.sqrt(Math.max(0, radius * radius - rGeom * rGeom)) * 0.62)
      : 0;

    let biasShiftU = 0;
    let biasShiftV = 0;
    for (let j = 0; j < count; j += 1) {
      const baseAngle = ringAngles[r][j];
      const ca = Math.cos(baseAngle);
      const sa = Math.sin(baseAngle);
      const unit = stitches[j] ?? buildFallbackUnit(ring.round);
      const localShapeBias =
        unit.shaping === 'inc'
          ? 0.18 * params.stitchWidth
          : unit.shaping === 'dec'
            ? -0.14 * params.stitchWidth
            : 0;
      const heightBoost = Math.max(0, getStitchHeight(unit, params) - params.pbHeight) * 0.52;
      const proj = hasAsym ? ca * pxDir + sa * pzDir : 0;
      const asymScale = hasAsym ? 1 + 0.12 * asymmetry * proj : 1;
      const localR = (isHyperbolicStep ? rGeom : radius * asymScale) + localShapeBias;

      const uCoord = ca * localR * scaleU;
      const vCoord = sa * localR * scaleV;
      const waveN = waveAmp > 0 ? Math.sin(waveFreq * baseAngle + r * 0.5) * waveAmp : 0;
      const nCoord = heightBoost + waveN;

      const idx = ring.nodeStart + j;
      positions[idx * 3] = currC[0] + currU[0] * uCoord + currV[0] * vCoord + currN[0] * nCoord;
      positions[idx * 3 + 1] = currC[1] + currU[1] * uCoord + currV[1] * vCoord + currN[1] * nCoord;
      positions[idx * 3 + 2] = currC[2] + currU[2] * uCoord + currV[2] * vCoord + currN[2] * nCoord;

      biasShiftU += ca * localShapeBias;
      biasShiftV += sa * localShapeBias;
    }

    if (!hasAsym && !isBalancedBend && !isHyperbolicStep) {
      const bsU = (biasShiftU / count) * 0.35;
      const bsV = (biasShiftV / count) * 0.35;
      ringFrames[r].C = [
        currC[0] + currU[0] * bsU + currV[0] * bsV,
        currC[1] + currU[1] * bsU + currV[1] * bsV,
        currC[2] + currU[2] * bsU + currV[2] * bsV,
      ];
    }
  }

  if (hasTopCap && topCapNode >= 0) {
    const lastRing = rings[rings.length - 1];
    const lastFrame = ringFrames[rings.length - 1];
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let j = 0; j < lastRing.count; j += 1) {
      const idx = lastRing.nodeStart + j;
      cx += positions[idx * 3];
      cy += positions[idx * 3 + 1];
      cz += positions[idx * 3 + 2];
    }
    cx /= lastRing.count;
    cy /= lastRing.count;
    cz /= lastRing.count;
    positions[topCapNode * 3] = cx + lastFrame.N[0] * params.pbHeight * 0.42;
    positions[topCapNode * 3 + 1] = cy + lastFrame.N[1] * params.pbHeight * 0.42;
    positions[topCapNode * 3 + 2] = cz + lastFrame.N[2] * params.pbHeight * 0.42;
  }

  // Build XPBD asymmetric distance constraints (yarn resists stretching, allows gentle gathering compression)
  const constraints: DistanceConstraint[] = [];
  const visualEdges: TopologyEdge[] = [];
  const connectedPairs = new Set<number>();
  const registerEdgePair = (a: number, b: number) => {
    const lo = a < b ? a : b;
    const hi = a < b ? b : a;
    connectedPairs.add(lo * nodeCount + hi);
  };

  // Bottom magic ring or chain-center spokes
  if (bottomCapNode >= 0 && rings.length > 0) {
    const r0 = rings[0];
    for (let j = 0; j < r0.count; j += 1) {
      const a = bottomCapNode;
      const b = r0.nodeStart + j;
      const spokeRest =
        effectiveStartStyle === 'cadena-oval'
          ? Math.max(
              params.stitchWidth * 0.28,
              Math.hypot(positions[b * 3], positions[b * 3 + 2])
            )
          : ringBaseRadii[0];
      constraints.push({
        a,
        b,
        rest: spokeRest,
        stretchStiff: 0.92,
        compressStiff: 0.72,
        kind: 'cap',
      });
      visualEdges.push({ a, b, rest: spokeRest, kind: 'cap', strain: 1 });
      registerEdgePair(a, b);
    }
  }

  // Native oval foundation chain spine constraints (keeps ring 0 & early rounds elongated rather than rounded into a circle)
  if (effectiveStartStyle === 'cadena-oval' && rings.length > 0) {
    const r0 = rings[0];
    const C0 = r0.count;
    if (C0 >= 4) {
      const spineGap = params.stitchWidth * 0.64;
      for (let j = 1; j < C0 / 2; j += 1) {
        const opp = (C0 - j) % C0;
        if (opp === j) continue;
        const a = r0.nodeStart + j;
        const b = r0.nodeStart + opp;
        constraints.push({
          a,
          b,
          rest: spineGap,
          stretchStiff: 0.94,
          compressStiff: 0.45,
          kind: 'seam',
        });
        registerEdgePair(a, b);
      }
      const tipA = r0.nodeStart;
      const tipB = r0.nodeStart + Math.floor(C0 / 2);
      const spineLen = Math.max(
        params.stitchWidth * 1.1,
        Math.hypot(
          positions[tipB * 3] - positions[tipA * 3],
          positions[tipB * 3 + 1] - positions[tipA * 3 + 1],
          positions[tipB * 3 + 2] - positions[tipA * 3 + 2]
        )
      );
      constraints.push({
        a: tipA,
        b: tipB,
        rest: spineLen,
        stretchStiff: 0.78,
        compressStiff: 0.92,
        kind: 'seam',
      });
      registerEdgePair(tipA, tipB);
    }
  }

  // Per-ring horizontal, vertical, diagonal shear & meridional hinge constraints
  const horizStretch = isClosedLike ? 0.97 : 0.96;
  const horizCompress = isHyperbolicSurface ? 0.90 : isClosedLike ? 0.76 : 0.68;

  for (let r = 0; r < rings.length; r += 1) {
    const ring = rings[r];
    const count = ring.count;
    const stitches = ring.round.stitches;

    const isShortRing = ring.round.isShortRow === true;
    const hLoopLimit = isShortRing ? Math.max(0, count - 1) : count;
    let ringWidthSum = 0;
    for (let j = 0; j < count; j += 1) {
      ringWidthSum += getStitchWidth(stitches[j], params);
    }
    for (let j = 0; j < hLoopLimit; j += 1) {
      const nextJ = isShortRing ? j + 1 : wrapIndex(j + 1, count);
      const a = ring.nodeStart + j;
      const b = ring.nodeStart + nextJ;
      const wA = getStitchWidth(stitches[j], params);
      const wB = getStitchWidth(stitches[nextJ], params);
      const rest = (wA + wB) * 0.5;
      constraints.push({
        a,
        b,
        rest,
        stretchStiff: horizStretch,
        compressStiff: horizCompress,
        kind: 'horizontal',
      });
      visualEdges.push({ a, b, rest, kind: 'horizontal', strain: 1 });
      registerEdgePair(a, b);
    }

    // Circumferential bending resistance (j-1 <-> j+1) prevents accordion/zigzag wrinkling
    if (count >= 6 && !isHyperbolicSurface && !(r === 0 && effectiveStartStyle === 'cadena-oval')) {
      const avgRingW = ringWidthSum / count;
      const chord2Rest = 2 * avgRingW * Math.cos(Math.PI / count);
      const isFoldedRim = effectiveCloseStyle === 'doblado' && r === rings.length - 1;
      const bendStretch = isFoldedRim ? 0.08 : 0.22;
      const bendCompress = isFoldedRim ? 0.08 : 0.28;
      const bStart = isShortRing ? 1 : 0;
      const bEnd = isShortRing ? count - 1 : count;
      for (let j = bStart; j < bEnd; j += 1) {
        const prevIdx = ring.nodeStart + (isShortRing ? j - 1 : wrapIndex(j - 1, count));
        const nextIdx = ring.nodeStart + (isShortRing ? j + 1 : wrapIndex(j + 1, count));
        constraints.push({
          a: prevIdx,
          b: nextIdx,
          rest: chord2Rest,
          stretchStiff: bendStretch,
          compressStiff: bendCompress,
        });
      }
    }

    if (r === 0) continue;

    let vPrevIdx = r - 1;
    if (!isShortRing) {
      while (vPrevIdx > 0 && rings[vPrevIdx].round.isShortRow) {
        vPrevIdx -= 1;
      }
    }
    const prevRing = rings[vPrevIdx];
    const prevCount = prevRing.count;

    for (let j = 0; j < count; j += 1) {
      const nodeIdx = ring.nodeStart + j;
      const unit = stitches[j] ?? buildFallbackUnit(ring.round);
      const baseHRest = getStitchHeight(unit, params);
      const hRest = ringIsBalancedBend[r]
        ? unit.shaping === 'inc'
          ? baseHRest * 1.10
          : unit.shaping === 'dec'
            ? baseHRest * 0.82
            : baseHRest
        : baseHRest;
      const pNodes = stitchParentNodeList[nodeIdx];
      const vStretch = unit.shaping === 'inc' || unit.shaping === 'dec' ? 0.96 : 0.95;
      const vCompress = unit.shaping === 'inc' || unit.shaping === 'dec' ? 0.78 : 0.68;

      for (const pNode of pNodes) {
        constraints.push({
          a: nodeIdx,
          b: pNode,
          rest: hRest,
          stretchStiff: vStretch,
          compressStiff: vCompress,
          kind: 'vertical',
        });
        visualEdges.push({ a: nodeIdx, b: pNode, rest: hRest, kind: 'vertical', strain: 1 });
        registerEdgePair(nodeIdx, pNode);
      }

      // Diagonal shear stabilization (lighter on shaping rounds; skipped on balanced bends and hyperbolic ruffles)
      if (pNodes.length > 0 && unit.shaping === 'normal' && !isHyperbolicSurface && !ringIsBalancedBend[r]) {
        const pLocal = pNodes[0] - prevRing.nodeStart;
        const diagPrev = prevRing.nodeStart + wrapIndex(pLocal - 1, prevCount);
        const diagNext = prevRing.nodeStart + wrapIndex(pLocal + 1, prevCount);
        const diagRest = Math.hypot(hRest, params.stitchWidth);
        constraints.push({
          a: nodeIdx,
          b: diagPrev,
          rest: diagRest,
          stretchStiff: 0.11,
          compressStiff: 0.10,
        });
        constraints.push({
          a: nodeIdx,
          b: diagNext,
          rest: diagRest,
          stretchStiff: 0.11,
          compressStiff: 0.10,
        });
      }

      // Meridional hinge (r -> r - 2) controlling flat disk rigidity vs BLO 90° crisp bend vs FLO flare
      if (r >= 2 && pNodes.length > 0) {
        const gpRing = rings[r - 2];
        const gpCount = gpRing.count;
        const firstParent = pNodes[0];
        const gpCandidates = stitchParentNodeList[firstParent];
        const gpNode =
          gpCandidates && gpCandidates.length > 0
            ? gpCandidates[0]
            : gpRing.nodeStart + wrapIndex(Math.round((j / count) * gpCount), gpCount);

        const prevUnit =
          prevRing.round.stitches[firstParent - prevRing.nodeStart] ??
          buildFallbackUnit(prevRing.round);
        const hPrev = getStitchHeight(prevUnit, params);

        let hingeRest = (hRest + hPrev) * 0.995;
        let hingeStretch = isMonotonicOpenDisk && !isHyperbolicSurface ? 0.42 : 0.11;
        let hingeCompress = isMonotonicOpenDisk && !isHyperbolicSurface ? 0.42 : 0.12;
        if (unit.loopMode === 'BLO') {
          hingeRest = Math.hypot(hRest, hPrev) * 0.86;
          hingeStretch = 0.56;
          hingeCompress = 0.56;
        } else if (unit.loopMode === 'FLO') {
          hingeRest = (hRest + hPrev) * 1.07;
          hingeStretch = 0.28;
          hingeCompress = 0.28;
        }
        constraints.push({
          a: nodeIdx,
          b: gpNode,
          rest: hingeRest,
          stretchStiff: hingeStretch,
          compressStiff: hingeCompress,
        });
      }
    }
  }

  // Top closure cap spokes
  if (hasTopCap && topCapNode >= 0 && rings.length > 0) {
    const lastRing = rings[rings.length - 1];
    const spokeRest = Math.max(params.stitchWidth * 0.42, ringBaseRadii[rings.length - 1] * 0.96);
    for (let j = 0; j < lastRing.count; j += 1) {
      const a = topCapNode;
      const b = lastRing.nodeStart + j;
      constraints.push({
        a,
        b,
        rest: spokeRest,
        stretchStiff: 0.92,
        compressStiff: 0.72,
        kind: 'cap',
      });
      visualEdges.push({ a, b, rest: spokeRest, kind: 'cap', strain: 1 });
      registerEdgePair(a, b);
    }
  }

  // Native folded-edge physical seam (stitches mirror vertices on the top ring across X → flat pinched arm/ear rim)
  if (effectiveCloseStyle === 'doblado' && rings.length > 0) {
    const lastRing = rings[rings.length - 1];
    const M = lastRing.count;
    if (M >= 4) {
      const seamRest = params.stitchWidth * 0.34;
      for (let j = 1; j < M / 2; j += 1) {
        const opp = (M - j) % M;
        if (opp === j) continue;
        const a = lastRing.nodeStart + j;
        const b = lastRing.nodeStart + opp;
        constraints.push({
          a,
          b,
          rest: seamRest,
          stretchStiff: 0.95,
          compressStiff: 0.20,
          kind: 'seam',
        });
        registerEdgePair(a, b);
      }
    }
    if (rings.length >= 4) {
      const penRing = rings[rings.length - 2];
      const M2 = penRing.count;
      const penRest = Math.max(params.stitchWidth * 0.55, ringBaseRadii[rings.length - 2] * 0.72);
      for (let j = 1; j < M2 / 2; j += 1) {
        const opp = (M2 - j) % M2;
        if (opp === j) continue;
        constraints.push({
          a: penRing.nodeStart + j,
          b: penRing.nodeStart + opp,
          rest: penRest,
          stretchStiff: 0.32,
          compressStiff: 0.0,
          kind: 'seam',
        });
      }
    }
  }

  // Physical flat ear / double-layer sewing constraints (replaces legacy Z-squash post-warp)
  if (shapeMode === 'plana' && rings.length >= 3) {
    const startFlatR = Math.max(1, Math.floor(rings.length * 0.35));
    for (let r = startFlatR; r < rings.length; r += 1) {
      const rr = rings[r];
      const M = rr.count;
      if (M < 4) continue;
      for (let j = 0; j < M; j += 1) {
        const mirror = (Math.floor(M / 2) - j + M) % M;
        if (mirror <= j) continue;
        const a = rr.nodeStart + j;
        const b = rr.nodeStart + mirror;
        constraints.push({
          a,
          b,
          rest: params.stitchWidth * 0.62,
          stretchStiff: 0.72,
          compressStiff: 0.15,
          kind: 'seam',
        });
        registerEdgePair(a, b);
      }
    }
  }

  // Soft-sculpting tension threads: real pumpkin meridian ribs + pole-to-pole tie
  if (_piece.ribsCount >= 4 && rings.length >= 4) {
    const botNode =
      bottomCapNode >= 0
        ? bottomCapNode
        : rings[0].nodeStart;
    const topNode =
      topCapNode >= 0
        ? topCapNode
        : rings[rings.length - 1].nodeStart;
    const initH = Math.hypot(
      positions[topNode * 3] - positions[botNode * 3],
      positions[topNode * 3 + 1] - positions[botNode * 3 + 1],
      positions[topNode * 3 + 2] - positions[botNode * 3 + 2]
    );
    if (initH > 0.2) {
      if (topCapNode >= 0 && bottomCapNode >= 0) {
        constraints.push({
          a: botNode,
          b: topNode,
          rest: initH * 0.62,
          stretchStiff: 0.85,
          compressStiff: 0.05,
          kind: 'tie',
        });
      } else {
        const topR = rings[rings.length - 1];
        for (let j = 0; j < topR.count; j += 1) {
          constraints.push({
            a: botNode,
            b: topR.nodeStart + j,
            rest: initH * 0.64,
            stretchStiff: 0.60,
            compressStiff: 0.0,
            kind: 'tie',
          });
        }
      }
    }

    const ribs = _piece.ribsCount;
    // Center dimple only (r=0 <-> top) so 10v/11v shoulders arch smoothly upward over the lobes
    {
      const lowerR = rings[0];
      const upperR = rings[rings.length - 1];
      const steps = Math.min(lowerR.count, upperR.count);
      for (let s = 0; s < steps; s += 1) {
        const a = lowerR.nodeStart + wrapIndex(Math.round((s / steps) * lowerR.count), lowerR.count);
        const b = upperR.nodeStart + wrapIndex(Math.round((s / steps) * upperR.count), upperR.count);
        const initDist = Math.hypot(
          positions[b * 3] - positions[a * 3],
          positions[b * 3 + 1] - positions[a * 3 + 1],
          positions[b * 3 + 2] - positions[a * 3 + 2]
        );
        constraints.push({
          a,
          b,
          rest: initDist * 0.68,
          stretchStiff: 0.45,
          compressStiff: 0.0,
          kind: 'tie',
        });
      }
    }

    // Shoulder-to-shoulder barrel compression so 4v-9v bulge smoothly outward under stuffing pressure
    const rLow = Math.max(1, Math.floor(rings.length * 0.25));
    const rHigh = rings.length - 1 - rLow;
    if (rHigh > rLow + 1) {
      const lowerR = rings[rLow];
      const upperR = rings[rHigh];
      const steps = Math.min(lowerR.count, upperR.count);
      for (let s = 0; s < steps; s += 1) {
        const idxA = wrapIndex(Math.round((s / steps) * lowerR.count), lowerR.count);
        const idxB = wrapIndex(Math.round((s / steps) * upperR.count), upperR.count);
        const a = lowerR.nodeStart + idxA;
        const b = upperR.nodeStart + idxB;
        const initDist = Math.hypot(
          positions[b * 3] - positions[a * 3],
          positions[b * 3 + 1] - positions[a * 3 + 1],
          positions[b * 3 + 2] - positions[a * 3 + 2]
        );
        const wGroove = Math.pow(0.5 + 0.5 * Math.cos(ribs * (ringAngles[rLow][idxA] + Math.PI / 2)), 1.35);
        constraints.push({
          a,
          b,
          rest: initDist * (0.72 - 0.10 * wGroove),
          stretchStiff: 0.36 + 0.18 * wGroove,
          compressStiff: 0.0,
          kind: 'tie',
        });
      }
    }

    // Smooth scalloped radial grooves across middle rings
    for (let r = 2; r < rings.length - 2; r += 1) {
      const rr = rings[r];
      if (rr.count < 8) continue;
      const tRing = r / Math.max(1, rings.length - 1);
      const env = Math.pow(Math.sin(Math.PI * tRing), 1.4);
      if (env <= 0.15) continue;

      const isEven = rr.count % 2 === 0;
      const jLimit = isEven ? rr.count / 2 : rr.count;
      const halfStep = Math.floor(rr.count / 2);

      for (let j = 0; j < jLimit; j += 1) {
        const wGroove = Math.pow(0.5 + 0.5 * Math.cos(ribs * (ringAngles[r][j] + Math.PI / 2)), 1.35);
        if (wGroove <= 0.18) continue;
        const a = rr.nodeStart + j;
        const b = rr.nodeStart + ((j + halfStep) % rr.count);
        if (a === b) continue;
        const chordInit = Math.hypot(
          positions[b * 3] - positions[a * 3],
          positions[b * 3 + 1] - positions[a * 3 + 1],
          positions[b * 3 + 2] - positions[a * 3 + 2]
        );
        constraints.push({
          a,
          b,
          rest: chordInit * (1 - 0.20 * env * wGroove),
          stretchStiff: (isEven ? 0.52 : 0.26) * wGroove,
          compressStiff: 0.0,
          kind: 'tie',
        });
      }
    }
  }

  // Explicit user sculpting ties (e.g. "Tensar: ojos, 8v, 30%" or "Tensar: 6v-12v, 25%")
  if (_piece.sculptingTies && _piece.sculptingTies.length > 0 && rings.length >= 2) {
    const findClosestNodeByAngle = (ringIdx: number, targetAng: number): number => {
      const rr = rings[ringIdx];
      let best = rr.nodeStart;
      let bestDiff = Infinity;
      for (let j = 0; j < rr.count; j += 1) {
        const diff = Math.abs(
          Math.atan2(Math.sin(ringAngles[ringIdx][j] - targetAng), Math.cos(ringAngles[ringIdx][j] - targetAng))
        );
        if (diff < bestDiff) {
          bestDiff = diff;
          best = rr.nodeStart + j;
        }
      }
      return best;
    };

    for (const tie of _piece.sculptingTies) {
      const rA = Math.max(0, Math.min(rings.length - 1, tie.roundA - 1));
      if (tie.kind === 'eyes') {
        const az = ((tie.azimuthDeg ?? 28) * Math.PI) / 180;
        const leftEye = findClosestNodeByAngle(rA, Math.PI / 2 - az);
        const rightEye = findClosestNodeByAngle(rA, Math.PI / 2 + az);
        const backNode = findClosestNodeByAngle(rA, -Math.PI / 2);
        if (leftEye !== rightEye) {
          const dEyes = Math.hypot(
            positions[rightEye * 3] - positions[leftEye * 3],
            positions[rightEye * 3 + 1] - positions[leftEye * 3 + 1],
            positions[rightEye * 3 + 2] - positions[leftEye * 3 + 2]
          );
          constraints.push({
            a: leftEye,
            b: rightEye,
            rest: dEyes * (1 - tie.pullRatio),
            stretchStiff: 0.85,
            compressStiff: 0.0,
            kind: 'tie',
          });
        }
        for (const eyeNode of [leftEye, rightEye]) {
          if (eyeNode === backNode) continue;
          const dFB = Math.hypot(
            positions[backNode * 3] - positions[eyeNode * 3],
            positions[backNode * 3 + 1] - positions[eyeNode * 3 + 1],
            positions[backNode * 3 + 2] - positions[eyeNode * 3 + 2]
          );
          constraints.push({
            a: eyeNode,
            b: backNode,
            rest: dFB * (1 - tie.pullRatio * 0.45),
            stretchStiff: 0.68,
            compressStiff: 0.0,
            kind: 'tie',
          });
        }
      } else {
        const rB = Math.max(0, Math.min(rings.length - 1, tie.roundB - 1));
        if (rA !== rB) {
          const ringA = rings[rA];
          const ringB = rings[rB];
          const steps = Math.min(ringA.count, ringB.count);
          for (let k = 0; k < steps; k += 1) {
            const a = ringA.nodeStart + wrapIndex(Math.round((k / steps) * ringA.count), ringA.count);
            const b = ringB.nodeStart + wrapIndex(Math.round((k / steps) * ringB.count), ringB.count);
            const dAB = Math.hypot(
              positions[b * 3] - positions[a * 3],
              positions[b * 3 + 1] - positions[a * 3 + 1],
              positions[b * 3 + 2] - positions[a * 3 + 2]
            );
            constraints.push({
              a,
              b,
              rest: dAB * (1 - tie.pullRatio),
              stretchStiff: 0.75,
              compressStiff: 0.0,
              kind: 'tie',
            });
          }
        }
      }
    }
  }

  // Mark early flat BLO sole nodes to stay dead flat on ground plane y = 0
  const soleNodeSet = new Uint8Array(nodeCount);
  if (soleEndRingIdx >= 1) {
    if (bottomCapNode >= 0) {
      soleNodeSet[bottomCapNode] = 1;
      positions[bottomCapNode * 3 + 1] = 0;
    }
    for (let r = 0; r < soleEndRingIdx; r += 1) {
      const rr = rings[r];
      for (let j = 0; j < rr.count; j += 1) {
        const idx = rr.nodeStart + j;
        soleNodeSet[idx] = 1;
        positions[idx * 3 + 1] = 0;
      }
    }
  }

  // Build watertight closed-shell triangle list for exact XPBD enclosed-volume constraint
  const shellTris: number[] = [];
  if (bottomCapNode >= 0 && rings.length > 0) {
    const r0 = rings[0];
    for (let j = 0; j < r0.count; j += 1) {
      shellTris.push(bottomCapNode, r0.nodeStart + j, r0.nodeStart + wrapIndex(j + 1, r0.count));
    }
  }
  let lastFullShellIdx = 0;
  for (let r = 1; r < rings.length; r += 1) {
    const currR = rings[r];
    if (currR.round.isShortRow) continue;
    const prevR = rings[lastFullShellIdx];
    const n0 = prevR.count;
    const n1 = currR.count;
    const s0 = prevR.nodeStart;
    const s1 = currR.nodeStart;
    let i0 = 0;
    let i1 = 0;
    while (i0 < n0 || i1 < n1) {
      const a = s0 + (i0 % n0);
      const b = s1 + (i1 % n1);
      const next0 = (i0 + 1) / n0;
      const next1 = (i1 + 1) / n1;
      if (i0 < n0 && (i1 >= n1 || next0 <= next1)) {
        const aNext = s0 + ((i0 + 1) % n0);
        shellTris.push(a, b, aNext);
        i0 += 1;
      } else {
        const bNext = s1 + ((i1 + 1) % n1);
        shellTris.push(a, b, bNext);
        i1 += 1;
      }
    }
    lastFullShellIdx = r;
  }
  if (hasTopCap && topCapNode >= 0 && rings.length > 0) {
    const topR = rings[lastFullShellIdx];
    for (let j = 0; j < topR.count; j += 1) {
      shellTris.push(topCapNode, topR.nodeStart + wrapIndex(j + 1, topR.count), topR.nodeStart + j);
    }
  }

  const useVirtualTopCap = !hasTopCap && effectiveStuffing !== 'sin-relleno' && rings.length >= 3;
  const topRingRef = rings.length > 0 ? rings[lastFullShellIdx] : null;
  const topRingStart = topRingRef ? topRingRef.nodeStart : -1;
  const topRingEnd = topRingRef ? topRingRef.nodeStart + topRingRef.count : -1;

  const computeSignedVolume = (pos: Float32Array): number => {
    let v6 = 0;
    for (let t = 0; t < shellTris.length; t += 3) {
      const ia = shellTris[t] * 3;
      const ib = shellTris[t + 1] * 3;
      const ic = shellTris[t + 2] * 3;
      const ax = pos[ia];
      const ay = pos[ia + 1];
      const az = pos[ia + 2];
      const bx = pos[ib];
      const by = pos[ib + 1];
      const bz = pos[ib + 2];
      const cx = pos[ic];
      const cy = pos[ic + 1];
      const cz = pos[ic + 2];
      v6 +=
        ax * (by * cz - bz * cy) +
        ay * (bz * cx - bx * cz) +
        az * (bx * cy - by * cx);
    }
    if (useVirtualTopCap && topRingRef) {
      let tcx = 0;
      let tcy = 0;
      let tcz = 0;
      for (let j = 0; j < topRingRef.count; j += 1) {
        const idx = (topRingRef.nodeStart + j) * 3;
        tcx += pos[idx];
        tcy += pos[idx + 1];
        tcz += pos[idx + 2];
      }
      tcx /= topRingRef.count;
      tcy /= topRingRef.count;
      tcz /= topRingRef.count;
      for (let j = 0; j < topRingRef.count; j += 1) {
        const ib = (topRingRef.nodeStart + wrapIndex(j + 1, topRingRef.count)) * 3;
        const ic = (topRingRef.nodeStart + j) * 3;
        const bx = pos[ib];
        const by = pos[ib + 1];
        const bz = pos[ib + 2];
        const cx = pos[ic];
        const cy = pos[ic + 1];
        const cz = pos[ic + 2];
        v6 +=
          tcx * (by * cz - bz * cy) +
          tcy * (bz * cx - bx * cz) +
          tcz * (bx * cy - by * cx);
      }
    }
    return v6 / 6;
  };

  let initVolume = shellTris.length > 0 ? computeSignedVolume(positions) : 0;
  if (initVolume < 0) {
    // Flip winding once so outward normals and volume gradients always point outward
    for (let t = 0; t < shellTris.length; t += 3) {
      const tmp = shellTris[t + 1];
      shellTris[t + 1] = shellTris[t + 2];
      shellTris[t + 2] = tmp;
    }
    initVolume = -initVolume;
  }

  let stitchSurfaceArea = 0;
  for (let r = 0; r < rings.length; r += 1) {
    const rr = rings[r];
    for (let j = 0; j < rr.count; j += 1) {
      const u = rr.round.stitches[j];
      stitchSurfaceArea += getStitchWidth(u, params) * getStitchHeight(u, params);
    }
  }
  const vSphere = Math.pow(Math.max(0.01, stitchSurfaceArea), 1.5) / (6 * Math.sqrt(Math.PI));
  const useVolumePressure =
    effectiveStuffing !== 'sin-relleno' && rings.length >= 3 && initVolume > 1e-4;
  const targetVolume = !useVolumePressure
    ? 0
    : _piece.ribsCount >= 4
      ? Math.min(vSphere * 0.99, initVolume * 1.18)
      : effectiveStuffing === 'firme'
        ? Math.min(vSphere * 0.97, initVolume * (isClosedLike ? 1.20 : 1.14))
        : Math.min(
            vSphere * 0.94,
            initVolume * (effectiveStartStyle === 'cadena-oval' ? 1.10 : isClosedLike ? 1.15 : 1.10)
          );

  // Variational XPBD relaxation: exact enclosed volume + asymmetric yarn constraints + localized self-repulsion
  const normals = new Float32Array(nodeCount * 3);
  const volGrad = new Float32Array(nodeCount * 3);
  const maxStep = params.stitchWidth * 0.24;
  const maxVolStep = params.stitchWidth * 0.12;
  const totalIters = 60;
  const pressureIters = 50;
  const subIters = 2;
  const alphaVol = 0.04;
  const repRadius = params.stitchWidth * 0.72;
  const repRadiusSq = repRadius * repRadius;
  const invRepCell = 1 / repRadius;

  for (let iter = 0; iter < totalIters; iter += 1) {
    // 1. Exact unilateral XPBD enclosed-volume projection (only inflates when V < V_target)
    if (useVolumePressure && iter < pressureIters) {
      volGrad.fill(0);
      let v6 = 0;
      for (let t = 0; t < shellTris.length; t += 3) {
        const a = shellTris[t];
        const b = shellTris[t + 1];
        const c = shellTris[t + 2];
        const ia = a * 3;
        const ib = b * 3;
        const ic = c * 3;
        const ax = positions[ia];
        const ay = positions[ia + 1];
        const az = positions[ia + 2];
        const bx = positions[ib];
        const by = positions[ib + 1];
        const bz = positions[ib + 2];
        const cx = positions[ic];
        const cy = positions[ic + 1];
        const cz = positions[ic + 2];

        const bcx = by * cz - bz * cy;
        const bcy = bz * cx - bx * cz;
        const bcz = bx * cy - by * cx;
        v6 += ax * bcx + ay * bcy + az * bcz;

        volGrad[ia] += bcx / 6;
        volGrad[ia + 1] += bcy / 6;
        volGrad[ia + 2] += bcz / 6;

        volGrad[ib] += (cy * az - cz * ay) / 6;
        volGrad[ib + 1] += (cz * ax - cx * az) / 6;
        volGrad[ib + 2] += (cx * ay - cy * ax) / 6;

        volGrad[ic] += (ay * bz - az * by) / 6;
        volGrad[ic + 1] += (az * bx - ax * bz) / 6;
        volGrad[ic + 2] += (ax * by - ay * bx) / 6;
      }

      if (useVirtualTopCap && topRingRef) {
        let tcx = 0;
        let tcy = 0;
        let tcz = 0;
        for (let j = 0; j < topRingRef.count; j += 1) {
          const idx = (topRingRef.nodeStart + j) * 3;
          tcx += positions[idx];
          tcy += positions[idx + 1];
          tcz += positions[idx + 2];
        }
        tcx /= topRingRef.count;
        tcy /= topRingRef.count;
        tcz /= topRingRef.count;
        for (let j = 0; j < topRingRef.count; j += 1) {
          const b = topRingRef.nodeStart + wrapIndex(j + 1, topRingRef.count);
          const c = topRingRef.nodeStart + j;
          const ib = b * 3;
          const ic = c * 3;
          const bx = positions[ib];
          const by = positions[ib + 1];
          const bz = positions[ib + 2];
          const cx = positions[ic];
          const cy = positions[ic + 1];
          const cz = positions[ic + 2];
          v6 +=
            tcx * (by * cz - bz * cy) +
            tcy * (bz * cx - bx * cz) +
            tcz * (bx * cy - by * cx);
          volGrad[ib] += (cy * tcz - cz * tcy) / 6;
          volGrad[ib + 1] += (cz * tcx - cx * tcz) / 6;
          volGrad[ib + 2] += (cx * tcy - cy * tcx) / 6;
          volGrad[ic] += (tcy * bz - tcz * by) / 6;
          volGrad[ic + 1] += (tcz * bx - tcx * bz) / 6;
          volGrad[ic + 2] += (tcx * by - tcy * bx) / 6;
        }
      }

      const currVol = v6 / 6;
      const errVol = targetVolume - currVol;
      if (errVol > 1e-5) {
        let denom = alphaVol;
        for (let i = 0; i < nodeCount; i += 1) {
          if (invMass[i] === 0 || soleNodeSet[i] === 1) continue;
          const gx = volGrad[i * 3];
          const gy = volGrad[i * 3 + 1];
          const gz = volGrad[i * 3 + 2];
          denom += invMass[i] * (gx * gx + gy * gy + gz * gz);
        }
        const lambda = (errVol / denom) * 0.45;
        for (let i = 0; i < nodeCount; i += 1) {
          if (invMass[i] === 0 || soleNodeSet[i] === 1) continue;
          let mult = 1.0;
          if (nodeLoopMode[i] === 'BLO') mult = 0.18;
          else if (nodeLoopMode[i] === 'FLO') mult = 1.25;
          if (useVirtualTopCap && i >= topRingStart && i < topRingEnd) {
            mult *= 0.25;
          }
          let dx = invMass[i] * lambda * mult * volGrad[i * 3];
          let dy = invMass[i] * lambda * mult * volGrad[i * 3 + 1];
          let dz = invMass[i] * lambda * mult * volGrad[i * 3 + 2];
          const mag = Math.hypot(dx, dy, dz);
          if (mag > maxVolStep) {
            const s = maxVolStep / mag;
            dx *= s;
            dy *= s;
            dz *= s;
          }
          positions[i * 3] += dx;
          positions[i * 3 + 1] += dy;
          positions[i * 3 + 2] += dz;
        }
      }
    }

    // 2. Asymmetric distance constraints (2 sub-passes keep yarn lengths crisp and inextensible)
    for (let sub = 0; sub < subIters; sub += 1) {
      for (let c = 0; c < constraints.length; c += 1) {
        const con = constraints[c];
        const wA = invMass[con.a];
        const wB = invMass[con.b];
        const wSum = wA + wB;
        if (wSum === 0) continue;

        const ax = positions[con.a * 3];
        const ay = positions[con.a * 3 + 1];
        const az = positions[con.a * 3 + 2];
        const dx = positions[con.b * 3] - ax;
        const dy = positions[con.b * 3 + 1] - ay;
        const dz = positions[con.b * 3 + 2] - az;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < 1e-6) continue;

        const stiff = dist > con.rest ? con.stretchStiff : con.compressStiff;
        if (stiff <= 0) continue;

        let delta = ((dist - con.rest) / dist) * stiff;
        const maxRel = maxStep / dist;
        if (delta > maxRel) delta = maxRel;
        else if (delta < -maxRel) delta = -maxRel;

        const corrX = dx * delta;
        const corrY = dy * delta;
        const corrZ = dz * delta;

        const fA = wA / wSum;
        const fB = wB / wSum;

        if (wA > 0) {
          positions[con.a * 3] += corrX * fA;
          positions[con.a * 3 + 1] += corrY * fA;
          positions[con.a * 3 + 2] += corrZ * fA;
        }
        if (wB > 0) {
          positions[con.b * 3] -= corrX * fB;
          positions[con.b * 3 + 1] -= corrY * fB;
          positions[con.b * 3 + 2] -= corrZ * fB;
        }
      }
    }

    // 3. Localized spatial-hash self-repulsion every 3 iterations (prevents wall self-intersection)
    if (iter % 3 === 1 && nodeCount <= 1800) {
      const buckets = new Map<number, number[]>();
      const hashCell = (cx: number, cy: number, cz: number) =>
        ((cx * 73856093) ^ (cy * 19349663) ^ (cz * 83492791)) | 0;

      for (let i = 0; i < nodeCount; i += 1) {
        if (i === bottomCapNode || i === topCapNode) continue;
        const cx = Math.floor(positions[i * 3] * invRepCell);
        const cy = Math.floor(positions[i * 3 + 1] * invRepCell);
        const cz = Math.floor(positions[i * 3 + 2] * invRepCell);
        const key = hashCell(cx, cy, cz);
        const list = buckets.get(key);
        if (list) list.push(i);
        else buckets.set(key, [i]);
      }

      for (let a = 0; a < nodeCount; a += 1) {
        if (a === bottomCapNode || a === topCapNode) continue;
        const ax = positions[a * 3];
        const ay = positions[a * 3 + 1];
        const az = positions[a * 3 + 2];
        const cx = Math.floor(ax * invRepCell);
        const cy = Math.floor(ay * invRepCell);
        const cz = Math.floor(az * invRepCell);
        for (let ox = -1; ox <= 1; ox += 1) {
          for (let oy = -1; oy <= 1; oy += 1) {
            for (let oz = -1; oz <= 1; oz += 1) {
              const list = buckets.get(hashCell(cx + ox, cy + oy, cz + oz));
              if (!list) continue;
              for (let k = 0; k < list.length; k += 1) {
                const b = list[k];
                if (b <= a) continue;
                if (connectedPairs.has(a * nodeCount + b)) continue;
                const dx = positions[b * 3] - ax;
                const dy = positions[b * 3 + 1] - ay;
                const dz = positions[b * 3 + 2] - az;
                const d2 = dx * dx + dy * dy + dz * dz;
                if (d2 >= repRadiusSq || d2 < 1e-8) continue;
                const d = Math.sqrt(d2);
                const push = ((repRadius - d) / d) * 0.14;
                const px = dx * push;
                const py = dy * push;
                const pz = dz * push;
                if (invMass[a] > 0 && soleNodeSet[a] === 0) {
                  positions[a * 3] -= px;
                  positions[a * 3 + 1] -= py;
                  positions[a * 3 + 2] -= pz;
                }
                if (invMass[b] > 0 && soleNodeSet[b] === 0) {
                  positions[b * 3] += px;
                  positions[b * 3 + 1] += py;
                  positions[b * 3 + 2] += pz;
                }
              }
            }
          }
        }
      }
    }

    // 4. Gentle tangential smoothing every 4 iters on narrow curved tubes (prevents micro-kinks while preserving radius)
    if (iter % 4 === 2) {
      for (let r = 0; r < rings.length; r += 1) {
        const rr = rings[r];
        if (!ringIsBalancedBend[r] || rr.count > 14 || rr.count < 5 || rr.round.isShortRow) {
          continue;
        }
        let cx = 0;
        let cy = 0;
        let cz = 0;
        for (let j = 0; j < rr.count; j += 1) {
          const idx = (rr.nodeStart + j) * 3;
          cx += positions[idx];
          cy += positions[idx + 1];
          cz += positions[idx + 2];
        }
        cx /= rr.count;
        cy /= rr.count;
        cz /= rr.count;
        for (let j = 0; j < rr.count; j += 1) {
          const idx = rr.nodeStart + j;
          if (invMass[idx] === 0 || soleNodeSet[idx] === 1) continue;
          const prevIdx = (rr.nodeStart + wrapIndex(j - 1, rr.count)) * 3;
          const nextIdx = (rr.nodeStart + wrapIndex(j + 1, rr.count)) * 3;
          const ix = positions[idx * 3];
          const iy = positions[idx * 3 + 1];
          const iz = positions[idx * 3 + 2];
          const origDist = Math.hypot(ix - cx, iy - cy, iz - cz);
          if (origDist < 1e-5) continue;
          const avgX = (positions[prevIdx] + positions[nextIdx]) * 0.5;
          const avgY = (positions[prevIdx + 1] + positions[nextIdx + 1]) * 0.5;
          const avgZ = (positions[prevIdx + 2] + positions[nextIdx + 2]) * 0.5;
          const nx = ix + (avgX - ix) * 0.08 - cx;
          const ny = iy + (avgY - iy) * 0.08 - cy;
          const nz = iz + (avgZ - iz) * 0.08 - cz;
          const newDist = Math.hypot(nx, ny, nz);
          if (newDist > 1e-5) {
            const scale = origDist / newDist;
            positions[idx * 3] = cx + nx * scale;
            positions[idx * 3 + 1] = cy + ny * scale;
            positions[idx * 3 + 2] = cz + nz * scale;
          }
        }
      }
    }

    // Keep early BLO sole rings dead flat on the ground plane
    if (soleEndRingIdx >= 1) {
      for (let i = 0; i < nodeCount; i += 1) {
        if (soleNodeSet[i] === 1) {
          positions[i * 3 + 1] = 0;
        }
      }
    }
  }

  // Remaining specialty geometry helpers (legacy 'oval' without chain, 'parche' lens, 'hoja' almond leaf)
  if ((shapeMode === 'oval' || shapeMode === 'parche' || shapeMode === 'hoja') && nodeCount > 0) {
    let sMinY = Infinity;
    let sMaxY = -Infinity;
    let sSumX = 0;
    let sSumZ = 0;
    for (let i = 0; i < nodeCount; i += 1) {
      const y = positions[i * 3 + 1];
      if (y < sMinY) sMinY = y;
      if (y > sMaxY) sMaxY = y;
      sSumX += positions[i * 3];
      sSumZ += positions[i * 3 + 2];
    }
    const sH = Math.max(1e-4, sMaxY - sMinY);
    const sMidY = (sMinY + sMaxY) * 0.5;
    const scx = sSumX / nodeCount;
    const scz = sSumZ / nodeCount;

    if (shapeMode === 'oval' && effectiveStartStyle !== 'cadena-oval') {
      for (let i = 0; i < nodeCount; i += 1) {
        const dx = positions[i * 3] - scx;
        const dy = positions[i * 3 + 1] - sMidY;
        const dz = positions[i * 3 + 2] - scz;
        const yNorm = Math.max(0, Math.min(1, (positions[i * 3 + 1] - sMinY) / sH));
        const tipSoft = yNorm < 0.28 ? 0.94 + (yNorm / 0.28) * 0.06 : 1.0;
        positions[i * 3] = scx + dx * 1.28 * tipSoft;
        positions[i * 3 + 2] = scz + dz * 0.88;
        positions[i * 3 + 1] = sMidY + dy * 0.88;
      }
    } else if (shapeMode === 'hoja') {
      let leafMaxR = 0.25;
      for (let i = 0; i < nodeCount; i += 1) {
        const r = Math.hypot(positions[i * 3] - scx, positions[i * 3 + 2] - scz);
        if (r > leafMaxR) leafMaxR = r;
      }
      const leafHalfLen = Math.max(0.85, Math.min(1.65, leafMaxR * 0.92));
      const leafHalfW = leafHalfLen * 0.56;
      for (let r = 0; r < rings.length; r += 1) {
        const rr = rings[r];
        const tRing = (r + 1) / Math.max(1, rings.length);
        const ringScale = 0.32 + 0.68 * tRing;
        for (let j = 0; j < rr.count; j += 1) {
          const idx = rr.nodeStart + j;
          const phi = (j / rr.count) * Math.PI * 2;
          const u = Math.sin(phi);
          const v = Math.cos(phi);
          const tipTaper = 1 - 0.52 * Math.max(0, v) - 0.28 * Math.max(0, -v);
          const lx = u * leafHalfW * ringScale * Math.max(0.24, tipTaper);
          const ly = (v * 0.5 + 0.5) * leafHalfLen * 2.0 * (0.45 + 0.55 * tRing);
          const xNorm = Math.abs(lx) / Math.max(0.2, leafHalfW);
          const lz = 0.08 * xNorm + 0.045 * (1 - tRing) * (v > 0 ? 1 : 0.4);
          positions[idx * 3] = lx;
          positions[idx * 3 + 1] = ly;
          positions[idx * 3 + 2] = lz;
        }
      }
      if (bottomCapNode >= 0) {
        positions[bottomCapNode * 3] = 0;
        positions[bottomCapNode * 3 + 1] = leafHalfLen * 0.38;
        positions[bottomCapNode * 3 + 2] = 0.02;
      }
      if (topCapNode >= 0) {
        positions[topCapNode * 3] = 0;
        positions[topCapNode * 3 + 1] = leafHalfLen * 1.95;
        positions[topCapNode * 3 + 2] = 0.03;
      }
    } else if (shapeMode === 'parche') {
      let parcheMaxR = 0.2;
      for (let i = 0; i < nodeCount; i += 1) {
        const r = Math.hypot(positions[i * 3] - scx, positions[i * 3 + 2] - scz);
        if (r > parcheMaxR) parcheMaxR = r;
      }
      const curveDepth = rings.length <= 1 ? 0.035 : 0.08;
      for (let i = 0; i < nodeCount; i += 1) {
        const r = Math.hypot(positions[i * 3] - scx, positions[i * 3 + 2] - scz);
        const rn = r / parcheMaxR;
        positions[i * 3 + 1] = curveDepth * rn * rn;
      }
    }
  }

  // Compute canonical smooth normals BEFORE rigid orientation transform so outward winding/normals rotate cleanly
  computeVertexNormals(positions, normals, rings, bottomCapNode, topCapNode);

  if (shapeMode === 'hoja') {
    for (let i = 0; i < nodeCount; i += 1) {
      if (i === bottomCapNode || i === topCapNode) {
        const len = Math.hypot(0, 0.05, 0.998);
        normals[i * 3] = 0;
        normals[i * 3 + 1] = 0.05 / len;
        normals[i * 3 + 2] = 0.998 / len;
      } else {
        const nx = positions[i * 3] >= 0 ? 0.24 : -0.24;
        const ny = 0.08;
        const nz = 0.96;
        const len = Math.hypot(nx, ny, nz);
        normals[i * 3] = nx / len;
        normals[i * 3 + 1] = ny / len;
        normals[i * 3 + 2] = nz / len;
      }
    }
  }

  // Rigid post-solve orientation transform (det = +1) for top-down / horizontal nose-first pieces
  applyRigidOrientation(positions, normals, nodeCount, orientation);

  // Normalize vertical position so bottom sits at y = 0 and compute final metrics
  const metrics = finalizeRingMetrics(positions, rings, nodeCount);
  const {
    minY,
    maxY,
    height,
    centroidX,
    centroidZ,
    maxRadius,
    lateralRadius,
    topRingRadius,
    ringAvgY,
    ringAvgZ,
  } = metrics;

  let torsoHeight = height;
  let headRegion: { startY: number; endY: number; maxRadius: number } | null = null;
  if (orientation === 'abajo-arriba') {
    const neckInfo = detectNeckTubeInfo(_piece);
    if (neckInfo.hasNeckTube && neckInfo.neckStartRoundIndex > 0) {
      const shoulderRingIdx = Math.min(rings.length - 1, neckInfo.neckStartRoundIndex - 1);
      const shoulderRing = rings[shoulderRingIdx];
      let sumY = 0;
      for (let j = 0; j < shoulderRing.count; j += 1) {
        sumY += positions[(shoulderRing.nodeStart + j) * 3 + 1];
      }
      torsoHeight = sumY / shoulderRing.count;
    } else if (rings.length >= 12) {
      const lowerLimit = Math.floor(rings.length * 0.6);
      let r1 = 0;
      let peak1 = 0;
      for (let r = 0; r < lowerLimit; r += 1) {
        if (rings[r].count > peak1) {
          peak1 = rings[r].count;
          r1 = r;
        }
      }
      if (peak1 >= 18) {
        let rW = -1;
        let waistCount = peak1;
        for (let r = r1 + 1; r < rings.length - 2; r += 1) {
          if (rings[r].count <= peak1 * 0.78 && rings[r].count < waistCount) {
            waistCount = rings[r].count;
            rW = r;
          }
        }
        if (rW > r1) {
          let peak2 = waistCount;
          for (let r = rW + 1; r < rings.length; r += 1) {
            if (rings[r].count > peak2) peak2 = rings[r].count;
          }
          if (peak2 >= waistCount * 1.15) {
            const waistRing = rings[rW];
            let sumY = 0;
            for (let j = 0; j < waistRing.count; j += 1) {
              sumY += positions[(waistRing.nodeStart + j) * 3 + 1];
            }
            const waistY = sumY / waistRing.count;
            let headMaxR = 0.25;
            for (let r = rW; r < rings.length; r += 1) {
              const rr = rings[r];
              for (let j = 0; j < rr.count; j += 1) {
                const idx = rr.nodeStart + j;
                const rad = Math.hypot(
                  positions[idx * 3] - centroidX,
                  positions[idx * 3 + 2] - centroidZ
                );
                if (rad > headMaxR) headMaxR = rad;
              }
            }
            torsoHeight = waistY;
            headRegion = { startY: waistY, endY: height, maxRadius: headMaxR };
          }
        }
      }
    }
  } else if (orientation === 'arriba-abajo' && rings.length >= 12) {
    const upperLimit = Math.floor(rings.length * 0.65);
    let r1 = 0;
    let peak1 = 0;
    for (let r = 0; r < upperLimit; r += 1) {
      if (rings[r].count > peak1) {
        peak1 = rings[r].count;
        r1 = r;
      }
    }
    if (peak1 >= 18) {
      let rW = -1;
      let waistCount = peak1;
      for (let r = r1 + 1; r < rings.length - 2; r += 1) {
        if (rings[r].count <= peak1 * 0.78 && rings[r].count < waistCount) {
          waistCount = rings[r].count;
          rW = r;
        }
      }
      if (rW > r1) {
        let peak2 = waistCount;
        for (let r = rW + 1; r < rings.length; r += 1) {
          if (rings[r].count > peak2) peak2 = rings[r].count;
        }
        if (peak2 >= waistCount * 1.12) {
          const waistRing = rings[rW];
          let sumY = 0;
          for (let j = 0; j < waistRing.count; j += 1) {
            sumY += positions[(waistRing.nodeStart + j) * 3 + 1];
          }
          const waistY = sumY / waistRing.count;
          let headMaxR = 0.25;
          for (let r = 0; r <= rW; r += 1) {
            const rr = rings[r];
            for (let j = 0; j < rr.count; j += 1) {
              const idx = rr.nodeStart + j;
              const rad = Math.hypot(
                positions[idx * 3] - centroidX,
                positions[idx * 3 + 2] - centroidZ
              );
              if (rad > headMaxR) headMaxR = rad;
            }
          }
          torsoHeight = waistY;
          headRegion = { startY: waistY, endY: height, maxRadius: headMaxR };
        }
      }
    }
  }

  // Measure edge strain & per-node mean strain for topology diagnostic mode
  const nodeStrainSum = new Float32Array(nodeCount);
  const nodeStrainCount = new Uint16Array(nodeCount);
  let totalStrain = 0;

  for (let i = 0; i < visualEdges.length; i += 1) {
    const e = visualEdges[i];
    const dist = Math.hypot(
      positions[e.b * 3] - positions[e.a * 3],
      positions[e.b * 3 + 1] - positions[e.a * 3 + 1],
      positions[e.b * 3 + 2] - positions[e.a * 3 + 2]
    );
    const strain = e.rest > 1e-6 ? dist / e.rest : 1;
    e.strain = strain;
    totalStrain += strain;
    nodeStrainSum[e.a] += strain;
    nodeStrainSum[e.b] += strain;
    nodeStrainCount[e.a] += 1;
    nodeStrainCount[e.b] += 1;
  }

  const nodeStrain = new Float32Array(nodeCount);
  for (let i = 0; i < nodeCount; i += 1) {
    nodeStrain[i] = nodeStrainCount[i] > 0 ? nodeStrainSum[i] / nodeStrainCount[i] : 1;
  }

  return {
    positions,
    normals,
    nodeCount,
    hasBottomCap,
    bottomCapNode,
    hasTopCap,
    topCapNode,
    rings,
    edges: visualEdges,
    nodeStrain,
    nodeLoopMode,
    minY,
    maxY,
    height,
    torsoHeight,
    headRegion,
    maxRadius,
    lateralRadius,
    topRingRadius,
    centroidX,
    centroidZ,
    meanStrain: visualEdges.length > 0 ? totalStrain / visualEdges.length : 1,
    orientation,
    shapeMode,
    isOpenRows: false,
    ringAvgY,
    ringAvgZ,
  };
}
