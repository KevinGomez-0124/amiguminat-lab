import type {
  LoopMode,
  ParsedPiece,
  ParsedRound,
  PieceOrientation,
  PieceShapeMode,
  StitchBodyType,
  StitchStyle,
  StitchUnit,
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
  stiffness: number;
  kind?: 'horizontal' | 'vertical' | 'cap';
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

    for (let j = 0; j < count; j += 1) {
      const idx = ring.nodeStart + j;
      const prev = ring.nodeStart + wrapIndex(j - 1, count);
      const next = ring.nodeStart + wrapIndex(j + 1, count);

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

  if (bottomCapNode >= 0) {
    normals[bottomCapNode * 3] = 0;
    normals[bottomCapNode * 3 + 1] = -1;
    normals[bottomCapNode * 3 + 2] = 0;
  }
  if (topCapNode >= 0) {
    normals[topCapNode * 3] = 0;
    normals[topCapNode * 3 + 1] = 1;
    normals[topCapNode * 3 + 2] = 0;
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
  const hasTopCap =
    visibleRounds.length >= 3 &&
    prevRound !== null &&
    lastRound.producedCount <= 8 &&
    lastRound.producedCount < prevRound.producedCount;
  const topCapNode = hasTopCap ? nextNode++ : -1;
  if (hasTopCap) nodeLoopMode.push('BOTH');

  const nodeCount = nextNode;
  const positions = new Float32Array(nodeCount * 3);
  const invMass = new Float32Array(nodeCount).fill(1);
  if (bottomCapNode >= 0) {
    invMass[bottomCapNode] = 0; // Pin ring0 center at (0,0,0)
  }

  // Compute exact continuous parent spans and inherited angles for each round
  const ringCentersX: number[] = new Array(rings.length).fill(0);
  const ringCentersZ: number[] = new Array(rings.length).fill(0);
  const ringBaseRadii: number[] = new Array(rings.length).fill(0.35);
  const ringY: number[] = new Array(rings.length).fill(0);
  const stitchParentNodeList: number[][] = Array.from({ length: nodeCount }, () => []);

  // Precompute parent spans & angular placement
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
      ringY[0] = 0;
      for (let j = 0; j < count; j += 1) {
        // j=0 sits at back (-Z) hiding seam; j=count/2 sits dead-center front (+Z) for tapestry
        const theta = -Math.PI / 2 + (j / count) * Math.PI * 2;
        ringAngles[0][j] = theta;
        const idx = ring.nodeStart + j;
        positions[idx * 3] = Math.cos(theta) * radius;
        positions[idx * 3 + 1] = 0;
        positions[idx * 3 + 2] = Math.sin(theta) * radius;
      }
      continue;
    }

    const prevRing = rings[r - 1];
    const prevCount = prevRing.count;
    const prevR = ringBaseRadii[r - 1];
    const dr = radius - prevR;
    const dy =
      Math.abs(dr) < avgH * 0.94
        ? Math.sqrt(Math.max(0.01, avgH * avgH - dr * dr))
        : avgH * 0.28;
    ringY[r] = ringY[r - 1] + dy;

    // Group siblings sharing the same single parent (increases) to split angular sector cleanly
    const parentGroups = new Map<number, number[]>();
    const hasReliableParents =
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
        // Graceful fallback when counts are temporarily mismatched while editing
        const s0 = (j / count) * prevCount;
        const s1 = ((j + 1) / count) * prevCount;
        ring.parentSpanStart[j] = s0;
        ring.parentSpanEnd[j] = s1;
        const pMid = wrapIndex(Math.floor((s0 + s1) * 0.5), prevCount);
        stitchParentNodeList[ring.nodeStart + j] = [prevRing.nodeStart + pMid];
      }
    }

    // Inherit smooth circular angles and subtract circular mean drift so tapestry stays dead-center (+Z)
    const prevAngles = ringAngles[r - 1];
    let shiftSumX = 0;
    let shiftSumZ = 0;
    let driftSin = 0;
    let driftCos = 0;

    for (let j = 0; j < count; j += 1) {
      const pNodes = stitchParentNodeList[ring.nodeStart + j];
      let baseAngle = -Math.PI / 2 + (j / count) * Math.PI * 2;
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
      ringAngles[r][j] = baseAngle;
      const targetAngle = -Math.PI / 2 + (j / count) * Math.PI * 2;
      driftSin += Math.sin(baseAngle - targetAngle);
      driftCos += Math.cos(baseAngle - targetAngle);
    }

    const meanDrift = Math.atan2(driftSin, driftCos);
    let vecX = 0;
    let vecZ = 0;
    let shapingWeight = 0;
    for (let j = 0; j < count; j += 1) {
      const baseAngle = ringAngles[r][j] - meanDrift;
      ringAngles[r][j] = baseAngle;
      const unit = stitches[j] ?? buildFallbackUnit(ring.round);
      const w = unit.shaping === 'inc' ? 1 : unit.shaping === 'dec' ? -1 : 0;
      if (w !== 0) {
        vecX += Math.cos(baseAngle) * w;
        vecZ += Math.sin(baseAngle) * w;
        shapingWeight += Math.abs(w);
      }
    }

    const asymMag = shapingWeight > 0 ? Math.hypot(vecX, vecZ) : 0;
    const asymmetry = shapingWeight > 0 ? Math.min(1, asymMag / shapingWeight) : 0;
    const hasAsym = asymmetry > 0.25 && asymMag > 1e-4;
    const pxDir = hasAsym ? vecX / asymMag : 0;
    const pzDir = hasAsym ? vecZ / asymMag : 0;

    if (hasAsym) {
      ringCentersX[r] = ringCentersX[r - 1] + pxDir * Math.abs(dr) * asymmetry * 0.92;
      ringCentersZ[r] = ringCentersZ[r - 1] + pzDir * Math.abs(dr) * asymmetry * 0.92;
    }

    for (let j = 0; j < count; j += 1) {
      const baseAngle = ringAngles[r][j];

      // Subtle symmetry break from local increases/decreases and taller stitches
      const unit = stitches[j] ?? buildFallbackUnit(ring.round);
      const localShapeBias =
        unit.shaping === 'inc' ? 0.18 * params.stitchWidth : unit.shaping === 'dec' ? -0.14 * params.stitchWidth : 0;
      const heightBoost = Math.max(0, getStitchHeight(unit, params) - params.pbHeight) * 0.55;

      const proj = hasAsym ? Math.cos(baseAngle) * pxDir + Math.sin(baseAngle) * pzDir : 0;
      const asymScale = hasAsym ? 1 + 0.12 * asymmetry * proj : 1;
      const localR = radius * asymScale + localShapeBias;
      const x = (hasAsym ? ringCentersX[r] : ringCentersX[r - 1]) + Math.cos(baseAngle) * localR;
      const z = (hasAsym ? ringCentersZ[r] : ringCentersZ[r - 1]) + Math.sin(baseAngle) * localR;
      const y = ringY[r] + heightBoost;

      const idx = ring.nodeStart + j;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;

      shiftSumX += Math.cos(baseAngle) * localShapeBias;
      shiftSumZ += Math.sin(baseAngle) * localShapeBias;
    }

    if (!hasAsym) {
      ringCentersX[r] = ringCentersX[r - 1] + (shiftSumX / count) * 0.35;
      ringCentersZ[r] = ringCentersZ[r - 1] + (shiftSumZ / count) * 0.35;
    }

    // Fix exact parent span continuity across wrap-around seams for cell meshing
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
          // Decrease consuming consecutive parents
          const p0 = wrapIndex(pIndices[0], prevCount);
          ring.parentSpanStart[j] = p0;
          ring.parentSpanEnd[j] = p0 + pIndices.length;
        }
      }
    }
  }

  if (hasTopCap && topCapNode >= 0) {
    const lastRing = rings[rings.length - 1];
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
    cy = cy / lastRing.count + params.pbHeight * 0.42;
    cz /= lastRing.count;
    positions[topCapNode * 3] = cx;
    positions[topCapNode * 3 + 1] = cy;
    positions[topCapNode * 3 + 2] = cz;
  }

  // Build XPBD distance constraints
  const constraints: DistanceConstraint[] = [];
  const visualEdges: TopologyEdge[] = [];

  // Bottom magic ring spokes
  if (bottomCapNode >= 0 && rings.length > 0) {
    const r0 = rings[0];
    const spokeRest = ringBaseRadii[0];
    for (let j = 0; j < r0.count; j += 1) {
      const a = bottomCapNode;
      const b = r0.nodeStart + j;
      constraints.push({ a, b, rest: spokeRest, stiffness: 0.9, kind: 'cap' });
      visualEdges.push({ a, b, rest: spokeRest, kind: 'cap', strain: 1 });
    }
  }

  // Per-ring horizontal, vertical, diagonal shear & meridional hinge constraints
  const isClosedLike = hasTopCap || (rings.length >= 4 && rings[rings.length - 1].count <= 12);
  const horizStiff = isClosedLike ? 0.94 : 0.96;
  for (let r = 0; r < rings.length; r += 1) {
    const ring = rings[r];
    const count = ring.count;
    const stitches = ring.round.stitches;

    // Horizontal neighbors
    for (let j = 0; j < count; j += 1) {
      const nextJ = wrapIndex(j + 1, count);
      const a = ring.nodeStart + j;
      const b = ring.nodeStart + nextJ;
      const wA = getStitchWidth(stitches[j], params);
      const wB = getStitchWidth(stitches[nextJ], params);
      const rest = (wA + wB) * 0.5;
      constraints.push({ a, b, rest, stiffness: horizStiff, kind: 'horizontal' });
      visualEdges.push({ a, b, rest, kind: 'horizontal', strain: 1 });
    }

    if (r === 0) continue;

    const prevRing = rings[r - 1];
    const prevCount = prevRing.count;

    for (let j = 0; j < count; j += 1) {
      const nodeIdx = ring.nodeStart + j;
      const unit = stitches[j] ?? buildFallbackUnit(ring.round);
      const hRest = getStitchHeight(unit, params);
      const pNodes = stitchParentNodeList[nodeIdx];
      const vStiff = unit.shaping === 'inc' || unit.shaping === 'dec' ? 0.94 : 0.9;

      for (const pNode of pNodes) {
        constraints.push({ a: nodeIdx, b: pNode, rest: hRest, stiffness: vStiff, kind: 'vertical' });
        visualEdges.push({ a: nodeIdx, b: pNode, rest: hRest, kind: 'vertical', strain: 1 });
      }

      // Diagonal shear stabilization (lighter on shaping rounds so domes & cheeks inflate naturally)
      if (pNodes.length > 0 && unit.shaping === 'normal') {
        const pLocal = pNodes[0] - prevRing.nodeStart;
        const diagPrev = prevRing.nodeStart + wrapIndex(pLocal - 1, prevCount);
        const diagNext = prevRing.nodeStart + wrapIndex(pLocal + 1, prevCount);
        const diagRest = Math.hypot(hRest, params.stitchWidth);
        constraints.push({ a: nodeIdx, b: diagPrev, rest: diagRest, stiffness: 0.12 });
        constraints.push({ a: nodeIdx, b: diagNext, rest: diagRest, stiffness: 0.12 });
      }

      // Meridional hinge (r -> r - 2) controlling smoothness vs BLO 90° crisp bend vs FLO flare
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
        let hingeStiff = 0.18;
        if (unit.loopMode === 'BLO') {
          // Right-angle corner: hypotenuse of perpendicular stitch legs
          hingeRest = Math.hypot(hRest, hPrev) * 0.88;
          hingeStiff = 0.52;
        } else if (unit.loopMode === 'FLO') {
          hingeRest = (hRest + hPrev) * 1.06;
          hingeStiff = 0.28;
        }
        constraints.push({ a: nodeIdx, b: gpNode, rest: hingeRest, stiffness: hingeStiff });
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
      constraints.push({ a, b, rest: spokeRest, stiffness: 0.9, kind: 'cap' });
      visualEdges.push({ a, b, rest: spokeRest, kind: 'cap', strain: 1 });
    }
  }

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

  // XPBD relaxation (50 outer iterations × 2 constraint sub-passes + gentle stuffing pressure)
  const normals = new Float32Array(nodeCount * 3);
  const maxStep = params.stitchWidth * 0.25;
  const totalIters = 50;
  const pressureIters = 36;
  const subIters = 2;
  const basePressure = (isClosedLike ? 0.068 : 0.024) * params.stitchWidth;

  for (let iter = 0; iter < totalIters; iter += 1) {
    // Stuffing pressure pushing outward along smooth normals (decays to 0 in last 14 iters)
    if (iter < pressureIters) {
      computeVertexNormals(positions, normals, rings, bottomCapNode, topCapNode);
      const decay = 1 - iter / pressureIters;
      const pStrength = basePressure * (0.3 + 0.7 * decay);

      for (let i = 0; i < nodeCount; i += 1) {
        if (invMass[i] === 0 || soleNodeSet[i] === 1) continue;
        let mult = 1.0;
        if (nodeLoopMode[i] === 'BLO') mult = 0.18;
        else if (nodeLoopMode[i] === 'FLO') mult = 1.25;

        const step = pStrength * mult;
        positions[i * 3] += normals[i * 3] * step;
        positions[i * 3 + 1] += normals[i * 3 + 1] * step;
        positions[i * 3 + 2] += normals[i * 3 + 2] * step;
      }
    }

    // Distance constraints (2 sub-passes preserve true stitch rest lengths)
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

        let delta = ((dist - con.rest) / dist) * con.stiffness;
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

    // Keep early BLO sole rings dead flat on the ground plane
    if (soleEndRingIdx >= 1) {
      for (let i = 0; i < nodeCount; i += 1) {
        if (soleNodeSet[i] === 1) {
          positions[i * 3 + 1] = 0;
        }
      }
    }
  }

  // Optional pumpkin rib sculpting (e.g. "Gajos: 6" or "Gajos: 8")
  if (_piece.ribsCount >= 4 && rings.length >= 4) {
    let rawMinY = Infinity;
    let rawMaxY = -Infinity;
    let rawSumX = 0;
    let rawSumZ = 0;
    for (let i = 0; i < nodeCount; i += 1) {
      const y = positions[i * 3 + 1];
      if (y < rawMinY) rawMinY = y;
      if (y > rawMaxY) rawMaxY = y;
      rawSumX += positions[i * 3];
      rawSumZ += positions[i * 3 + 2];
    }
    const rawH = Math.max(1e-4, rawMaxY - rawMinY);
    const midY = (rawMinY + rawMaxY) * 0.5;
    const cx = rawSumX / Math.max(1, nodeCount);
    const cz = rawSumZ / Math.max(1, nodeCount);

    let rawMaxR = 0.25;
    for (let i = 0; i < nodeCount; i += 1) {
      const rad = Math.hypot(positions[i * 3] - cx, positions[i * 3 + 2] - cz);
      if (rad > rawMaxR) rawMaxR = rad;
    }

    const ribs = _piece.ribsCount;
    const squashY = 0.84;

    for (let i = 0; i < nodeCount; i += 1) {
      const dx = positions[i * 3] - cx;
      const dy = positions[i * 3 + 1] - midY;
      const dz = positions[i * 3 + 2] - cz;
      const yNorm = Math.max(0, Math.min(1, (positions[i * 3 + 1] - rawMinY) / rawH));
      const r = Math.hypot(dx, dz);
      const rNorm = Math.min(1, r / rawMaxR);
      const theta = Math.atan2(dz, dx);

      const env = Math.sin(Math.PI * yNorm);
      const belly = 0.96 + 0.14 * Math.pow(env, 0.85);
      const groove = Math.pow(0.5 + 0.5 * Math.cos(ribs * theta), 1.55);
      const radialScale = belly - 0.19 * groove * env;

      if (r > 1e-4) {
        positions[i * 3] = cx + dx * radialScale;
        positions[i * 3 + 2] = cz + dz * radialScale;
      }

      const verticalEnd = Math.pow(Math.abs(yNorm - 0.5) * 2, 1.8);
      const poleProximity = 0.28 + 0.72 * Math.pow(Math.max(0, 1 - rNorm), 1.5);
      const poleDip = verticalEnd * poleProximity * (rawH * 0.16);
      const signedDip = dy >= 0 ? -poleDip : poleDip;
      positions[i * 3 + 1] = midY + dy * squashY + signedDip;
    }
  }

  // Real amigurumi shaping pass (pinched arm rims, flat cupped ears, almond leaves, oval snouts, flat spot discs)
  if (shapeMode !== 'normal' && nodeCount > 0) {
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

    for (let i = 0; i < nodeCount; i += 1) {
      const dx = positions[i * 3] - scx;
      const dy = positions[i * 3 + 1] - sMidY;
      const dz = positions[i * 3 + 2] - scz;
      const yNorm = Math.max(0, Math.min(1, (positions[i * 3 + 1] - sMinY) / sH));

      if (shapeMode === 'borde-aplanado') {
        if (yNorm > 0.45) {
          const t = (yNorm - 0.45) / 0.55;
          const ease = t * t * (3 - 2 * t);
          positions[i * 3] = scx + dx * (1 - 0.68 * ease);
          positions[i * 3 + 2] = scz + dz * (1 + 0.1 * ease);
        }
      } else if (shapeMode === 'plana') {
        const newX = dx * 1.16;
        const scoop = Math.min(0.45, newX * newX * 0.13);
        positions[i * 3] = scx + newX;
        positions[i * 3 + 2] = scz + dz * 0.34 + scoop;
      } else if (shapeMode === 'oval') {
        const tipSoft = yNorm < 0.28 ? 0.94 + (yNorm / 0.28) * 0.06 : 1.0;
        positions[i * 3] = scx + dx * 1.28 * tipSoft;
        positions[i * 3 + 2] = scz + dz * 0.88;
        positions[i * 3 + 1] = sMidY + dy * 0.88;
      } else if (shapeMode === 'parche' || shapeMode === 'hoja') {
        break;
      }
    }

    if (shapeMode === 'hoja') {
      // Flat almond crocheted leaf worked around a central chain rib, then rotated upright (+X 90°)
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
          const u = Math.sin(phi); // -1..1 across leaf width
          const v = Math.cos(phi); // -1 (stem base) .. +1 (pointed tip)
          const tipTaper = 1 - 0.52 * Math.max(0, v) - 0.28 * Math.max(0, -v);
          const lx = u * leafHalfW * ringScale * Math.max(0.24, tipTaper);
          const ly = (v * 0.5 + 0.5) * leafHalfLen * 2.0 * (0.45 + 0.55 * tRing);
          const xNorm = Math.abs(lx) / Math.max(0.2, leafHalfW);
          // Subtle central midrib V-fold gives crisp lighting across both leaf halves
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
    }

    if (shapeMode === 'parche') {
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
