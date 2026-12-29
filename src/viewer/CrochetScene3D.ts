import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  AttachZone,
  EyeStyle,
  HookPresetId,
  ParsedPattern,
  ParsedPiece,
  ParsedRound,
  PieceShapeMode,
  RenderMode,
  StitchStyle,
  YarnFiberId,
} from '../types/amigurumi';
import { YARN_FIBERS } from '../engine/costEngine';
import {
  resolveAssemblyGraph,
  type PieceRole,
  type ResolvedPieceConnection,
} from '../engine/assemblyGraph';
import { getCrochetTextureAtlas, type CrochetTextureAtlas } from './crochetTexture';
import {
  STITCH_STYLE_PARAMS,
  solveCrochetPiece,
  type RingSliceInfo,
  type SolvedPiece,
} from './crochetTopology';

export interface SceneUpdateOptions {
  selectedPieceId: string | 'all';
  maxRoundsToShow: number;
  showEyes: boolean;
  eyeStyle: EyeStyle;
  stitchStyle: StitchStyle;
  renderMode: RenderMode;
  hookPreset: HookPresetId;
  yarnFiber?: YarnFiberId;
  reframe?: boolean;
}

export interface AssemblyDragUpdate {
  pieceId: string;
  parentName: string;
  zone: AttachZone;
  heightRatio: number;
  attachRowRange: [number, number] | null;
}

export interface AssemblyEditCallbacks {
  onSelectPiece?: (pieceId: string | null) => void;
  onDragAttach?: (update: AssemblyDragUpdate) => void;
}

function wrapFloat(value: number, period: number): number {
  if (period <= 0) return 0;
  return ((value % period) + period) % period;
}

function sampleRing(
  solved: SolvedPiece,
  ring: RingSliceInfo,
  s: number,
  outPos: THREE.Vector3,
  outNorm: THREE.Vector3
) {
  const count = ring.count;
  const isShort = ring.round.isShortRow === true;
  const posParam = isShort
    ? Math.max(0, Math.min(Math.max(0, count - 1), s))
    : wrapFloat(s, count);
  const i0 = isShort ? Math.min(count - 1, Math.floor(posParam)) : Math.floor(posParam) % count;
  const i1 = isShort ? Math.min(count - 1, i0 + 1) : (i0 + 1) % count;
  const t = posParam - Math.floor(posParam);

  const n0 = ring.nodeStart + i0;
  const n1 = ring.nodeStart + i1;
  const p = solved.positions;
  const n = solved.normals;

  outPos.set(
    p[n0 * 3] + (p[n1 * 3] - p[n0 * 3]) * t,
    p[n0 * 3 + 1] + (p[n1 * 3 + 1] - p[n0 * 3 + 1]) * t,
    p[n0 * 3 + 2] + (p[n1 * 3 + 2] - p[n0 * 3 + 2]) * t
  );
  outNorm
    .set(
      n[n0 * 3] + (n[n1 * 3] - n[n0 * 3]) * t,
      n[n0 * 3 + 1] + (n[n1 * 3 + 1] - n[n0 * 3 + 1]) * t,
      n[n0 * 3 + 2] + (n[n1 * 3 + 2] - n[n0 * 3 + 2]) * t
    )
    .normalize();
}

function getTileIndex(bodyType: string, loopMode: string): number {
  if (loopMode === 'BLO') return 2;
  if (bodyType === 'pma' || bodyType === 'pa' || bodyType === 'dpa' || bodyType === 'tpa') return 1;
  if (bodyType === 'pd' || bodyType === 'cad' || bodyType === 'cangrejo') return 3;
  return 0;
}

function mapAtlasUV(tileIdx: number, localU: number, localV: number): [number, number] {
  const padU = 0.005;
  const tileWidth = 0.25;
  const u = tileIdx * tileWidth + padU + localU * (tileWidth - padU * 2);
  const v = 0.01 + localV * 0.98;
  return [u, v];
}

function sampleOpenRow(
  solved: SolvedPiece,
  ring: RingSliceInfo,
  s: number,
  outPos: THREE.Vector3,
  outNorm: THREE.Vector3
) {
  const count = ring.count;
  const clamped = Math.max(0, Math.min(count - 1, s));
  const i0 = Math.floor(clamped);
  const i1 = Math.min(count - 1, i0 + 1);
  const t = clamped - i0;
  const n0 = ring.nodeStart + i0;
  const n1 = ring.nodeStart + i1;
  const p = solved.positions;
  const n = solved.normals;

  outPos.set(
    p[n0 * 3] + (p[n1 * 3] - p[n0 * 3]) * t,
    p[n0 * 3 + 1] + (p[n1 * 3 + 1] - p[n0 * 3 + 1]) * t,
    p[n0 * 3 + 2] + (p[n1 * 3 + 2] - p[n0 * 3 + 2]) * t
  );
  outNorm
    .set(
      n[n0 * 3] + (n[n1 * 3] - n[n0 * 3]) * t,
      n[n0 * 3 + 1] + (n[n1 * 3 + 1] - n[n0 * 3 + 1]) * t,
      n[n0 * 3 + 2] + (n[n1 * 3 + 2] - n[n0 * 3 + 2]) * t
    )
    .normalize();
}

function buildOpenRowsFabricGeometry(
  solved: SolvedPiece,
  puffScale: number
): THREE.BufferGeometry | null {
  if (solved.rings.length === 0) return null;
  const posArr: number[] = [];
  const normArr: number[] = [];
  const uvArr: number[] = [];
  const colArr: number[] = [];
  const idxArr: number[] = [];
  const color = new THREE.Color();
  const cellColor = new THREE.Color();
  const halfT = 0.085 * (0.85 + 0.15 * puffScale);

  const pushVertex = (
    p: THREE.Vector3,
    n: THREE.Vector3,
    u: number,
    v: number,
    c: THREE.Color
  ): number => {
    const vIdx = posArr.length / 3;
    posArr.push(p.x, p.y, p.z);
    normArr.push(n.x, n.y, n.z);
    uvArr.push(u, v);
    colArr.push(c.r, c.g, c.b);
    return vIdx;
  };

  const b0P = new THREE.Vector3();
  const b1P = new THREE.Vector3();
  const t0P = new THREE.Vector3();
  const t1P = new THREE.Vector3();
  const b0N = new THREE.Vector3();
  const b1N = new THREE.Vector3();
  const t0N = new THREE.Vector3();
  const t1N = new THREE.Vector3();
  const tmpP = new THREE.Vector3();
  const tmpN = new THREE.Vector3();
  const negN = new THREE.Vector3();

  // Handle single-row open strip cleanly by extruding slightly upward
  const rowCount = solved.rings.length;
  for (let r = 0; r < rowCount; r += 1) {
    const ring = solved.rings[r];
    const prevRing = r > 0 ? solved.rings[r - 1] : ring;
    const isSingle = rowCount === 1;
    if (rowCount > 1 && r === 0) continue;

    const count = ring.count;
    for (let j = 0; j < count; j += 1) {
      const unit = ring.round.stitches[j];
      const hex = unit ? unit.colorHex : ring.round.colorHex;
      const bodyType = unit ? unit.bodyType : 'pb';
      const loopMode = unit ? unit.loopMode : ring.round.loopMode;
      const tileIdx = getTileIndex(bodyType, loopMode);
      color.set(hex);

      const u0 = count === 1 ? 0 : j / count;
      const u1 = count === 1 ? 1 : (j + 1) / count;
      const pCount = prevRing.count;
      const bu0 = pCount === 1 ? 0 : u0 * (pCount - 1);
      const bu1 = pCount === 1 ? 0 : u1 * (pCount - 1);
      const tu0 = count === 1 ? 0 : u0 * (count - 1);
      const tu1 = count === 1 ? 0 : u1 * (count - 1);

      sampleOpenRow(solved, prevRing, bu0, b0P, b0N);
      sampleOpenRow(solved, prevRing, bu1, b1P, b1N);
      sampleOpenRow(solved, ring, tu0, t0P, t0N);
      sampleOpenRow(solved, ring, tu1, t1P, t1N);

      if (isSingle) {
        b0P.y -= 0.16;
        b1P.y -= 0.16;
        t0P.y += 0.16;
        t1P.y += 0.16;
      }

      const [au0, av0] = mapAtlasUV(tileIdx, 0, 0);
      const [au1, av1] = mapAtlasUV(tileIdx, 1, 0);
      const [au2, av2] = mapAtlasUV(tileIdx, 0, 1);
      const [au3, av3] = mapAtlasUV(tileIdx, 1, 1);
      const [aum, avm] = mapAtlasUV(tileIdx, 0.5, 0.5);

      const puff = 0.048 * puffScale;
      const emitSide = (sign: 1 | -1) => {
        const useN = (src: THREE.Vector3) => (sign === 1 ? tmpN.copy(src) : negN.copy(src).negate());
        cellColor.copy(color).multiplyScalar(0.92);
        const f00 = pushVertex(tmpP.copy(b0P).addScaledVector(b0N, sign * halfT), useN(b0N), au0, av0, cellColor);
        const f10 = pushVertex(tmpP.copy(b1P).addScaledVector(b1N, sign * halfT), useN(b1N), au1, av1, cellColor);
        const f01 = pushVertex(tmpP.copy(t0P).addScaledVector(t0N, sign * halfT), useN(t0N), au2, av2, cellColor);
        const f11 = pushVertex(tmpP.copy(t1P).addScaledVector(t1N, sign * halfT), useN(t1N), au3, av3, cellColor);
        const midP = new THREE.Vector3()
          .add(b0P)
          .add(b1P)
          .add(t0P)
          .add(t1P)
          .multiplyScalar(0.25);
        const midN = new THREE.Vector3()
          .add(b0N)
          .add(b1N)
          .add(t0N)
          .add(t1N)
          .normalize();
        cellColor.copy(color).multiplyScalar(1.03);
        const fm = pushVertex(
          midP.addScaledVector(midN, sign * (halfT + puff)),
          useN(midN),
          aum,
          avm,
          cellColor
        );

        if (sign === 1) {
          idxArr.push(f00, f10, fm, f10, f11, fm, f11, f01, fm, f01, f00, fm);
        } else {
          idxArr.push(f00, fm, f10, f10, fm, f11, f11, fm, f01, f01, fm, f00);
        }
      };

      emitSide(1);
      emitSide(-1);

      // Side thickness caps along left/right edges of flat turned piece
      const emitEdgeWall = (pBot: THREE.Vector3, nBot: THREE.Vector3, pTop: THREE.Vector3, nTop: THREE.Vector3, edgeNormalX: number) => {
        const wallN = new THREE.Vector3(edgeNormalX, 0, 0);
        cellColor.copy(color).multiplyScalar(0.84);
        const w0 = pushVertex(tmpP.copy(pBot).addScaledVector(nBot, halfT), wallN, au0, av0, cellColor);
        const w1 = pushVertex(tmpP.copy(pBot).addScaledVector(nBot, -halfT), wallN, au1, av1, cellColor);
        const w2 = pushVertex(tmpP.copy(pTop).addScaledVector(nTop, halfT), wallN, au2, av2, cellColor);
        const w3 = pushVertex(tmpP.copy(pTop).addScaledVector(nTop, -halfT), wallN, au3, av3, cellColor);
        idxArr.push(w0, w1, w3, w0, w3, w2);
      };
      const emitRowCap = (p0: THREE.Vector3, n0: THREE.Vector3, p1: THREE.Vector3, n1: THREE.Vector3, edgeNormalY: number) => {
        const wallN = new THREE.Vector3(0, edgeNormalY, 0);
        cellColor.copy(color).multiplyScalar(0.86);
        const c0 = pushVertex(tmpP.copy(p0).addScaledVector(n0, halfT), wallN, au0, av0, cellColor);
        const c1 = pushVertex(tmpP.copy(p0).addScaledVector(n0, -halfT), wallN, au1, av1, cellColor);
        const c2 = pushVertex(tmpP.copy(p1).addScaledVector(n1, halfT), wallN, au2, av2, cellColor);
        const c3 = pushVertex(tmpP.copy(p1).addScaledVector(n1, -halfT), wallN, au3, av3, cellColor);
        if (edgeNormalY > 0) {
          idxArr.push(c0, c2, c3, c0, c3, c1);
        } else {
          idxArr.push(c0, c3, c2, c0, c1, c3);
        }
      };
      if (j === 0) emitEdgeWall(b0P, b0N, t0P, t0N, -1);
      if (j === count - 1) emitEdgeWall(b1P, b1N, t1P, t1N, 1);
      if (isSingle || r === 1) emitRowCap(b0P, b0N, b1P, b1N, -1);
      if (isSingle || r === rowCount - 1) emitRowCap(t0P, t0N, t1P, t1N, 1);
    }
  }

  if (idxArr.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  geometry.setIndex(idxArr);
  return geometry;
}

function bendSolvedLimb(
  solved: SolvedPiece,
  bendZRad: number,
  bendXRad: number
): SolvedPiece {
  if (
    solved.height < 0.2 ||
    solved.rings.length < 3 ||
    (Math.abs(bendZRad) < 1e-4 && Math.abs(bendXRad) < 1e-4)
  ) {
    return solved;
  }

  const smoothStep = (t: number) => {
    const c = Math.max(0, Math.min(1, t));
    return c * c * (3 - 2 * c);
  };

  const N = 48;
  const H = solved.height;
  const cx0 = solved.centroidX;
  const cz0 = solved.centroidZ;
  const stepLen = H / N;

  const centers: THREE.Vector3[] = new Array(N + 1);
  const quats: THREE.Quaternion[] = new Array(N + 1);
  centers[0] = new THREE.Vector3(cx0, H, cz0);
  quats[0] = new THREE.Quaternion();

  const euler = new THREE.Euler(0, 0, 0, 'XYZ');
  const baseDown = new THREE.Vector3(0, -1, 0);
  const dir = new THREE.Vector3();

  for (let k = 1; k <= N; k += 1) {
    const uMid = (k - 0.5) / N;
    const wMid = smoothStep((uMid - 0.3) / 0.36);
    euler.set(bendXRad * wMid, 0, bendZRad * wMid, 'XYZ');
    const qMid = new THREE.Quaternion().setFromEuler(euler);
    dir.copy(baseDown).applyQuaternion(qMid);
    centers[k] = centers[k - 1].clone().addScaledVector(dir, stepLen);

    const u = k / N;
    const w = smoothStep((u - 0.3) / 0.36);
    euler.set(bendXRad * w, 0, bendZRad * w, 'XYZ');
    quats[k] = new THREE.Quaternion().setFromEuler(euler);
  }

  const positions = new Float32Array(solved.positions);
  const normals = new Float32Array(solved.normals);
  const cPos = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const offset = new THREE.Vector3();
  const nVec = new THREE.Vector3();

  for (let i = 0; i < solved.nodeCount; i += 1) {
    const idx = i * 3;
    const px = positions[idx];
    const py = positions[idx + 1];
    const pz = positions[idx + 2];

    const d = Math.max(0, Math.min(H, H - py));
    const f = (d / H) * N;
    const k0 = Math.min(N - 1, Math.floor(f));
    const alpha = f - k0;

    cPos.lerpVectors(centers[k0], centers[k0 + 1], alpha);
    q.slerpQuaternions(quats[k0], quats[k0 + 1], alpha);

    offset.set(px - cx0, 0, pz - cz0).applyQuaternion(q);
    positions[idx] = cPos.x + offset.x;
    positions[idx + 1] = cPos.y + offset.y;
    positions[idx + 2] = cPos.z + offset.z;

    nVec.set(normals[idx], normals[idx + 1], normals[idx + 2]);
    if (nVec.lengthSq() > 1e-8) {
      nVec.applyQuaternion(q).normalize();
      normals[idx] = nVec.x;
      normals[idx + 1] = nVec.y;
      normals[idx + 2] = nVec.z;
    }
  }

  return { ...solved, positions, normals };
}

function conformOpenRimToParent(
  child: SolvedPiece,
  childWorldMat: THREE.Matrix4,
  parentFull: SolvedPiece,
  parentWorldMat: THREE.Matrix4,
  sampleSurf: (
    parent: SolvedPiece,
    targetY: number,
    azimuthRad: number
  ) => { pos: THREE.Vector3; norm: THREE.Vector3 }
): SolvedPiece {
  if (
    child.rings.length < 3 ||
    child.hasTopCap ||
    child.isOpenRows ||
    child.shapeMode === 'parche' ||
    child.shapeMode === 'hoja' ||
    child.shapeMode === 'bufanda'
  ) {
    return child;
  }

  const positions = new Float32Array(child.positions);
  const normals = new Float32Array(child.normals);
  const invChildMat = childWorldMat.clone().invert();
  const invParentMat = parentWorldMat.clone().invert();
  const maxShift = Math.max(0.08, child.maxRadius * 0.55);

  const curChild = new THREE.Vector3();
  const worldPt = new THREE.Vector3();
  const parentLocal = new THREE.Vector3();
  const targetParent = new THREE.Vector3();
  const targetChild = new THREE.Vector3();
  const delta = new THREE.Vector3();

  const rimPasses: Array<{ ringIdx: number; weight: number }> = [
    { ringIdx: child.rings.length - 1, weight: 0.78 },
    { ringIdx: child.rings.length - 2, weight: 0.28 },
  ];

  for (const pass of rimPasses) {
    const rr = child.rings[pass.ringIdx];
    for (let j = 0; j < rr.count; j += 1) {
      const idx = (rr.nodeStart + j) * 3;
      curChild.set(positions[idx], positions[idx + 1], positions[idx + 2]);
      worldPt.copy(curChild).applyMatrix4(childWorldMat);
      parentLocal.copy(worldPt).applyMatrix4(invParentMat);

      const localY = Math.max(
        0.02 * parentFull.height,
        Math.min(0.98 * parentFull.height, parentLocal.y)
      );
      const az = Math.atan2(
        parentLocal.x - parentFull.centroidX,
        parentLocal.z - parentFull.centroidZ
      );
      const surf = sampleSurf(parentFull, localY, az);
      targetParent.copy(surf.pos).addScaledVector(surf.norm, -0.05);
      targetChild.copy(targetParent).applyMatrix4(parentWorldMat).applyMatrix4(invChildMat);

      delta.subVectors(targetChild, curChild);
      const dLen = delta.length();
      if (dLen > maxShift) {
        delta.multiplyScalar(maxShift / dLen);
      }
      positions[idx] += delta.x * pass.weight;
      positions[idx + 1] += delta.y * pass.weight;
      positions[idx + 2] += delta.z * pass.weight;
    }
  }

  return { ...child, positions, normals };
}

function buildPieceFabricGeometry(
  solved: SolvedPiece,
  puffScale = 1.0
): THREE.BufferGeometry | null {
  if (solved.isOpenRows) {
    return buildOpenRowsFabricGeometry(solved, puffScale);
  }
  const posArr: number[] = [];
  const normArr: number[] = [];
  const uvArr: number[] = [];
  const colArr: number[] = [];
  const idxArr: number[] = [];

  const color = new THREE.Color();
  const botL = new THREE.Vector3();
  const botM = new THREE.Vector3();
  const botR = new THREE.Vector3();
  const topL = new THREE.Vector3();
  const topM = new THREE.Vector3();
  const topR = new THREE.Vector3();
  const botLN = new THREE.Vector3();
  const botMN = new THREE.Vector3();
  const botRN = new THREE.Vector3();
  const topLN = new THREE.Vector3();
  const topMN = new THREE.Vector3();
  const topRN = new THREE.Vector3();
  const tmpP = new THREE.Vector3();
  const tmpN = new THREE.Vector3();
  const bP = new THREE.Vector3();
  const tP = new THREE.Vector3();
  const bN = new THREE.Vector3();
  const tN = new THREE.Vector3();

  const pushVertex = (
    p: THREE.Vector3,
    n: THREE.Vector3,
    u: number,
    v: number,
    c: THREE.Color
  ): number => {
    const vIdx = posArr.length / 3;
    posArr.push(p.x, p.y, p.z);
    normArr.push(n.x, n.y, n.z);
    uvArr.push(u, v);
    colArr.push(c.r, c.g, c.b);
    return vIdx;
  };

  // Bottom magic ring cap fan (watertight 2-triangle wedge hitting integer vertex j)
  if (solved.hasBottomCap && solved.bottomCapNode >= 0 && solved.rings.length > 0) {
    const r0 = solved.rings[0];
    const centerP = new THREE.Vector3(
      solved.positions[solved.bottomCapNode * 3],
      solved.positions[solved.bottomCapNode * 3 + 1],
      solved.positions[solved.bottomCapNode * 3 + 2]
    );
    const bnIdx = solved.bottomCapNode * 3;
    const rawBN = new THREE.Vector3(
      solved.normals[bnIdx] ?? 0,
      solved.normals[bnIdx + 1] ?? -1,
      solved.normals[bnIdx + 2] ?? 0
    );
    const centerN =
      rawBN.lengthSq() > 1e-4
        ? rawBN.normalize()
        : solved.orientation === 'horizontal'
          ? new THREE.Vector3(0, 0, 1)
          : solved.orientation === 'arriba-abajo'
            ? new THREE.Vector3(0, 1, 0)
            : new THREE.Vector3(0, -1, 0);

    for (let j = 0; j < r0.count; j += 1) {
      const unit = r0.round.stitches[j];
      const hex = unit ? unit.colorHex : r0.round.colorHex;
      color.set(hex);
      const jitter = 1 + (((j * 31) % 5) - 2) * 0.01;
      color.multiplyScalar(jitter);

      sampleRing(solved, r0, j - 0.5, tmpP, tmpN);
      const p1 = tmpP.clone();
      const n1 = tmpN.clone().lerp(centerN, 0.55).normalize();
      sampleRing(solved, r0, j, tmpP, tmpN);
      const pM = tmpP.clone();
      const nM = tmpN.clone().lerp(centerN, 0.55).normalize();
      sampleRing(solved, r0, j + 0.5, tmpP, tmpN);
      const p2 = tmpP.clone();
      const n2 = tmpN.clone().lerp(centerN, 0.55).normalize();

      const [cu, cv] = mapAtlasUV(0, 0.5, 0.15);
      const [u1, v1] = mapAtlasUV(0, 0.1, 0.85);
      const [uM, vM] = mapAtlasUV(0, 0.5, 0.85);
      const [u2, v2] = mapAtlasUV(0, 0.9, 0.85);

      const ic = pushVertex(centerP, centerN, cu, cv, color);
      const i1 = pushVertex(p1, n1, u1, v1, color);
      const iM = pushVertex(pM, nM, uM, vM, color);
      const i2 = pushVertex(p2, n2, u2, v2, color);
      // Downward-facing normal (-Y outward)
      idxArr.push(ic, i1, iM);
      idxArr.push(ic, iM, i2);
    }
  }

  // Continuous 2×2 micro-cell per stitch across every ring r >= 1
  let lastFullGeomIdx = 0;
  for (let r = 1; r < solved.rings.length; r += 1) {
    const ring = solved.rings[r];
    const isShortRing = ring.round.isShortRow === true;
    const prevRing = isShortRing ? solved.rings[r - 1] : solved.rings[lastFullGeomIdx];
    const count = ring.count;

    for (let j = 0; j < count; j += 1) {
      const unit = ring.round.stitches[j];
      const bodyType = unit ? unit.bodyType : 'pb';
      const loopMode = unit ? unit.loopMode : ring.round.loopMode;
      const hex = unit ? unit.colorHex : ring.round.colorHex;

      color.set(hex);
      const jitter = 1 + (((r * 17 + j * 31) % 5) - 2) * 0.01;
      color.multiplyScalar(jitter);

      const b0 = ring.parentSpanStart[j] - 0.5;
      const b1 = ring.parentSpanEnd[j] - 0.5;
      const t0 = j - 0.5;
      const t1 = j + 0.5;

      sampleRing(solved, prevRing, b0, botL, botLN);
      sampleRing(solved, prevRing, (b0 + b1) * 0.5, botM, botMN);
      sampleRing(solved, prevRing, b1, botR, botRN);
      sampleRing(solved, ring, t0, topL, topLN);
      sampleRing(solved, ring, (t0 + t1) * 0.5, topM, topMN);
      sampleRing(solved, ring, t1, topR, topRN);

      // Pronounced sculpted cotton/fiber bead relief per stitch (watertight along all shared edges)
      const centerPuff =
        (bodyType === 'bobble'
          ? 0.175
          : bodyType === 'puff'
            ? 0.145
            : bodyType === 'picot'
              ? 0.125
              : bodyType === 'fp'
                ? 0.105
                : bodyType === 'bp'
                  ? -0.045
                  : bodyType === 'cangrejo'
                    ? 0.075
                    : bodyType === 'pd' || bodyType === 'cad'
                      ? 0.02
                      : bodyType === 'pma' ||
                          bodyType === 'pa' ||
                          bodyType === 'dpa' ||
                          bodyType === 'tpa'
                        ? 0.052
                        : 0.068) * puffScale;

      const tileIdx = getTileIndex(bodyType, loopMode);
      const cellIndices: number[][] = [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ];
      const cellColor = new THREE.Color();

      for (let iv = 0; iv <= 2; iv += 1) {
        const vFrac = iv * 0.5;
        for (let iu = 0; iu <= 2; iu += 1) {
          const uFrac = iu * 0.5;

          const srcBP = iu === 0 ? botL : iu === 1 ? botM : botR;
          const srcTP = iu === 0 ? topL : iu === 1 ? topM : topR;
          bP.copy(srcBP);
          tP.copy(srcTP);
          tmpP.lerpVectors(bP, tP, vFrac);

          const srcBN = iu === 0 ? botLN : iu === 1 ? botMN : botRN;
          const srcTN = iu === 0 ? topLN : iu === 1 ? topMN : topRN;
          bN.copy(srcBN);
          tN.copy(srcTN);
          tmpN.lerpVectors(bN, tN, vFrac).normalize();

          const isCorner = (iu === 0 || iu === 2) && (iv === 0 || iv === 2);
          const isCenter = iu === 1 && iv === 1;
          const isEdgeMid = !isCorner && !isCenter;

          let lift = 0;
          if (isCenter) {
            lift = centerPuff;
          } else if (isEdgeMid) {
            lift =
              (bodyType === 'bobble'
                ? 0.055
                : bodyType === 'puff'
                  ? 0.04
                  : bodyType === 'bp'
                    ? -0.015
                    : 0.022) * puffScale;
          }
          if (loopMode === 'BLO' && iu === 1 && iv === 0) {
            lift += 0.042;
          }

          if (lift !== 0) {
            tmpP.addScaledVector(tmpN, lift);
          }

          const aoFactor = isCorner ? 0.86 : isEdgeMid ? 0.95 : 1.03;
          cellColor.copy(color).multiplyScalar(aoFactor);

          const [au, av] = mapAtlasUV(tileIdx, uFrac, vFrac);
          cellIndices[iv][iu] = pushVertex(tmpP, tmpN, au, av, cellColor);
        }
      }

      // Emit 4 quads (8 triangles) oriented outward (T_v × T_u)
      for (let iv = 0; iv < 2; iv += 1) {
        for (let iu = 0; iu < 2; iu += 1) {
          const i00 = cellIndices[iv][iu];
          const i10 = cellIndices[iv][iu + 1];
          const i01 = cellIndices[iv + 1][iu];
          const i11 = cellIndices[iv + 1][iu + 1];
          idxArr.push(i00, i01, i11);
          idxArr.push(i00, i11, i10);
        }
      }
    }
    if (!isShortRing) {
      lastFullGeomIdx = r;
    }
  }

  // Optional closed top cap fan (watertight 2-triangle wedge hitting integer vertex j)
  if (solved.hasTopCap && solved.topCapNode >= 0 && solved.rings.length > 0) {
    const lastRing = solved.rings[lastFullGeomIdx];
    const topP = new THREE.Vector3(
      solved.positions[solved.topCapNode * 3],
      solved.positions[solved.topCapNode * 3 + 1],
      solved.positions[solved.topCapNode * 3 + 2]
    );
    const tnIdx = solved.topCapNode * 3;
    const rawTN = new THREE.Vector3(
      solved.normals[tnIdx] ?? 0,
      solved.normals[tnIdx + 1] ?? 1,
      solved.normals[tnIdx + 2] ?? 0
    );
    const topN =
      rawTN.lengthSq() > 1e-4
        ? rawTN.normalize()
        : solved.orientation === 'horizontal'
          ? new THREE.Vector3(0, 0, -1)
          : solved.orientation === 'arriba-abajo'
            ? new THREE.Vector3(0, -1, 0)
            : new THREE.Vector3(0, 1, 0);

    for (let j = 0; j < lastRing.count; j += 1) {
      const unit = lastRing.round.stitches[j];
      const hex = unit ? unit.colorHex : lastRing.round.colorHex;
      color.set(hex);
      const jitter = 1 + (((j * 17) % 5) - 2) * 0.01;
      color.multiplyScalar(jitter);

      sampleRing(solved, lastRing, j - 0.5, tmpP, tmpN);
      const p1 = tmpP.clone();
      const n1 = tmpN.clone().lerp(topN, 0.55).normalize();
      sampleRing(solved, lastRing, j, tmpP, tmpN);
      const pM = tmpP.clone();
      const nM = tmpN.clone().lerp(topN, 0.55).normalize();
      sampleRing(solved, lastRing, j + 0.5, tmpP, tmpN);
      const p2 = tmpP.clone();
      const n2 = tmpN.clone().lerp(topN, 0.55).normalize();

      const [cu, cv] = mapAtlasUV(0, 0.5, 0.85);
      const [u1, v1] = mapAtlasUV(0, 0.1, 0.15);
      const [uM, vM] = mapAtlasUV(0, 0.5, 0.15);
      const [u2, v2] = mapAtlasUV(0, 0.9, 0.15);

      const ic = pushVertex(topP, topN, cu, cv, color);
      const i1 = pushVertex(p1, n1, u1, v1, color);
      const iM = pushVertex(pM, nM, uM, vM, color);
      const i2 = pushVertex(p2, n2, u2, v2, color);
      // Upward-facing normal (+Y outward)
      idxArr.push(ic, iM, i1);
      idxArr.push(ic, i2, iM);
    }
  }

  if (idxArr.length === 0) return null;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  geometry.setIndex(idxArr);
  return geometry;
}

function buildTopologyOverlay(
  solved: SolvedPiece,
  worldMatrix: THREE.Matrix4,
  nodeGeo: THREE.BufferGeometry,
  nodeMat: THREE.MeshBasicMaterial,
  lineMat: THREE.LineBasicMaterial
): THREE.Group {
  const group = new THREE.Group();

  // Edge line segments colored by strain: blue (loose), green (ideal), red (tight)
  const linePos: number[] = [];
  const lineCol: number[] = [];
  const tmpColor = new THREE.Color();

  for (let i = 0; i < solved.edges.length; i += 1) {
    const e = solved.edges[i];
    linePos.push(
      solved.positions[e.a * 3],
      solved.positions[e.a * 3 + 1],
      solved.positions[e.a * 3 + 2],
      solved.positions[e.b * 3],
      solved.positions[e.b * 3 + 1],
      solved.positions[e.b * 3 + 2]
    );
    if (e.strain < 0.88) {
      tmpColor.setHex(0x3b82f6);
    } else if (e.strain > 1.14) {
      tmpColor.setHex(0xef4444);
    } else {
      tmpColor.setHex(0x10b981);
    }
    lineCol.push(tmpColor.r, tmpColor.g, tmpColor.b, tmpColor.r, tmpColor.g, tmpColor.b);
  }

  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePos, 3));
  lineGeo.setAttribute('color', new THREE.Float32BufferAttribute(lineCol, 3));
  const lines = new THREE.LineSegments(lineGeo, lineMat);
  group.add(lines);

  // Small stitch nodes colored by actual yarn hex
  let stitchNodes = 0;
  for (const ring of solved.rings) stitchNodes += ring.count;

  if (stitchNodes > 0) {
    const nodesMesh = new THREE.InstancedMesh(nodeGeo, nodeMat, stitchNodes);
    const dummy = new THREE.Object3D();
    let ptr = 0;
    for (const ring of solved.rings) {
      for (let j = 0; j < ring.count; j += 1) {
        const nIdx = ring.nodeStart + j;
        dummy.position.set(
          solved.positions[nIdx * 3],
          solved.positions[nIdx * 3 + 1],
          solved.positions[nIdx * 3 + 2]
        );
        dummy.updateMatrix();
        nodesMesh.setMatrixAt(ptr, dummy.matrix);
        const unit = ring.round.stitches[j];
        tmpColor.set(unit ? unit.colorHex : ring.round.colorHex);
        nodesMesh.setColorAt(ptr, tmpColor);
        ptr += 1;
      }
    }
    nodesMesh.instanceMatrix.needsUpdate = true;
    if (nodesMesh.instanceColor) nodesMesh.instanceColor.needsUpdate = true;
    group.add(nodesMesh);
  }

  group.applyMatrix4(worldMatrix);
  return group;
}

function getHookMaterialTuning(hookPreset: HookPresetId) {
  if (hookPreset === '2.5mm') {
    return { sheen: 0.08, sheenRoughness: 0.9, normalScale: 1.05 };
  }
  if (hookPreset === '4.0mm') {
    return { sheen: 0.24, sheenRoughness: 0.78, normalScale: 1.42 };
  }
  return { sheen: 0.14, sheenRoughness: 0.88, normalScale: 1.22 };
}

function makePieceCacheKey(
  piece: ParsedPiece,
  visibleCount: number,
  stitchStyle: StitchStyle,
  shapeMode: PieceShapeMode
): string {
  const orient = piece.orientation ?? 'abajo-arriba';
  const stuff = piece.stuffingLevel ?? 'auto';
  const close = piece.closeStyle ?? 'auto';
  const start = piece.startStyle ?? 'auto';
  const tiesSig =
    piece.sculptingTies && piece.sculptingTies.length > 0
      ? piece.sculptingTies
          .map((t) => `${t.kind[0]}${t.roundA}-${t.roundB}:${Math.round(t.pullRatio * 100)}`)
          .join(',')
      : '';
  const legSig = piece.legJoinBridgeChains ?? 0;
  const hairSig = piece.hairStrands
    ? `${piece.hairStrands.count}x${piece.hairStrands.chainLength}:${Math.round((piece.hairStrands.curl ?? 0) * 100)}`
    : '';
  let sig = `${piece.id}|${piece.ribsCount}|${shapeMode}|${orient}|${stuff}|${close}|${start}|${tiesSig}|${legSig}|${hairSig}|${visibleCount}|${stitchStyle}`;
  for (let i = 0; i < visibleCount; i += 1) {
    const r = piece.rounds[i];
    sig += `|${r.roundNumber}:${r.producedCount}:${r.consumedCount}:${r.loopMode}:${r.colorHex}${r.isShortRow ? 'S' : ''}`;
    if (r.stitches.length > 0) {
      for (let j = 0; j < r.stitches.length; j += 1) {
        const s = r.stitches[j];
        sig += `${s.bodyType[0]}${s.shaping[0]}${s.loopMode[0]}`;
        if (j === 0 || s.colorHex !== r.stitches[j - 1].colorHex) {
          sig += s.colorHex;
        }
      }
    }
  }
  return sig;
}

export class CrochetScene3D {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private envRT: THREE.WebGLRenderTarget;
  private keyLight: THREE.DirectionalLight;
  private contentGroup: THREE.Group;
  private shadowPlane: THREE.Mesh;
  private shadowDisk: THREE.Mesh;
  private fabricMaterial: THREE.MeshPhysicalMaterial;
  private selectedFabricMaterial: THREE.MeshPhysicalMaterial;
  private xrayMaterial: THREE.MeshStandardMaterial;
  private ghostMaterial: THREE.MeshStandardMaterial;
  private topoLineMaterial: THREE.LineBasicMaterial;
  private topoNodeGeometry: THREE.BufferGeometry;
  private topoNodeMaterial: THREE.MeshBasicMaterial;
  private eyeMaterial: THREE.MeshPhysicalMaterial;
  private eyeSocketMaterial: THREE.MeshStandardMaterial;
  private eyeWhiteMaterial: THREE.MeshBasicMaterial;
  private eyeLashMaterial: THREE.MeshBasicMaterial;
  private catchlightMaterial: THREE.MeshBasicMaterial;
  private connAnchorGeo: THREE.BufferGeometry;
  private connParentMat: THREE.MeshBasicMaterial;
  private connChildMat: THREE.MeshBasicMaterial;
  private connLineMat: THREE.LineBasicMaterial;
  private connAxisMat: THREE.MeshBasicMaterial;
  private atlas: CrochetTextureAtlas;
  private currentStyle: StitchStyle = 'X';
  private currentFiber: YarnFiberId = 'algodon';
  private currentPuffScale = 1.0;
  private solveCache = new Map<string, SolvedPiece>();
  private rafId: number | null = null;
  private disposed = false;
  private hasFramedOnce = false;
  private lastViewKey = '';
  private lastIsMultiPiece = true;
  private assemblyEditEnabled = false;
  private assemblyActivePieceId: string | null = null;
  private assemblyCallbacks: AssemblyEditCallbacks = {};
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private draggingPieceId: string | null = null;
  private dragParentId: string | null = null;
  private dragPendingUpdate: AssemblyDragUpdate | null = null;
  private dragRafScheduled = false;
  private parentMeshesById = new Map<string, THREE.Object3D[]>();
  private parentMetaById = new Map<
    string,
    { piece: ParsedPiece; full: SolvedPiece; matrix: THREE.Matrix4; role: PieceRole }
  >();
  private onPointerDownBound: (e: PointerEvent) => void;
  private onPointerMoveBound: (e: PointerEvent) => void;
  private onPointerUpBound: (e: PointerEvent) => void;

  constructor(container: HTMLElement) {
    this.container = container;
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#FFF9F5');

    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 200);
    this.camera.position.set(8, 8.5, 18);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'default',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    // Soft studio PMREM environment reflections (critical for realistic safety eyes & cotton sheen)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 2.0;
    this.controls.maxDistance = 60;
    this.controls.maxPolarAngle = Math.PI * 0.62;
    this.controls.target.set(0, 3.5, 0);

    // Balanced studio light rig with crisp directional shadow map
    const hemiLight = new THREE.HemisphereLight(0xfffbf5, 0xd8c3b4, 0.48);
    this.scene.add(hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff9f0, 1.55);
    this.keyLight.position.set(9, 16, 12);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.035;
    this.keyLight.shadow.radius = 3.2;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    const fillLight = new THREE.DirectionalLight(0xf3eef2, 0.45);
    fillLight.position.set(-10, 6, 9);
    this.scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xfff1dc, 0.62);
    rimLight.position.set(-5, 11, -13);
    this.scene.add(rimLight);

    // Real ground contact shadow catcher
    const planeGeo = new THREE.PlaneGeometry(60, 60);
    planeGeo.rotateX(-Math.PI / 2);
    const planeMat = new THREE.ShadowMaterial({ color: 0x3b2620, opacity: 0.22 });
    this.shadowPlane = new THREE.Mesh(planeGeo, planeMat);
    this.shadowPlane.receiveShadow = true;
    this.shadowPlane.position.y = -0.006;
    this.scene.add(this.shadowPlane);

    // Subtle warm studio vignette disk underneath shadow catcher
    const diskGeo = new THREE.CircleGeometry(4.5, 48);
    diskGeo.rotateX(-Math.PI / 2);
    const diskMat = new THREE.MeshBasicMaterial({
      color: 0xf0cdc4,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    this.shadowDisk = new THREE.Mesh(diskGeo, diskMat);
    this.shadowDisk.position.y = -0.02;
    this.scene.add(this.shadowDisk);

    this.contentGroup = new THREE.Group();
    this.scene.add(this.contentGroup);

    this.atlas = getCrochetTextureAtlas('X');

    this.fabricMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: this.atlas.albedoMap,
      normalMap: this.atlas.normalMap,
      normalScale: new THREE.Vector2(1.22, 1.22),
      roughnessMap: this.atlas.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.12,
      sheen: 0.14,
      sheenColor: new THREE.Color('#D8CFC8'),
      sheenRoughness: 0.88,
      side: THREE.DoubleSide,
    });

    this.selectedFabricMaterial = this.fabricMaterial.clone();
    this.selectedFabricMaterial.emissive = new THREE.Color('#F68C84');
    this.selectedFabricMaterial.emissiveIntensity = 0.24;

    this.xrayMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      opacity: 0.34,
      roughness: 0.85,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.ghostMaterial = new THREE.MeshStandardMaterial({
      color: 0xfff5f0,
      transparent: true,
      opacity: 0.42,
      roughness: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.topoLineMaterial = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
    });

    this.topoNodeGeometry = new THREE.SphereGeometry(0.052, 6, 6);
    this.topoNodeMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });

    this.eyeMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x0b0b0d,
      roughness: 0.05,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.6,
    });

    this.eyeSocketMaterial = new THREE.MeshStandardMaterial({
      color: 0x111111,
      roughness: 0.92,
      metalness: 0.0,
    });

    this.eyeWhiteMaterial = new THREE.MeshBasicMaterial({ color: 0xfffdfb });
    this.eyeLashMaterial = new THREE.MeshBasicMaterial({ color: 0x261d17 });
    this.catchlightMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });

    this.connAnchorGeo = new THREE.SphereGeometry(0.18, 12, 10);
    this.connParentMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, depthTest: false });
    this.connChildMat = new THREE.MeshBasicMaterial({ color: 0xf68c84, depthTest: false });
    this.connLineMat = new THREE.LineBasicMaterial({ color: 0xe55d55, depthTest: false });
    this.connAxisMat = new THREE.MeshBasicMaterial({
      color: 0xffd23f,
      transparent: true,
      opacity: 0.78,
      depthTest: false,
    });

    this.onPointerDownBound = this.handlePointerDown.bind(this);
    this.onPointerMoveBound = this.handlePointerMove.bind(this);
    this.onPointerUpBound = this.handlePointerUp.bind(this);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDownBound);
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMoveBound);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUpBound);
    this.renderer.domElement.addEventListener('pointercancel', this.onPointerUpBound);

    this.startLoop();
  }

  public setAssemblyEditConfig(
    enabled: boolean,
    activePieceId: string | null,
    callbacks: AssemblyEditCallbacks
  ) {
    this.assemblyEditEnabled = enabled;
    this.assemblyActivePieceId = activePieceId;
    this.assemblyCallbacks = callbacks;
    if (!enabled) {
      this.draggingPieceId = null;
      this.dragParentId = null;
      this.controls.enabled = true;
      this.renderer.domElement.style.cursor = '';
    } else {
      this.renderer.domElement.style.cursor = activePieceId ? 'move' : 'pointer';
    }
    // Refresh highlight material immediately on tagged meshes without waiting for next scene rebuild
    this.contentGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.userData?.pieceId) {
        if (
          obj.material === this.fabricMaterial ||
          obj.material === this.selectedFabricMaterial
        ) {
          obj.material =
            enabled && obj.userData.pieceId === activePieceId
              ? this.selectedFabricMaterial
              : this.fabricMaterial;
        }
      }
    });
  }

  private updatePointerNdc(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
  }

  private handlePointerDown(e: PointerEvent) {
    if (!this.assemblyEditEnabled || e.button !== 0) return;
    e.preventDefault();
    this.updatePointerNdc(e);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.contentGroup.children, true);
    const tagged = hits.find((h) => Boolean(h.object.userData?.pieceId));
    if (!tagged) {
      this.assemblyCallbacks.onSelectPiece?.(null);
      return;
    }
    const pieceId = tagged.object.userData.pieceId as string;
    const parentId = (tagged.object.userData.parentId as string | null) ?? null;
    if (pieceId !== this.assemblyActivePieceId) {
      this.assemblyCallbacks.onSelectPiece?.(pieceId);
    }
    if (parentId && this.parentMeshesById.has(parentId)) {
      this.draggingPieceId = pieceId;
      this.dragParentId = parentId;
      this.controls.enabled = false;
      this.renderer.domElement.style.cursor = 'grabbing';
      try {
        this.renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // ignore unsupported pointer capture in synthetic events
      }
    }
  }

  private handlePointerMove(e: PointerEvent) {
    if (!this.assemblyEditEnabled || !this.draggingPieceId || !this.dragParentId) return;
    const parentMeshes = this.parentMeshesById.get(this.dragParentId);
    const parentMeta = this.parentMetaById.get(this.dragParentId);
    if (!parentMeshes || !parentMeta) return;

    this.updatePointerNdc(e);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(parentMeshes, false);
    if (hits.length === 0) return;

    const invMat = parentMeta.matrix.clone().invert();
    const localPt = hits[0].point.clone().applyMatrix4(invMat);
    const pFull = parentMeta.full;
    const heightRatio = Math.max(0.02, Math.min(0.98, localPt.y / Math.max(0.2, pFull.height)));

    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < pFull.ringAvgY.length; i += 1) {
      const d = Math.abs(pFull.ringAvgY[i] - localPt.y);
      if (d < bestDiff) {
        bestDiff = d;
        bestIdx = i;
      }
    }
    const roundNum = pFull.rings[bestIdx]?.round.roundNumber ?? null;
    const attachRowRange: [number, number] | null = roundNum !== null ? [roundNum, roundNum] : null;

    const dx = localPt.x - pFull.centroidX;
    const dz = localPt.z - pFull.centroidZ;
    let zone: AttachZone;
    if (heightRatio >= 0.88 && Math.hypot(dx, dz) < pFull.maxRadius * 0.45) {
      zone = 'arriba';
    } else if (Math.abs(dz) >= Math.abs(dx) * 1.15) {
      zone = dz >= 0 ? 'frente' : 'atras';
    } else if (heightRatio >= 0.72 && Math.abs(dx) < pFull.maxRadius * 0.7) {
      zone = 'superior-lados';
    } else {
      zone = 'lados';
    }

    this.dragPendingUpdate = {
      pieceId: this.draggingPieceId,
      parentName: parentMeta.piece.name,
      zone,
      heightRatio: Math.round(heightRatio * 100) / 100,
      attachRowRange,
    };
    if (!this.dragRafScheduled) {
      this.dragRafScheduled = true;
      requestAnimationFrame(() => {
        this.dragRafScheduled = false;
        const upd = this.dragPendingUpdate;
        this.dragPendingUpdate = null;
        if (upd) {
          this.assemblyCallbacks.onDragAttach?.(upd);
        }
      });
    }
  }

  private handlePointerUp(e: PointerEvent) {
    if (!this.draggingPieceId) return;
    this.draggingPieceId = null;
    this.dragParentId = null;
    this.controls.enabled = true;
    this.renderer.domElement.style.cursor = this.assemblyEditEnabled ? 'move' : '';
    try {
      if (this.renderer.domElement.hasPointerCapture(e.pointerId)) {
        this.renderer.domElement.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  }

  private startLoop() {
    const animate = () => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(animate);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    this.rafId = requestAnimationFrame(animate);
  }

  private getSolvedPiece(
    piece: ParsedPiece,
    visibleRounds: ParsedRound[],
    stitchStyle: StitchStyle,
    shapeMode: PieceShapeMode
  ): SolvedPiece {
    const key = makePieceCacheKey(piece, visibleRounds.length, stitchStyle, shapeMode);
    const cached = this.solveCache.get(key);
    if (cached) return cached;

    if (this.solveCache.size > 160) {
      this.solveCache.clear();
    }
    const solved = solveCrochetPiece(piece, visibleRounds, stitchStyle, shapeMode);
    this.solveCache.set(key, solved);
    return solved;
  }

  private applyMaterialOptions(
    stitchStyle: StitchStyle,
    hookPreset: HookPresetId,
    yarnFiber: YarnFiberId = 'algodon'
  ) {
    if (this.currentStyle !== stitchStyle || this.currentFiber !== yarnFiber) {
      this.currentStyle = stitchStyle;
      this.currentFiber = yarnFiber;
      this.atlas = getCrochetTextureAtlas(stitchStyle, yarnFiber);
      this.fabricMaterial.map = this.atlas.albedoMap;
      this.fabricMaterial.normalMap = this.atlas.normalMap;
      this.fabricMaterial.roughnessMap = this.atlas.roughnessMap;
      this.fabricMaterial.needsUpdate = true;
      this.selectedFabricMaterial.map = this.atlas.albedoMap;
      this.selectedFabricMaterial.normalMap = this.atlas.normalMap;
      this.selectedFabricMaterial.roughnessMap = this.atlas.roughnessMap;
      this.selectedFabricMaterial.needsUpdate = true;
    }

    const fiber = YARN_FIBERS[yarnFiber] ?? YARN_FIBERS.algodon;
    const hookTuning = getHookMaterialTuning(hookPreset);
    this.currentPuffScale = fiber.stitchPuffScale;
    this.fabricMaterial.sheen = Math.min(0.55, fiber.sheen * 0.85 + hookTuning.sheen * 0.35);
    this.fabricMaterial.sheenRoughness = fiber.sheenRoughness;
    const ns = fiber.normalScale * (hookPreset === '2.5mm' ? 0.9 : hookPreset === '4.0mm' ? 1.12 : 1.0);
    this.fabricMaterial.normalScale.set(ns, ns);
    this.selectedFabricMaterial.sheen = this.fabricMaterial.sheen;
    this.selectedFabricMaterial.sheenRoughness = this.fabricMaterial.sheenRoughness;
    this.selectedFabricMaterial.normalScale.set(ns, ns);
  }

  private clearDynamicContent() {
    this.parentMeshesById.clear();
    this.parentMetaById.clear();
    const toRemove = [...this.contentGroup.children];
    for (const child of toRemove) {
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
          if (
            obj.geometry !== this.topoNodeGeometry &&
            obj.geometry !== this.connAnchorGeo
          ) {
            obj.geometry.dispose();
          }
          if (
            obj.material !== this.fabricMaterial &&
            obj.material !== this.selectedFabricMaterial &&
            obj.material !== this.xrayMaterial &&
            obj.material !== this.ghostMaterial &&
            obj.material !== this.topoLineMaterial &&
            obj.material !== this.topoNodeMaterial &&
            obj.material !== this.eyeMaterial &&
            obj.material !== this.eyeSocketMaterial &&
            obj.material !== this.eyeWhiteMaterial &&
            obj.material !== this.eyeLashMaterial &&
            obj.material !== this.catchlightMaterial &&
            obj.material !== this.connParentMat &&
            obj.material !== this.connChildMat &&
            obj.material !== this.connLineMat &&
            obj.material !== this.connAxisMat
          ) {
            if (Array.isArray(obj.material)) {
              obj.material.forEach((m) => m.dispose());
            } else {
              obj.material.dispose();
            }
          }
        }
      });
      this.contentGroup.remove(child);
    }
  }

  private appendSolvedPiece(
    solved: SolvedPiece,
    worldMatrix: THREE.Matrix4,
    renderMode: RenderMode,
    meta?: { pieceId: string; parentId: string | null; role: PieceRole }
  ) {
    if (solved.rings.length === 0) return;

    const geo = buildPieceFabricGeometry(solved, this.currentPuffScale);
    if (!geo || !geo.index || geo.index.count === 0) {
      geo?.dispose();
      return;
    }
    const isHighlighted =
      renderMode === 'fabric' &&
      this.assemblyEditEnabled &&
      meta !== undefined &&
      this.assemblyActivePieceId === meta.pieceId;
    const mat =
      renderMode === 'fabric'
        ? isHighlighted
          ? this.selectedFabricMaterial
          : this.fabricMaterial
        : renderMode === 'connections'
          ? this.xrayMaterial
          : this.ghostMaterial;
    const mesh = new THREE.Mesh(geo, mat);
    if (meta) {
      mesh.userData = { ...meta };
      const list = this.parentMeshesById.get(meta.pieceId);
      if (list) list.push(mesh);
      else this.parentMeshesById.set(meta.pieceId, [mesh]);
    }
    if (renderMode === 'fabric') {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
    mesh.applyMatrix4(worldMatrix);
    this.contentGroup.add(mesh);

    if (renderMode === 'topology') {
      const overlay = buildTopologyOverlay(
        solved,
        worldMatrix,
        this.topoNodeGeometry,
        this.topoNodeMaterial,
        this.topoLineMaterial
      );
      this.contentGroup.add(overlay);
    }
  }

  private addConnectionMarker(
    parentAnchorWorld: THREE.Vector3,
    childAnchorWorld: THREE.Vector3,
    isEmbedded: boolean,
    embeddedTopWorld?: THREE.Vector3
  ) {
    const pSphere = new THREE.Mesh(this.connAnchorGeo, this.connParentMat);
    pSphere.position.copy(parentAnchorWorld);
    pSphere.renderOrder = 20;
    this.contentGroup.add(pSphere);

    const cSphere = new THREE.Mesh(this.connAnchorGeo, this.connChildMat);
    cSphere.scale.setScalar(0.82);
    cSphere.position.copy(childAnchorWorld);
    cSphere.renderOrder = 21;
    this.contentGroup.add(cSphere);

    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      parentAnchorWorld,
      childAnchorWorld,
    ]);
    const line = new THREE.LineSegments(lineGeo, this.connLineMat);
    line.renderOrder = 19;
    this.contentGroup.add(line);

    if (isEmbedded && embeddedTopWorld) {
      const axis = new THREE.Vector3().subVectors(embeddedTopWorld, parentAnchorWorld);
      const len = axis.length();
      if (len > 0.05) {
        const cylGeo = new THREE.CylinderGeometry(0.11, 0.11, len, 10);
        const rod = new THREE.Mesh(cylGeo, this.connAxisMat);
        rod.position.copy(parentAnchorWorld).addScaledVector(axis, 0.5);
        rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize());
        rod.renderOrder = 18;
        this.contentGroup.add(rod);
      }
    }
  }

  private sampleParentSurface(
    solved: SolvedPiece,
    targetY: number,
    azimuthRad: number
  ): { pos: THREE.Vector3; norm: THREE.Vector3 } {
    const tx = Math.sin(azimuthRad);
    const tz = Math.cos(azimuthRad);

    if (solved.rings.length === 0) {
      return {
        pos: new THREE.Vector3(tx * 1.2, targetY, tz * 1.2),
        norm: new THREE.Vector3(tx, 0, tz).normalize(),
      };
    }

    // Find ring closest to targetY
    let bestRing = solved.rings[0];
    let bestRingDist = Infinity;
    for (const ring of solved.rings) {
      let sumY = 0;
      for (let j = 0; j < ring.count; j += 1) {
        sumY += solved.positions[(ring.nodeStart + j) * 3 + 1];
      }
      const avgY = sumY / ring.count;
      const d = Math.abs(avgY - targetY);
      if (d < bestRingDist) {
        bestRingDist = d;
        bestRing = ring;
      }
    }

    // Find closest vertex on ring by horizontal angle
    let bestNode = bestRing.nodeStart;
    let bestScore = -Infinity;
    for (let j = 0; j < bestRing.count; j += 1) {
      const idx = bestRing.nodeStart + j;
      const dx = solved.positions[idx * 3] - solved.centroidX;
      const dz = solved.positions[idx * 3 + 2] - solved.centroidZ;
      const r = Math.hypot(dx, dz);
      if (r < 1e-4) continue;
      const dot = (dx * tx + dz * tz) / r;
      if (dot > bestScore) {
        bestScore = dot;
        bestNode = idx;
      }
    }

    const pos = new THREE.Vector3(
      solved.positions[bestNode * 3],
      solved.positions[bestNode * 3 + 1],
      solved.positions[bestNode * 3 + 2]
    );
    const norm = new THREE.Vector3(
      solved.normals[bestNode * 3],
      solved.normals[bestNode * 3 + 1],
      solved.normals[bestNode * 3 + 2]
    );
    if (norm.lengthSq() < 1e-5) {
      norm.set(tx, 0, tz);
    }
    norm.normalize();
    return { pos, norm };
  }

  private sampleHorizontalParentSurface(
    solved: SolvedPiece,
    conn: ResolvedPieceConnection,
    side: -1 | 0 | 1
  ): { pos: THREE.Vector3; norm: THREE.Vector3; minZ: number; maxZ: number } {
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < solved.nodeCount; i += 1) {
      const pz = solved.positions[i * 3 + 2];
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    if (!Number.isFinite(minZ) || !Number.isFinite(maxZ)) {
      return {
        pos: new THREE.Vector3(side * 1.0, solved.height * 0.5, 0),
        norm: new THREE.Vector3(side, 0, side === 0 ? (conn.zone === 'atras' ? -1 : 1) : 0).normalize(),
        minZ: -1,
        maxZ: 1,
      };
    }
    const lenZ = Math.max(0.2, maxZ - minZ);
    let targetZ = minZ + lenZ * 0.5;
    if (conn.attachRowRange && solved.rings.length > 0 && solved.ringAvgZ.length > 0) {
      const midR = (conn.attachRowRange[0] + conn.attachRowRange[1]) * 0.5;
      let bestIdx = 0;
      let bestDiff = Infinity;
      for (let i = 0; i < solved.rings.length; i += 1) {
        const d = Math.abs(solved.rings[i].round.roundNumber - midR);
        if (d < bestDiff) {
          bestDiff = d;
          bestIdx = i;
        }
      }
      targetZ = solved.ringAvgZ[bestIdx] ?? targetZ;
    } else if (conn.zone === 'frente' || conn.zone === 'frente-izq' || conn.zone === 'frente-der') {
      targetZ = maxZ - lenZ * 0.14;
    } else if (conn.zone === 'atras') {
      targetZ = minZ + lenZ * 0.10;
    }

    const latR = Math.max(0.4, solved.lateralRadius || solved.height * 0.5);
    const targetX = side !== 0 ? solved.centroidX + side * latR * 0.95 : solved.centroidX;
    const targetY =
      side !== 0
        ? solved.height *
          (conn.role === 'ear' ? 0.74 : Math.max(0.25, Math.min(0.85, conn.heightRatio)))
        : solved.height * Math.max(0.3, Math.min(0.85, conn.heightRatio));

    let bestNode = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < solved.nodeCount; i += 1) {
      const px = solved.positions[i * 3];
      const py = solved.positions[i * 3 + 1];
      const pz = solved.positions[i * 3 + 2];
      if (side !== 0 && (px - solved.centroidX) * side < -0.05) continue;
      const dx = px - targetX;
      const dy = py - targetY;
      const dz = pz - targetZ;
      const d2 = dx * dx + dy * dy + dz * dz * 1.6;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestNode = i;
      }
    }

    const pos = new THREE.Vector3(
      solved.positions[bestNode * 3],
      solved.positions[bestNode * 3 + 1],
      solved.positions[bestNode * 3 + 2]
    );
    const norm = new THREE.Vector3(
      solved.normals[bestNode * 3],
      solved.normals[bestNode * 3 + 1],
      solved.normals[bestNode * 3 + 2]
    );
    if (norm.lengthSq() < 1e-5) {
      norm.set(
        pos.x - solved.centroidX,
        pos.y - solved.height * 0.5,
        pos.z - solved.centroidZ
      );
    }
    norm.normalize();
    return { pos, norm, minZ, maxZ };
  }

  private addSafetyEyes(
    headMatrix: THREE.Matrix4,
    solvedHead: SolvedPiece,
    headVisibleRounds: number,
    headTotalRounds: number,
    eyeStyle: EyeStyle = 'realista',
    region?: { startY: number; endY: number; maxRadius: number } | null,
    eyeRowRange?: [number, number] | null,
    eyebrowColorHex?: string | null,
    eyeStitchSeparation?: number | null,
    eyebrowRowRange?: [number, number] | null,
    eyebrowWidthStitches?: number | null
  ) {
    if (
      headTotalRounds === 0 ||
      headVisibleRounds < Math.max(2, Math.floor(headTotalRounds * 0.45))
    ) {
      return;
    }

    const isHorizontal = solvedHead.orientation === 'horizontal';
    const baseY = region ? region.startY : 0;
    const regionH = region ? Math.max(0.5, region.endY - region.startY) : solvedHead.height;
    const regionR = region ? Math.max(0.4, region.maxRadius) : solvedHead.maxRadius;
    const headLatR = isHorizontal
      ? Math.max(0.5, solvedHead.lateralRadius || solvedHead.height * 0.5)
      : regionR;

    const isRealistic = eyeStyle === 'realista';
    const eyeRadius = isRealistic
      ? Math.max(0.18, headLatR * 0.132)
      : Math.max(0.22, headLatR * 0.175);

    const eyeGeo = new THREE.SphereGeometry(eyeRadius, 24, 20);
    const socketGeo = new THREE.TorusGeometry(eyeRadius * 1.02, eyeRadius * 0.1, 8, 22);
    const catchBigGeo = new THREE.SphereGeometry(
      eyeRadius * (isRealistic ? 0.18 : 0.24),
      10,
      10
    );
    const catchSmallGeo = new THREE.SphereGeometry(
      eyeRadius * (isRealistic ? 0.075 : 0.105),
      8,
      8
    );
    const whiteArcGeo = new THREE.TorusGeometry(
      eyeRadius * 0.99,
      eyeRadius * 0.12,
      8,
      20,
      Math.PI * 0.85
    );
    const lashGeo = new THREE.TorusGeometry(
      eyeRadius * 1.05,
      eyeRadius * 0.08,
      8,
      18,
      Math.PI * 0.72
    );

    let eyeY = baseY + regionH * (isRealistic ? 0.5 : 0.49);
    const eyeSpreadX = regionR * (isRealistic ? 0.44 : 0.46);

    if (!isHorizontal && eyeRowRange && solvedHead.ringAvgY.length > 0) {
      const i1 = Math.max(0, Math.min(solvedHead.ringAvgY.length - 1, eyeRowRange[0] - 1));
      const i2 = Math.max(0, Math.min(solvedHead.ringAvgY.length - 1, eyeRowRange[1] - 1));
      const rawRowY = (solvedHead.ringAvgY[i1] + solvedHead.ringAvgY[i2]) * 0.5;
      eyeY = Math.max(baseY + regionH * 0.22, Math.min(baseY + regionH * 0.82, rawRowY));
    }

    const findClosestRingIdx = (targetY: number) => {
      let bestIdx = 0;
      let bestDiff = Infinity;
      for (let i = 0; i < solvedHead.ringAvgY.length; i += 1) {
        const d = Math.abs(solvedHead.ringAvgY[i] - targetY);
        if (d < bestDiff) {
          bestDiff = d;
          bestIdx = i;
        }
      }
      return bestIdx;
    };

    const group = new THREE.Group();
    for (const side of [-1, 1] as const) {
      let anchorPos: THREE.Vector3;
      let anchorNorm: THREE.Vector3;

      if (isHorizontal) {
        // Sample skull node on forward-facing brow slope strictly around eyeRowRange rings
        const ringCount = solvedHead.rings.length;
        const targetRingIdx =
          ringCount >= 3
            ? Math.max(
                1,
                Math.min(
                  ringCount - 2,
                  eyeRowRange
                    ? Math.round((eyeRowRange[0] + eyeRowRange[1]) * 0.5) - 1
                    : Math.round(ringCount * 0.42)
                )
              )
            : 0;
        const refRing = solvedHead.rings[targetRingIdx];
        let rMinY = Infinity;
        let rMaxY = -Infinity;
        let rHalfW = 0.25;
        if (refRing) {
          for (let j = 0; j < refRing.count; j += 1) {
            const idx = refRing.nodeStart + j;
            const px = solvedHead.positions[idx * 3];
            const py = solvedHead.positions[idx * 3 + 1];
            if (py < rMinY) rMinY = py;
            if (py > rMaxY) rMaxY = py;
            const ax = Math.abs(px - solvedHead.centroidX);
            if (ax > rHalfW) rHalfW = ax;
          }
        } else {
          rMinY = 0;
          rMaxY = solvedHead.height;
          rHalfW = headLatR;
        }
        const midY = (rMinY + rMaxY) * 0.5;
        const halfH = Math.max(0.25, (rMaxY - rMinY) * 0.5);
        const refCount = Math.max(6, refRing?.count ?? 12);
        const sepFrac =
          eyeStitchSeparation != null && eyeStitchSeparation > 0
            ? Math.min(
                0.92,
                Math.max(
                  0.32,
                  Math.sin(Math.min(1.15, ((eyeStitchSeparation * 0.5) / refCount) * Math.PI * 2))
                )
              )
            : 0.68;
        const targetX = solvedHead.centroidX + side * rHalfW * sepFrac;
        const upperMinY = midY + halfH * 0.25;
        const targetZ = solvedHead.ringAvgZ[targetRingIdx] ?? solvedHead.centroidZ;

        const rStart = Math.max(0, targetRingIdx - 1);
        const rEnd = Math.min(ringCount - 1, targetRingIdx + 1);
        let bestIdx = refRing ? refRing.nodeStart : 0;
        let bestDistSq = Infinity;
        for (let rIdx = rStart; rIdx <= rEnd; rIdx += 1) {
          const rr = solvedHead.rings[rIdx];
          for (let j = 0; j < rr.count; j += 1) {
            const idx = rr.nodeStart + j;
            const px = solvedHead.positions[idx * 3];
            const py = solvedHead.positions[idx * 3 + 1];
            const pz = solvedHead.positions[idx * 3 + 2];
            if ((px - solvedHead.centroidX) * side < 0 || py < upperMinY) continue;
            const dx = px - targetX;
            const dz = pz - targetZ;
            const d2 = dx * dx + dz * dz;
            if (d2 < bestDistSq) {
              bestDistSq = d2;
              bestIdx = idx;
            }
          }
        }
        anchorPos = new THREE.Vector3(
          solvedHead.positions[bestIdx * 3],
          solvedHead.positions[bestIdx * 3 + 1],
          solvedHead.positions[bestIdx * 3 + 2]
        );
        anchorNorm = new THREE.Vector3(
          solvedHead.normals[bestIdx * 3],
          solvedHead.normals[bestIdx * 3 + 1],
          solvedHead.normals[bestIdx * 3 + 2]
        )
          .lerp(new THREE.Vector3(side * 0.26, 0.14, 0.95), 0.72)
          .normalize();
      } else {
        let targetAz = Math.asin(Math.min(0.82, eyeSpreadX / Math.max(0.5, regionR)));
        if (eyeStitchSeparation != null && eyeStitchSeparation > 0 && solvedHead.rings.length > 0) {
          const refIdx = findClosestRingIdx(eyeY);
          const refCount = Math.max(6, solvedHead.rings[refIdx]?.count ?? 12);
          targetAz = Math.min(1.05, Math.max(0.18, ((eyeStitchSeparation * 0.5) / refCount) * Math.PI * 2));
        }
        const anchor = this.sampleParentSurface(solvedHead, eyeY, side * targetAz);
        anchorPos = anchor.pos;
        anchorNorm = anchor.norm;

        if (eyebrowColorHex) {
          const outDist = Math.max(0.032, eyeRadius * 0.14);
          let browY = eyeY + eyeRadius * 1.98;
          if (eyebrowRowRange && solvedHead.ringAvgY.length > 0) {
            const b1 = Math.max(0, Math.min(solvedHead.ringAvgY.length - 1, eyebrowRowRange[0] - 1));
            const b2 = Math.max(0, Math.min(solvedHead.ringAvgY.length - 1, eyebrowRowRange[1] - 1));
            browY = Math.max(
              baseY + regionH * 0.25,
              Math.min(baseY + regionH * 0.94, (solvedHead.ringAvgY[b1] + solvedHead.ringAvgY[b2]) * 0.5)
            );
          }
          let browHalfAz = 0.16;
          if (eyebrowWidthStitches != null && eyebrowWidthStitches > 0 && solvedHead.rings.length > 0) {
            const bRefIdx = findClosestRingIdx(browY);
            const bRefCount = Math.max(6, solvedHead.rings[bRefIdx]?.count ?? 12);
            browHalfAz = Math.min(
              0.45,
              Math.max(0.08, ((eyebrowWidthStitches * 0.5) / bRefCount) * Math.PI * 2)
            );
          }
          const sIn = this.sampleParentSurface(
            solvedHead,
            browY,
            side * (targetAz - browHalfAz)
          );
          const sMid = this.sampleParentSurface(
            solvedHead,
            browY + eyeRadius * 0.27,
            side * (targetAz + 0.01)
          );
          const sOut = this.sampleParentSurface(
            solvedHead,
            browY - eyeRadius * 0.06,
            side * (targetAz + browHalfAz)
          );
          const pIn = sIn.pos.clone().addScaledVector(sIn.norm, outDist);
          const pMid = sMid.pos.clone().addScaledVector(sMid.norm, outDist);
          const pOut = sOut.pos.clone().addScaledVector(sOut.norm, outDist);
          // Apply gentle explicit brow arch independent of discrete ring spacing
          const baseBrowY = (pIn.y + pOut.y) * 0.5;
          pIn.y = baseBrowY - eyeRadius * 0.04;
          pOut.y = baseBrowY - eyeRadius * 0.1;
          pMid.y = Math.max(pMid.y, baseBrowY + eyeRadius * 0.28);

          const browR = Math.max(0.026, eyeRadius * 0.13);
          const browMat = new THREE.MeshStandardMaterial({
            color: new THREE.Color(eyebrowColorHex),
            roughness: 0.9,
          });
          const browCurve = new THREE.CatmullRomCurve3([pIn, pMid, pOut]);
          const browMesh = new THREE.Mesh(
            new THREE.TubeGeometry(browCurve, 14, browR, 8, false),
            browMat
          );
          browMesh.castShadow = true;
          group.add(browMesh);

          const browCapGeo = new THREE.SphereGeometry(browR, 8, 8);
          for (const endPt of [pIn, pOut]) {
            const cap = new THREE.Mesh(browCapGeo, browMat);
            cap.position.copy(endPt);
            group.add(cap);
          }
        }
      }

      const eyeGroup = new THREE.Group();
      const eyeOffset = isHorizontal ? -eyeRadius * 0.22 : eyeRadius * (isRealistic ? 0.14 : 0.24);
      eyeGroup.position.copy(anchorPos).addScaledVector(anchorNorm, eyeOffset);
      const q = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 0, 1),
        anchorNorm
      );
      eyeGroup.quaternion.copy(q);

      const eye = new THREE.Mesh(eyeGeo, this.eyeMaterial);
      if (isRealistic) {
        eye.scale.set(1, 1, 0.72);
      } else {
        eye.scale.set(1, 1.05, 0.82);
      }
      eye.castShadow = true;
      eyeGroup.add(eye);

      if (isRealistic) {
        const socket = new THREE.Mesh(socketGeo, this.eyeSocketMaterial);
        socket.position.set(0, 0, -eyeRadius * 0.04);
        eyeGroup.add(socket);

        const catchBig = new THREE.Mesh(catchBigGeo, this.catchlightMaterial);
        catchBig.position.set(eyeRadius * 0.27, eyeRadius * 0.31, eyeRadius * 0.67);
        eyeGroup.add(catchBig);

        const catchSmall = new THREE.Mesh(catchSmallGeo, this.catchlightMaterial);
        catchSmall.position.set(-eyeRadius * 0.22, -eyeRadius * 0.2, eyeRadius * 0.67);
        eyeGroup.add(catchSmall);
      } else {
        const whiteArc = new THREE.Mesh(whiteArcGeo, this.eyeWhiteMaterial);
        whiteArc.position.set(side * eyeRadius * 0.04, -eyeRadius * 0.02, eyeRadius * 0.26);
        whiteArc.rotation.z = side === 1 ? -Math.PI * 0.62 : Math.PI * 0.78;
        eyeGroup.add(whiteArc);

        const lash = new THREE.Mesh(lashGeo, this.eyeLashMaterial);
        lash.position.set(side * eyeRadius * 0.04, eyeRadius * 0.08, eyeRadius * 0.32);
        lash.rotation.z = side === 1 ? Math.PI * 0.08 : Math.PI * 0.22;
        eyeGroup.add(lash);

        const catchBig = new THREE.Mesh(catchBigGeo, this.catchlightMaterial);
        catchBig.position.set(eyeRadius * 0.26 * side, eyeRadius * 0.32, eyeRadius * 0.76);
        eyeGroup.add(catchBig);

        const catchSmall = new THREE.Mesh(catchSmallGeo, this.catchlightMaterial);
        catchSmall.position.set(-eyeRadius * 0.21 * side, -eyeRadius * 0.24, eyeRadius * 0.76);
        eyeGroup.add(catchSmall);
      }

      group.add(eyeGroup);
    }

    group.applyMatrix4(headMatrix);
    this.contentGroup.add(group);
  }

  private addSafetyNose(
    headMatrix: THREE.Matrix4,
    solvedHead: SolvedPiece,
    piece: ParsedPiece,
    visibleRounds: number
  ) {
    if (visibleRounds < Math.max(2, Math.floor(piece.rounds.length * 0.35))) return;
    const isHorizontal = solvedHead.orientation === 'horizontal';
    if (!piece.noseRowRange && !piece.noseColorHex && !isHorizontal) return;

    const headLatR = isHorizontal
      ? Math.max(0.5, solvedHead.lateralRadius || solvedHead.height * 0.5)
      : solvedHead.maxRadius;
    const rScale = Math.max(0.2, headLatR * 0.16);
    let anchorPos: THREE.Vector3;
    let anchorNorm: THREE.Vector3;

    if (isHorizontal) {
      const ringCount = solvedHead.rings.length;
      const targetRingIdx =
        ringCount >= 3
          ? Math.max(
              0,
              Math.min(
                ringCount - 2,
                piece.noseRowRange
                  ? Math.round((piece.noseRowRange[0] + piece.noseRowRange[1]) * 0.5) - 1
                  : Math.min(2, ringCount - 1)
              )
            )
          : 0;
      const snoutRing = solvedHead.rings[targetRingIdx];
      let sMinY = Infinity;
      let sMaxY = -Infinity;
      if (snoutRing) {
        for (let j = 0; j < snoutRing.count; j += 1) {
          const py = solvedHead.positions[(snoutRing.nodeStart + j) * 3 + 1];
          if (py < sMinY) sMinY = py;
          if (py > sMaxY) sMaxY = py;
        }
      } else {
        sMinY = 0;
        sMaxY = solvedHead.height;
      }
      const snoutMidY = (sMinY + sMaxY) * 0.5;
      const snoutHalfH = Math.max(0.2, (sMaxY - sMinY) * 0.5);
      const targetY = snoutMidY + snoutHalfH * 0.18;

      // Pick frontmost midline node near snout tip height
      let bestIdx = 0;
      let bestScore = -Infinity;
      for (let i = 0; i < solvedHead.nodeCount; i += 1) {
        const px = solvedHead.positions[i * 3] - solvedHead.centroidX;
        const py = solvedHead.positions[i * 3 + 1];
        const pz = solvedHead.positions[i * 3 + 2];
        const score = pz - Math.abs(px) * 1.6 - Math.abs(py - targetY) * 1.1;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
      anchorPos = new THREE.Vector3(
        solvedHead.centroidX + (solvedHead.positions[bestIdx * 3] - solvedHead.centroidX) * 0.18,
        solvedHead.positions[bestIdx * 3 + 1],
        solvedHead.positions[bestIdx * 3 + 2]
      );
      anchorNorm = new THREE.Vector3(0, 0.08, 0.997).normalize();
    } else {
      let noseY = solvedHead.height * 0.42;
      if (piece.noseRowRange && solvedHead.ringAvgY.length > 0) {
        const i1 = Math.max(0, Math.min(solvedHead.ringAvgY.length - 1, piece.noseRowRange[0] - 1));
        const i2 = Math.max(0, Math.min(solvedHead.ringAvgY.length - 1, piece.noseRowRange[1] - 1));
        noseY = (solvedHead.ringAvgY[i1] + solvedHead.ringAvgY[i2]) * 0.5;
      }
      const s = this.sampleParentSurface(solvedHead, noseY, 0);
      anchorPos = s.pos;
      anchorNorm = s.norm;
    }

    const noseGroup = new THREE.Group();
    noseGroup.position.copy(anchorPos).addScaledVector(anchorNorm, rScale * 0.08);
    noseGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), anchorNorm);

    const noseColor = new THREE.Color(piece.noseColorHex ?? '#3A2318');
    const noseMat = new THREE.MeshPhysicalMaterial({
      color: noseColor,
      roughness: 0.32,
      metalness: 0.04,
      clearcoat: 0.48,
      clearcoatRoughness: 0.28,
    });
    const noseGeo = new THREE.SphereGeometry(rScale, 20, 16);
    const noseMesh = new THREE.Mesh(noseGeo, noseMat);
    let noseScaleX = 1.42;
    if (piece.noseWidthStitches != null && piece.noseWidthStitches > 0) {
      const targetHalfW =
        STITCH_STYLE_PARAMS[this.currentStyle].stitchWidth * piece.noseWidthStitches * 0.5;
      noseScaleX = Math.max(0.85, Math.min(2.6, targetHalfW / Math.max(0.08, rScale)));
    }
    noseMesh.scale.set(noseScaleX, 0.88, 0.64);
    noseMesh.castShadow = true;
    noseGroup.add(noseMesh);

    // 2 tiny recessed nostrils for realistic sculpted safety-nose silhouette
    const nostrilMat = new THREE.MeshStandardMaterial({
      color: noseColor.clone().multiplyScalar(0.32),
      roughness: 0.85,
    });
    const nostrilGeo = new THREE.SphereGeometry(rScale * 0.14, 8, 8);
    for (const side of [-1, 1] as const) {
      const nostril = new THREE.Mesh(nostrilGeo, nostrilMat);
      nostril.position.set(side * rScale * 0.42, -rScale * 0.06, rScale * 0.58);
      nostril.scale.set(0.85, 1.15, 0.45);
      noseGroup.add(nostril);
    }

    // Subtle dark embroidered vertical philtrum line extending down from below the nose
    const philtrumMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#231610'),
      roughness: 0.92,
    });
    const philtrumLen = rScale * 0.78;
    const philtrumGeo = new THREE.CylinderGeometry(0.024, 0.024, philtrumLen, 6);
    const philtrum = new THREE.Mesh(philtrumGeo, philtrumMat);
    philtrum.position.set(0, -rScale * 0.84 - philtrumLen * 0.28, rScale * 0.14);
    philtrum.rotation.x = 0.26;
    noseGroup.add(philtrum);

    const shineGeo = new THREE.SphereGeometry(rScale * 0.15, 8, 8);
    const shine = new THREE.Mesh(shineGeo, this.catchlightMaterial);
    shine.position.set(rScale * 0.28, rScale * 0.26, rScale * 0.58);
    noseGroup.add(shine);

    noseGroup.applyMatrix4(headMatrix);
    this.contentGroup.add(noseGroup);
  }

  private addSnoutDetails(
    snoutMatrix: THREE.Matrix4,
    solvedSnout: SolvedPiece,
    piece: ParsedPiece,
    outDir: THREE.Vector3,
    visibleRounds: number
  ) {
    if (visibleRounds < Math.max(1, Math.floor(piece.rounds.length * 0.4))) return;

    const tipWorld = new THREE.Vector3(
      solvedSnout.centroidX,
      0,
      solvedSnout.centroidZ
    ).applyMatrix4(snoutMatrix);

    const fwd = outDir.clone().normalize();
    const up = new THREE.Vector3(0, 1, 0).addScaledVector(fwd, -fwd.y);
    if (up.lengthSq() < 1e-4) {
      up.set(0, 0, 1);
    } else {
      up.normalize();
    }
    const right = new THREE.Vector3().crossVectors(up, fwd).normalize();
    const snoutR = Math.max(0.32, solvedSnout.maxRadius);

    if (piece.noseColorHex || piece.noseRowRange) {
      const noseR = Math.max(0.16, snoutR * 0.31);
      const noseColor = new THREE.Color(piece.noseColorHex ?? '#1A1A1D');
      const noseMat = new THREE.MeshPhysicalMaterial({
        color: noseColor,
        roughness: 0.48,
        metalness: 0.02,
        clearcoat: 0.28,
        clearcoatRoughness: 0.45,
      });
      const noseGeo = new THREE.SphereGeometry(noseR, 20, 16);
      const noseMesh = new THREE.Mesh(noseGeo, noseMat);
      let snoutNoseScaleX = 1.42;
      if (piece.noseWidthStitches != null && piece.noseWidthStitches > 0) {
        const targetHalfW =
          STITCH_STYLE_PARAMS[this.currentStyle].stitchWidth * piece.noseWidthStitches * 0.5;
        snoutNoseScaleX = Math.max(0.85, Math.min(2.4, targetHalfW / Math.max(0.08, noseR)));
      }
      noseMesh.scale.set(snoutNoseScaleX, 0.94, 0.62);
      noseMesh.castShadow = true;

      const noseGroup = new THREE.Group();
      noseGroup.position
        .copy(tipWorld)
        .addScaledVector(up, snoutR * 0.24)
        .addScaledVector(fwd, noseR * 0.28);
      const lookDir = fwd.clone().addScaledVector(up, 0.14).normalize();
      noseGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), lookDir);
      noseGroup.add(noseMesh);

      const shineGeo = new THREE.SphereGeometry(noseR * 0.14, 8, 8);
      const shine = new THREE.Mesh(shineGeo, this.catchlightMaterial);
      shine.position.set(noseR * 0.26, noseR * 0.24, noseR * 0.56);
      noseGroup.add(shine);

      this.contentGroup.add(noseGroup);
    }

    if (piece.mouthColorHex) {
      const mouthR = Math.max(0.022, snoutR * 0.036);
      const mouthMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(piece.mouthColorHex),
        roughness: 0.88,
      });
      const mL = tipWorld
        .clone()
        .addScaledVector(up, -snoutR * 0.14)
        .addScaledVector(right, -snoutR * 0.22);
      const mC = tipWorld
        .clone()
        .addScaledVector(up, -snoutR * 0.24)
        .addScaledVector(fwd, snoutR * 0.045);
      const mR = tipWorld
        .clone()
        .addScaledVector(up, -snoutR * 0.14)
        .addScaledVector(right, snoutR * 0.22);
      const curve = new THREE.CatmullRomCurve3([mL, mC, mR]);
      const mouthMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, mouthR, 8, false), mouthMat);
      mouthMesh.castShadow = true;
      this.contentGroup.add(mouthMesh);

      const capGeo = new THREE.SphereGeometry(mouthR, 8, 8);
      for (const endPt of [mL, mR]) {
        const cap = new THREE.Mesh(capGeo, mouthMat);
        cap.position.copy(endPt);
        this.contentGroup.add(cap);
      }
    }
  }

  private addHeadMouth(
    headMatrix: THREE.Matrix4,
    solvedHead: SolvedPiece,
    piece: ParsedPiece,
    visibleRounds: number,
    region?: { startY: number; endY: number; maxRadius: number } | null
  ) {
    if (!piece.mouthColorHex || solvedHead.orientation === 'horizontal') return;
    if (visibleRounds < Math.max(2, Math.floor(piece.rounds.length * 0.45))) return;

    const baseY = region ? region.startY : 0;
    const regionH = region ? Math.max(0.5, region.endY - region.startY) : solvedHead.height;
    const regionR = region ? Math.max(0.4, region.maxRadius) : solvedHead.maxRadius;
    const eyeRadius = Math.max(0.18, regionR * 0.132);
    let eyeY = baseY + regionH * 0.5;
    if (piece.eyeRowRange && solvedHead.ringAvgY.length > 0) {
      const i1 = Math.max(0, Math.min(solvedHead.ringAvgY.length - 1, piece.eyeRowRange[0] - 1));
      const i2 = Math.max(0, Math.min(solvedHead.ringAvgY.length - 1, piece.eyeRowRange[1] - 1));
      const rawRowY = (solvedHead.ringAvgY[i1] + solvedHead.ringAvgY[i2]) * 0.5;
      eyeY = Math.max(baseY + regionH * 0.22, Math.min(baseY + regionH * 0.82, rawRowY));
    }

    let mouthY = Math.max(baseY + regionH * 0.14, eyeY - eyeRadius * 2.1);
    if (piece.mouthRowRange && solvedHead.ringAvgY.length > 0) {
      const m1 = Math.max(0, Math.min(solvedHead.ringAvgY.length - 1, piece.mouthRowRange[0] - 1));
      const m2 = Math.max(0, Math.min(solvedHead.ringAvgY.length - 1, piece.mouthRowRange[1] - 1));
      const rawMouthY = (solvedHead.ringAvgY[m1] + solvedHead.ringAvgY[m2]) * 0.5;
      mouthY = Math.max(baseY + regionH * 0.08, Math.min(baseY + regionH * 0.72, rawMouthY));
    }
    let mouthHalfAz = 0.14;
    if (piece.mouthWidthStitches != null && piece.mouthWidthStitches > 0 && solvedHead.rings.length > 0) {
      let mIdx = 0;
      let mDiff = Infinity;
      for (let i = 0; i < solvedHead.ringAvgY.length; i += 1) {
        const d = Math.abs(solvedHead.ringAvgY[i] - mouthY);
        if (d < mDiff) {
          mDiff = d;
          mIdx = i;
        }
      }
      const mRingCount = Math.max(6, solvedHead.rings[mIdx]?.count ?? 12);
      mouthHalfAz = Math.min(
        0.75,
        Math.max(0.10, ((piece.mouthWidthStitches * 0.5) / mRingCount) * Math.PI * 2)
      );
    }
    const outDist = Math.max(0.06, eyeRadius * 0.26);
    const smileLift = Math.max(eyeRadius * 0.48, mouthHalfAz * regionR * 0.30);
    const mouthPts: THREE.Vector3[] = [];
    for (const t of [-1, -0.5, 0, 0.5, 1]) {
      const yT = mouthY + smileLift * (t * t - 0.35);
      const sT = this.sampleParentSurface(solvedHead, yT, t * mouthHalfAz);
      mouthPts.push(sT.pos.clone().addScaledVector(sT.norm, outDist));
    }

    const group = new THREE.Group();
    const mouthR = Math.max(0.026, eyeRadius * 0.15);
    const mouthMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(piece.mouthColorHex),
      roughness: 0.88,
    });
    const curve = new THREE.CatmullRomCurve3(mouthPts);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 18, mouthR, 8, false), mouthMat));
    const capGeo = new THREE.SphereGeometry(mouthR, 8, 8);
    for (const endPt of [mouthPts[0], mouthPts[mouthPts.length - 1]]) {
      const cap = new THREE.Mesh(capGeo, mouthMat);
      cap.position.copy(endPt);
      group.add(cap);
    }
    group.applyMatrix4(headMatrix);
    this.contentGroup.add(group);
  }

  private addFloralCrown(
    piece: ParsedPiece,
    visibleCount: number,
    parentFull: SolvedPiece,
    parentMatrix: THREE.Matrix4,
    conn: ResolvedPieceConnection,
    renderMode: RenderMode,
    layerIndex: number,
    puffScale: number
  ) {
    if (visibleCount <= 0 || piece.rounds.length === 0) return;

    const qty = Math.max(6, Math.min(36, piece.quantity > 1 ? piece.quantity : 12));
    const mat =
      renderMode === 'fabric'
        ? this.fabricMaterial
        : renderMode === 'connections'
          ? this.xrayMaterial
          : this.ghostMaterial;
    const baseHex = piece.rounds[0]?.colorHex ?? '#F9CE3B';
    const baseColor = new THREE.Color(baseHex);
    const shadeColor = baseColor.clone().multiplyScalar(0.84);
    const tipColor = baseColor.clone().multiplyScalar(1.06);

    // Derive petal length/width generically from the round's stitch count (e.g. 15 vs 19)
    const stCount = Math.max(
      7,
      piece.rounds[piece.rounds.length - 1]?.producedCount ?? 15
    );
    const basePetalLen = Math.min(
      parentFull.maxRadius * 1.15,
      Math.max(parentFull.maxRadius * 0.48, 0.8 + stCount * 0.095 + layerIndex * 0.42)
    );
    const basePetalW = Math.max(0.45, basePetalLen * 0.38);
    const innerR = Math.max(0.65, parentFull.maxRadius * (0.76 + layerIndex * 0.06));
    const centerY = conn.heightRatio * parentFull.height;
    const centerZ = parentFull.centroidZ - (0.35 + layerIndex * 0.38);
    const halfT = 0.095 * (0.85 + 0.15 * puffScale);

    const posArr: number[] = [];
    const normArr: number[] = [];
    const uvArr: number[] = [];
    const colArr: number[] = [];
    const idxArr: number[] = [];
    const tmpColor = new THREE.Color();

    const pushV = (p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, c: THREE.Color) => {
      const idx = posArr.length / 3;
      posArr.push(p.x, p.y, p.z);
      normArr.push(n.x, n.y, n.z);
      uvArr.push(u, v);
      colArr.push(c.r, c.g, c.b);
      return idx;
    };

    const segs = 4;
    const angleOffset = layerIndex * (Math.PI / qty);

    for (let q = 0; q < qty; q += 1) {
      const ang = (q / qty) * Math.PI * 2 + angleOffset;
      const dir = new THREE.Vector3(Math.cos(ang), Math.sin(ang), 0);
      const perp = new THREE.Vector3(-Math.sin(ang), Math.cos(ang), 0);
      const cupBack = -0.14 - layerIndex * 0.14;

      const emitFace = (signZ: 1 | -1) => {
        const ringsIdx: number[][] = [];
        const faceN = new THREE.Vector3(0, 0, signZ);
        for (let s = 0; s <= segs; s += 1) {
          const t = s / segs;
          const dist = innerR + t * basePetalLen;
          // Almond/picot petal profile tapering sharply to tip at t = 1
          const wProfile =
            t < 0.25
              ? 0.55 + (t / 0.25) * 0.45
              : Math.max(0.06, Math.sin(Math.PI * (0.15 + 0.85 * (1 - t))) * 1.05);
          const halfW = basePetalW * 0.5 * wProfile;
          const zCurve = centerZ + t * t * cupBack + signZ * halfT * (1 - t * 0.55);
          const ridge = signZ * (0.045 * puffScale) * (1 - t * 0.5);

          tmpColor.copy(shadeColor).lerp(tipColor, t);
          const cP = new THREE.Vector3(
            parentFull.centroidX + dir.x * dist,
            centerY + dir.y * dist,
            zCurve + ridge
          );
          const lP = cP.clone().addScaledVector(perp, -halfW).add(new THREE.Vector3(0, 0, -ridge));
          const rP = cP.clone().addScaledVector(perp, halfW).add(new THREE.Vector3(0, 0, -ridge));
          const [u0, v0] = mapAtlasUV(1, 0.1, t);
          const [uM, vM] = mapAtlasUV(1, 0.5, t);
          const [u1, v1] = mapAtlasUV(1, 0.9, t);

          const il = pushV(lP, faceN, u0, v0, tmpColor);
          const im = pushV(cP, faceN, uM, vM, tmpColor.clone().multiplyScalar(1.04));
          const ir = pushV(rP, faceN, u1, v1, tmpColor);
          ringsIdx.push([il, im, ir]);
        }

        for (let s = 0; s < segs; s += 1) {
          const a = ringsIdx[s];
          const b = ringsIdx[s + 1];
          if (signZ === 1) {
            idxArr.push(a[0], a[1], b[1], a[0], b[1], b[0]);
            idxArr.push(a[1], a[2], b[2], a[1], b[2], b[1]);
          } else {
            idxArr.push(a[0], b[1], a[1], a[0], b[0], b[1]);
            idxArr.push(a[1], b[2], a[2], a[1], b[1], b[2]);
          }
        }
      };

      emitFace(1);
      emitFace(-1);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
    geo.setIndex(idxArr);
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, mat);
    if (renderMode === 'fabric') {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
    mesh.applyMatrix4(parentMatrix);
    this.contentGroup.add(mesh);
    return mesh;
  }

  private addHairWig(
    piece: ParsedPiece,
    visibleCount: number,
    parentFull: SolvedPiece,
    parentMatrix: THREE.Matrix4,
    renderMode: RenderMode
  ) {
    if (visibleCount <= 0 || piece.rounds.length === 0) return;

    const mat =
      renderMode === 'fabric'
        ? this.fabricMaterial
        : renderMode === 'connections'
          ? this.xrayMaterial
          : this.ghostMaterial;
    const baseHex = piece.rounds[0]?.colorHex ?? '#F5F2EE';
    const baseColor = new THREE.Color(baseHex);
    const group = new THREE.Group();

    const headR = Math.max(0.8, parentFull.maxRadius);
    const headH = Math.max(1.2, parentFull.height);
    const cx = parentFull.centroidX;
    const cz = parentFull.centroidZ;
    const tmp = new THREE.Color();

    const smoothStep = (t: number) => {
      const c = Math.max(0, Math.min(1, t));
      return c * c * (3 - 2 * c);
    };

    // Smooth hairline fraction around skull (high forehead in front to keep eyebrows exposed, low nape at back)
    const minYFracAt = (az: number) => {
      const a = Math.abs(az);
      if (a <= 0.78) return 0.81;
      if (a < 1.75) return 0.81 + (0.26 - 0.81) * smoothStep((a - 0.78) / (1.75 - 0.78));
      if (a < 2.2) return 0.26 + (0.15 - 0.26) * smoothStep((a - 1.75) / (2.2 - 1.75));
      return 0.15;
    };

    // 1. Surface-conforming outer crocheted hair cap (tight against skull so strands never clip through)
    const latSteps = 14;
    const lonSteps = 28;
    const capPos: number[] = [];
    const capUv: number[] = [];
    const capCol: number[] = [];
    const capIdx: number[] = [];

    for (let il = 0; il <= latSteps; il += 1) {
      const vFrac = il / latSteps;
      for (let io = 0; io <= lonSteps; io += 1) {
        const uFrac = io / lonSteps;
        const az = -Math.PI + uFrac * Math.PI * 2;
        const baseYFrac = minYFracAt(az);
        const yFrac = baseYFrac + (0.995 - baseYFrac) * vFrac;
        const outOffset = 0.13 + 0.035 * Math.sin(vFrac * Math.PI);

        let pt: THREE.Vector3;
        if (il === latSteps) {
          pt = new THREE.Vector3(cx, headH + 0.14, cz);
        } else {
          const s = this.sampleParentSurface(parentFull, yFrac * headH, az);
          pt = s.pos.clone().addScaledVector(s.norm, outOffset);
          // Blend smoothly toward crown apex near top latitude to prevent pinching
          if (vFrac > 0.82) {
            const blend = smoothStep((vFrac - 0.82) / 0.18);
            pt.lerp(new THREE.Vector3(cx, headH + 0.14, cz), blend * 0.65);
          }
        }
        capPos.push(pt.x, pt.y, pt.z);
        const [au, av] = mapAtlasUV(0, (uFrac * 10) % 1, (vFrac * 5) % 1);
        capUv.push(au, av);
        tmp.copy(baseColor).multiplyScalar(0.91 + 0.12 * vFrac);
        capCol.push(tmp.r, tmp.g, tmp.b);
      }
    }

    const capStride = lonSteps + 1;
    for (let il = 0; il < latSteps; il += 1) {
      for (let io = 0; io < lonSteps; io += 1) {
        const a = il * capStride + io;
        const b = a + 1;
        const c = a + capStride;
        const d = c + 1;
        capIdx.push(a, b, d, a, d, c);
      }
    }

    const capGeo = new THREE.BufferGeometry();
    capGeo.setAttribute('position', new THREE.Float32BufferAttribute(capPos, 3));
    capGeo.setAttribute('uv', new THREE.Float32BufferAttribute(capUv, 2));
    capGeo.setAttribute('color', new THREE.Float32BufferAttribute(capCol, 3));
    capGeo.setIndex(capIdx);
    capGeo.computeVertexNormals();
    const capMesh = new THREE.Mesh(capGeo, mat);
    if (renderMode === 'fabric') {
      capMesh.castShadow = true;
      capMesh.receiveShadow = true;
    }
    group.add(capMesh);

    // 2. Plump curved crocheted yarn lock builder (parallel-transport tube + closed rounded dome tip)
    const addCurvedYarnLock = (
      points: THREE.Vector3[],
      rBase: number,
      rTip: number,
      shade: number
    ) => {
      const curve = new THREE.CatmullRomCurve3(points);
      const segU = Math.max(14, Math.min(28, points.length * 3));
      const segV = 10;
      const posArr: number[] = [];
      const uvArr: number[] = [];
      const colArr: number[] = [];
      const idxArr: number[] = [];

      const pts = curve.getPoints(segU);
      const tangents: THREE.Vector3[] = [];
      for (let iu = 0; iu <= segU; iu += 1) {
        tangents.push(curve.getTangent(iu / segU).normalize());
      }

      const t0 = tangents[0];
      const refUp =
        Math.abs(t0.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
      const nVec = new THREE.Vector3().crossVectors(t0, refUp).normalize();
      const bVec = new THREE.Vector3();
      const qStep = new THREE.Quaternion();

      for (let iu = 0; iu <= segU; iu += 1) {
        const u = iu / segU;
        if (iu > 0) {
          qStep.setFromUnitVectors(tangents[iu - 1], tangents[iu]);
          nVec.applyQuaternion(qStep).normalize();
        }
        bVec.crossVectors(tangents[iu], nVec).normalize();

        const rootTaper = u < 0.14 ? 0.58 + (u / 0.14) * 0.42 : 1.0;
        const belly = 0.92 + 0.2 * Math.sin(u * Math.PI * 0.85);
        const rib = 1 + 0.032 * Math.sin(u * Math.PI * 10);
        const rad = (rBase + (rTip - rBase) * Math.pow(u, 0.92)) * belly * rib * rootTaper;
        const pCenter = pts[iu];

        tmp.copy(baseColor).multiplyScalar(shade * (0.87 + 0.14 * u));
        for (let iv = 0; iv <= segV; iv += 1) {
          const v = iv / segV;
          const phi = v * Math.PI * 2;
          const cosP = Math.cos(phi);
          const sinP = Math.sin(phi);
          // Soft rounded plump cross-section like a hand-crocheted icord/chain lock
          const vx =
            pCenter.x + (nVec.x * cosP * 1.06 + bVec.x * sinP * 0.9) * rad;
          const vy =
            pCenter.y + (nVec.y * cosP * 1.06 + bVec.y * sinP * 0.9) * rad;
          const vz =
            pCenter.z + (nVec.z * cosP * 1.06 + bVec.z * sinP * 0.9) * rad;
          posArr.push(vx, vy, vz);
          const [au, av] = mapAtlasUV(0, v % 1, (u * 3) % 1);
          uvArr.push(au, av);
          colArr.push(tmp.r, tmp.g, tmp.b);
        }
      }

      const stride = segV + 1;
      for (let iu = 0; iu < segU; iu += 1) {
        for (let iv = 0; iv < segV; iv += 1) {
          const a = iu * stride + iv;
          const b = a + stride;
          const c = b + 1;
          const d = a + 1;
          idxArr.push(a, b, c, a, c, d);
        }
      }

      // Soft rounded dome cap at root so flat cylinder tops never show
      const rootStart = pts[0]
        .clone()
        .addScaledVector(tangents[0], -Math.max(0.03, rBase * 0.7));
      const rootIdx = posArr.length / 3;
      posArr.push(rootStart.x, rootStart.y, rootStart.z);
      const [ru, rv] = mapAtlasUV(0, 0.5, 0.5);
      uvArr.push(ru, rv);
      tmp.copy(baseColor).multiplyScalar(shade * 0.86);
      colArr.push(tmp.r, tmp.g, tmp.b);
      for (let iv = 0; iv < segV; iv += 1) {
        idxArr.push(rootIdx, iv, iv + 1);
      }

      // Soft rounded dome cap at tip (no sharp paper cones)
      const tipEnd = pts[segU]
        .clone()
        .addScaledVector(tangents[segU], Math.max(0.03, rTip * 1.15));
      const tipIdx = posArr.length / 3;
      posArr.push(tipEnd.x, tipEnd.y, tipEnd.z);
      const [tu, tv] = mapAtlasUV(0, 0.5, 0.5);
      uvArr.push(tu, tv);
      tmp.copy(baseColor).multiplyScalar(shade * 1.04);
      colArr.push(tmp.r, tmp.g, tmp.b);
      const lastRow = segU * stride;
      for (let iv = 0; iv < segV; iv += 1) {
        idxArr.push(lastRow + iv, tipIdx, lastRow + iv + 1);
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
      geo.setIndex(idxArr);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      if (renderMode === 'fabric') {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
      group.add(mesh);
    };

    const sampleOut = (yFrac: number, az: number, outDist: number) => {
      const s = this.sampleParentSurface(parentFull, yFrac * headH, az);
      return {
        pos: s.pos.clone().addScaledVector(s.norm, outDist),
        norm: s.norm.clone(),
      };
    };

    if (piece.hairStrands && piece.hairStrands.count > 0) {
      const { count, chainLength, curl = 0.15 } = piece.hairStrands;
      const stitchW = STITCH_STYLE_PARAMS[this.currentStyle].stitchWidth;
      const gravity = new THREE.Vector3(0, -0.048, 0);
      const iters = 18;

      for (let s = 0; s < count; s += 1) {
        const u = s / count;
        const az = -Math.PI + u * Math.PI * 2;
        const isFront = Math.abs(az) < 0.72;
        const isSide = Math.abs(az) >= 0.72 && Math.abs(az) < 1.35;
        const azPart = isFront ? az + (az >= 0 ? 0.18 : -0.18) : az;
        const effectiveLen = isFront
          ? chainLength * 0.24
          : isSide
            ? chainLength * 0.70
            : chainLength * 0.84;
        const segCount = Math.max(4, Math.min(18, Math.round(effectiveLen * 0.65)));
        const segLen = Math.max(0.13, (effectiveLen * stitchW * 0.62) / segCount);

        const anchorYFrac = 0.97;
        const anchorSample = sampleOut(anchorYFrac, azPart, 0.145);
        const radOut = new THREE.Vector3(Math.sin(azPart), 0, Math.cos(azPart));
        const tangent = new THREE.Vector3(Math.cos(azPart), 0, -Math.sin(azPart));
        const nodes: THREE.Vector3[] = [anchorSample.pos.clone()];

        const stepY = isFront ? 0.045 : 0.09;
        for (let k = 1; k <= segCount; k += 1) {
          nodes.push(
            sampleOut(
              Math.max(isFront ? 0.77 : 0.16, anchorYFrac - k * stepY),
              azPart,
              0.22
            ).pos
          );
        }

        for (let iter = 0; iter < iters; iter += 1) {
          for (let k = 1; k <= segCount; k += 1) {
            const frac = k / segCount;
            nodes[k].add(gravity);
            if (curl > 0) {
              const swirl = Math.sin(frac * Math.PI * 2.5 + s * 0.8) * curl * 0.022;
              nodes[k].addScaledVector(tangent, swirl);
              nodes[k].addScaledVector(radOut, Math.abs(swirl) * 0.45);
            }
          }
          // 2 inextensible segment distance sub-passes
          for (let sub = 0; sub < 2; sub += 1) {
            for (let k = 1; k <= segCount; k += 1) {
              const a = nodes[k - 1];
              const b = nodes[k];
              const dVec = b.clone().sub(a);
              const dist = dVec.length();
              if (dist < 1e-5) continue;
              const diff = (dist - segLen) / dist;
              if (k === 1) {
                b.addScaledVector(dVec, -diff);
              } else {
                a.addScaledVector(dVec, diff * 0.5);
                b.addScaledVector(dVec, -diff * 0.5);
              }
            }
          }
          // Collision pushout against parent skull surface with 0.21 clearance (strictly outside capMesh)
          for (let k = 1; k <= segCount; k += 1) {
            const p = nodes[k];
            if (isFront) {
              p.y = Math.max(p.y, headH * 0.76);
            }
            if (p.y < -headH * 0.4) continue;
            const nodeY = Math.max(0.05 * headH, Math.min(0.99 * headH, p.y));
            const nodeAz = Math.atan2(p.x - cx, p.z - cz);
            const surf = this.sampleParentSurface(parentFull, nodeY, nodeAz);
            const minR =
              Math.hypot(surf.pos.x - cx, surf.pos.z - cz) + 0.21;
            const curR = Math.hypot(p.x - cx, p.z - cz);
            if (p.y >= 0.02 * headH && p.y <= headH * 1.02 && curR < minR) {
              p.addScaledVector(surf.norm, (minR - curR) * 0.92);
            }
          }
        }

        addCurvedYarnLock(
          nodes,
          headR * (isFront ? 0.105 : 0.12),
          headR * 0.046,
          0.9 + (s % 4) * 0.035
        );
      }

      // Flat crocheted magic-ring crown button neatly closing the strand roots
      const crownBtnGeo = new THREE.SphereGeometry(headR * 0.15, 12, 8);
      const crownBtnMat =
        renderMode === 'fabric'
          ? new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.92 })
          : mat;
      const crownBtn = new THREE.Mesh(crownBtnGeo, crownBtnMat);
      crownBtn.position.set(cx, headH + 0.145, cz);
      crownBtn.scale.set(1, 0.38, 1);
      if (renderMode === 'fabric') {
        crownBtn.castShadow = true;
        crownBtn.receiveShadow = true;
      }
      group.add(crownBtn);
    } else {
      // Layer 1: Back & lower nape cascade (16 locks around |az| >= 0.96)
      for (let i = 0; i < 16; i += 1) {
        const t = i / 15;
        const az = 0.96 + t * (Math.PI * 2 - 1.92);
        const endY = 0.14 + (i % 3) * 0.04;
        const p0 = sampleOut(0.74, az, 0.22).pos;
        const p1 = sampleOut(0.48, az + (i % 2 === 0 ? 0.05 : -0.05), 0.27).pos;
        const endSample = sampleOut(endY, az + (i % 2 === 0 ? 0.09 : -0.09), 0.24);
        const p2 = endSample.pos.addScaledVector(
          new THREE.Vector3(Math.sin(az), -0.08, Math.cos(az)).normalize(),
          headR * 0.1
        );
        addCurvedYarnLock(
          [p0, p1, p2],
          headR * 0.15,
          headR * 0.062,
          0.91 + (i % 3) * 0.04
        );
      }

      // Layer 2: Mid-high crown tousled fluffy locks (18 locks around 360°)
      for (let i = 0; i < 18; i += 1) {
        const az = -Math.PI + (i / 18) * Math.PI * 2;
        const isFront = Math.abs(az) < 0.95;
        const lenFrac = 0.64 + (i % 3) * 0.12;
        const radDir = new THREE.Vector3(Math.sin(az), 0, Math.cos(az));
        const p0 = sampleOut(0.91, az, 0.18).pos;
        const p1 = sampleOut(isFront ? 0.79 : 0.73, az + (i % 2 === 0 ? 0.07 : -0.07), 0.27)
          .pos.addScaledVector(radDir, headR * 0.08);
        const endY = isFront ? 0.62 + (i % 2) * 0.05 : 0.4 + (i % 3) * 0.06;
        const p2 = sampleOut(endY, az + (i % 2 === 0 ? 0.1 : -0.1), 0.27)
          .pos.addScaledVector(radDir, headR * (0.1 + (lenFrac - 0.64) * 0.25));
        addCurvedYarnLock(
          [p0, p1, p2],
          headR * 0.15,
          headR * 0.058,
          0.94 + (i % 2) * 0.05
        );
      }

      // Layer 3: Integrated crown swirl locks seated inside the cap (12 perimeter + 4 center tufts)
      for (let i = 0; i < 12; i += 1) {
        const az = (i / 12) * Math.PI * 2 + 0.12;
        const swirl = i % 2 === 0 ? 0.16 : -0.16;
        const p0 = sampleOut(0.95, az, 0.08).pos;
        const p1 = sampleOut(0.89, az + swirl, 0.26).pos.add(
          new THREE.Vector3(0, headR * 0.05, 0)
        );
        const p2 = sampleOut(0.75 + (i % 3) * 0.04, az + swirl * 1.6, 0.28).pos.add(
          new THREE.Vector3(0, headR * 0.04, 0)
        );
        addCurvedYarnLock(
          [p0, p1, p2],
          headR * 0.155,
          headR * 0.056,
          0.96 + (i % 2) * 0.05
        );
      }

      for (let i = 0; i < 4; i += 1) {
        const az = i * Math.PI * 0.5 + 0.4;
        const radDir = new THREE.Vector3(Math.sin(az), 0, Math.cos(az));
        const reach = headR * (0.26 + (i % 2) * 0.08);
        const p0 = new THREE.Vector3(
          cx + radDir.x * headR * 0.06,
          headH + 0.06,
          cz + radDir.z * headR * 0.06
        );
        const p1 = p0
          .clone()
          .addScaledVector(radDir, reach * 0.5)
          .add(new THREE.Vector3(0, headR * 0.11, 0));
        const p2 = new THREE.Vector3(
          cx + radDir.x * reach,
          headH + 0.08 + headR * 0.08,
          cz + radDir.z * reach
        );
        addCurvedYarnLock(
          [p0, p1, p2],
          headR * 0.145,
          headR * 0.055,
          0.99
        );
      }

      // Layer 4: Layered curved forehead bangs & sideburns draping downward (9 locks)
      const bangAz = [-1.14, -0.94, -0.64, -0.35, -0.06, 0.22, 0.5, 0.88, 1.12];
      for (let i = 0; i < bangAz.length; i += 1) {
        const az = bangAz[i];
        const isSideburn = Math.abs(az) >= 0.86;
        const p0 = sampleOut(0.91, az, 0.2).pos;
        const p1 = sampleOut(isSideburn ? 0.66 : 0.73, az + (az < 0 ? -0.04 : 0.04), 0.25).pos;
        const endY = isSideburn ? 0.38 : 0.54 + (i % 3) * 0.05;
        const p2 = sampleOut(endY, az + (az < 0 ? -0.05 : 0.05), 0.24).pos;
        addCurvedYarnLock(
          [p0, p1, p2],
          headR * (isSideburn ? 0.14 : 0.13),
          headR * 0.05,
          0.95 + (i % 2) * 0.05
        );
      }
    }

    group.applyMatrix4(parentMatrix);
    this.contentGroup.add(group);
    return group;
  }

  private addGlasses(
    piece: ParsedPiece,
    visibleCount: number,
    parentFull: SolvedPiece,
    parentMatrix: THREE.Matrix4,
    conn: ResolvedPieceConnection,
    renderMode: RenderMode
  ) {
    if (visibleCount <= 0 || piece.rounds.length === 0) return;

    const frameHex = piece.rounds[0]?.colorHex ?? '#14161D';
    const frameMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(frameHex),
      roughness: 0.34,
      metalness: 0.25,
      transparent: renderMode !== 'fabric',
      opacity: renderMode === 'fabric' ? 1.0 : 0.55,
    });
    const metalMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#9EA6B0'),
      roughness: 0.26,
      metalness: 0.65,
      transparent: renderMode !== 'fabric',
      opacity: renderMode === 'fabric' ? 1.0 : 0.55,
    });
    const lensMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#101218'),
      roughness: 0.2,
      metalness: 0.18,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
      transparent: true,
      opacity: 0.96,
    });

    const headR = Math.max(0.6, parentFull.maxRadius);
    const eyeY = conn.heightRatio * parentFull.height;
    const spreadX = headR * 0.43;
    const lensR = Math.max(0.32, headR * 0.29);
    const rimT = Math.max(0.045, lensR * 0.12);

    const group = new THREE.Group();
    const lensPositions: THREE.Vector3[] = [];
    const lensGeo = new THREE.CylinderGeometry(lensR, lensR, 0.08, 28);
    lensGeo.rotateX(Math.PI / 2);
    const rimGeo = new THREE.TorusGeometry(lensR, rimT, 10, 28);

    for (const side of [-1, 1] as const) {
      const targetAz = Math.asin(Math.min(0.76, spreadX / headR));
      const surf = this.sampleParentSurface(parentFull, eyeY, side * targetAz);
      const pos = surf.pos.clone().addScaledVector(surf.norm, Math.max(0.11, lensR * 0.2));
      lensPositions.push(pos);

      const lg = new THREE.Group();
      lg.position.copy(pos);
      lg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), surf.norm);

      const lens = new THREE.Mesh(lensGeo, lensMat);
      lens.castShadow = true;
      lg.add(lens);
      const rim = new THREE.Mesh(rimGeo, frameMat);
      rim.castShadow = true;
      lg.add(rim);
      group.add(lg);

      // Thin metallic silver-grey temple hugging head flank
      const sideSurf = this.sampleParentSurface(parentFull, eyeY + 0.02, side * Math.PI * 0.5);
      const templeStart = pos.clone().add(new THREE.Vector3(side * lensR * 0.94, 0, -0.02));
      const templeEnd = sideSurf.pos.clone().addScaledVector(sideSurf.norm, 0.09);
      const tVec = templeEnd.clone().sub(templeStart);
      const tLen = tVec.length();
      if (tLen > 0.1) {
        const templeGeo = new THREE.CylinderGeometry(rimT * 0.58, rimT * 0.58, tLen, 8);
        const temple = new THREE.Mesh(templeGeo, metalMat);
        temple.position.copy(templeStart).addScaledVector(tVec, 0.5);
        temple.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tVec.normalize());
        group.add(temple);
      }
    }

    // Thin metallic silver-grey bridge connecting both lenses
    if (lensPositions.length === 2) {
      const pL = lensPositions[0];
      const pR = lensPositions[1];
      const bridgeVec = pR.clone().sub(pL);
      const bLen = Math.max(0.12, bridgeVec.length() - lensR * 1.62);
      const bridgeGeo = new THREE.CylinderGeometry(rimT * 0.65, rimT * 0.65, bLen, 8);
      bridgeGeo.rotateZ(Math.PI / 2);
      const bridge = new THREE.Mesh(bridgeGeo, metalMat);
      bridge.position.copy(pL).lerp(pR, 0.5);
      bridge.position.z += 0.04;
      group.add(bridge);
    }

    group.applyMatrix4(parentMatrix);
    this.contentGroup.add(group);
    return group;
  }

  private addCrochetedScarf(
    piece: ParsedPiece,
    visibleCount: number,
    parentFull: SolvedPiece,
    parentMatrix: THREE.Matrix4,
    conn: ResolvedPieceConnection,
    renderMode: RenderMode
  ) {
    if (visibleCount <= 0 || piece.rounds.length === 0) return;

    const pLocalToWorld = (v: THREE.Vector3) => v.clone().applyMatrix4(parentMatrix);
    const pNormToWorld = (n: THREE.Vector3) =>
      n.clone().transformDirection(parentMatrix).normalize();

    const mat =
      renderMode === 'fabric'
        ? this.fabricMaterial
        : renderMode === 'connections'
          ? this.xrayMaterial
          : this.ghostMaterial;

    const primaryHex = piece.rounds[0]?.colorHex ?? '#C93A32';
    const baseColor = new THREE.Color(primaryHex);
    const progressFrac = Math.min(1, visibleCount / Math.max(1, piece.rounds.length));

    const neckY = Math.min(parentFull.height * 0.98, conn.heightRatio * parentFull.torsoHeight);
    let rSum = 0;
    for (let k = 0; k < 16; k += 1) {
      const az = (k / 16) * Math.PI * 2;
      const s = this.sampleParentSurface(parentFull, neckY, az);
      rSum += Math.hypot(s.pos.x - parentFull.centroidX, s.pos.z - parentFull.centroidZ);
    }
    const avgNeckR = Math.max(0.55, rSum / 16);
    const coilR = avgNeckR + 0.14;
    const tubeR = 0.23;

    const group = new THREE.Group();
    const arcSegs = 40;
    const radSegs = 12;

    const pushMesh = (
      posArr: number[],
      normArr: number[],
      uvArr: number[],
      colArr: number[],
      idxArr: number[]
    ) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
      geo.setIndex(idxArr);
      const mesh = new THREE.Mesh(geo, mat);
      if (renderMode === 'fabric') {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
      group.add(mesh);
    };

    // 2 stacked plush ribbed crocheted ring coils hugging the neck
    const coilCount = progressFrac > 0.45 ? 2 : 1;
    const maxAngle = Math.PI * 2 * Math.min(1, progressFrac * 1.15);
    const cColor = new THREE.Color();

    for (let c = 0; c < coilCount; c += 1) {
      const yCenter = neckY - 0.12 + c * 0.26;
      const localR = coilR + (c === 1 ? 0.03 : 0);
      const posArr: number[] = [];
      const normArr: number[] = [];
      const uvArr: number[] = [];
      const colArr: number[] = [];
      const idxArr: number[] = [];

      for (let i = 0; i <= arcSegs; i += 1) {
        const u = i / arcSegs;
        const az = -Math.PI + u * maxAngle;
        const cx = parentFull.centroidX + Math.sin(az) * localR;
        const cz = parentFull.centroidZ + Math.cos(az) * localR;
        const radX = Math.sin(az);
        const radZ = Math.cos(az);
        const rib = 1 + 0.09 * Math.sin(u * 38 + c * 1.2);
        const shade = 0.92 + 0.09 * Math.sin(u * 38 + c * 1.2);

        for (let j = 0; j <= radSegs; j += 1) {
          const v = j / radSegs;
          const phi = v * Math.PI * 2;
          const cosP = Math.cos(phi);
          const sinP = Math.sin(phi);
          // Slightly taller vertical cross-section reads like folded ribbed fabric
          const px = cx + radX * cosP * tubeR * 0.88 * rib;
          const py = yCenter + sinP * tubeR * 1.06 * rib;
          const pz = cz + radZ * cosP * tubeR * 0.88 * rib;
          const wp = pLocalToWorld(new THREE.Vector3(px, py, pz));
          const wn = pNormToWorld(new THREE.Vector3(radX * cosP, sinP, radZ * cosP));
          posArr.push(wp.x, wp.y, wp.z);
          normArr.push(wn.x, wn.y, wn.z);

          const [au, av] = mapAtlasUV(0, (u * 26) % 1, (v * 3) % 1);
          uvArr.push(au, av);
          cColor.copy(baseColor).multiplyScalar(shade);
          colArr.push(cColor.r, cColor.g, cColor.b);
        }
      }

      const stride = radSegs + 1;
      for (let i = 0; i < arcSegs; i += 1) {
        for (let j = 0; j < radSegs; j += 1) {
          const a = i * stride + j;
          const b = (i + 1) * stride + j;
          const d = (i + 1) * stride + j + 1;
          const e = i * stride + j + 1;
          idxArr.push(a, b, d);
          idxArr.push(a, d, e);
        }
      }
      pushMesh(posArr, normArr, uvArr, colArr, idxArr);
    }

    // 2 overlapping thick crocheted tails draping down the front-right belly + fringe tassels
    if (progressFrac >= 0.5) {
      const tailSpecs = [
        { az: 0.24, lenFrac: 0.58, width: 0.58, offsetOut: 0.24, seed: 0 },
        { az: 0.42, lenFrac: 0.52, width: 0.54, offsetOut: 0.38, seed: 1.5 },
      ];
      const stepsV = 10;
      const stepsU = 6;
      const thickness = 0.13;

      for (const spec of tailSpecs) {
        const tailLen = Math.max(0.9, parentFull.torsoHeight * spec.lenFrac);
        const posArr: number[] = [];
        const normArr: number[] = [];
        const uvArr: number[] = [];
        const colArr: number[] = [];
        const idxArr: number[] = [];

        const ringCenters: THREE.Vector3[] = [];
        const ringNorms: THREE.Vector3[] = [];
        const ringTangents: THREE.Vector3[] = [];

        for (let iv = 0; iv <= stepsV; iv += 1) {
          const tv = iv / stepsV;
          const sampleY = Math.max(0.18, neckY - 0.1 - tv * tailLen);
          const s = this.sampleParentSurface(parentFull, sampleY, spec.az);
          const out = new THREE.Vector3(s.norm.x, 0, s.norm.z).normalize();
          if (out.lengthSq() < 0.01) out.set(Math.sin(spec.az), 0, Math.cos(spec.az));
          const c = s.pos.clone().addScaledVector(out, spec.offsetOut + 0.06 * tv);
          const tang = new THREE.Vector3(out.z, 0, -out.x).normalize();
          ringCenters.push(c);
          ringNorms.push(out);
          ringTangents.push(tang);
        }

        // Front & back rounded ribbon tube
        const perim = stepsU * 2;
        for (let iv = 0; iv <= stepsV; iv += 1) {
          const tv = iv / stepsV;
          const c = ringCenters[iv];
          const n = ringNorms[iv];
          const t = ringTangents[iv];
          for (let j = 0; j <= perim; j += 1) {
            const ang = (j / perim) * Math.PI * 2;
            const rib = 1 + 0.1 * Math.sin(ang * 5 + spec.seed);
            const across = Math.cos(ang) * (spec.width * 0.5);
            const depth = Math.sin(ang) * thickness * rib;
            const pt = c.clone().addScaledVector(t, across).addScaledVector(n, depth);
            const wp = pLocalToWorld(pt);
            const localN = t
              .clone()
              .multiplyScalar(Math.cos(ang) * 0.4)
              .addScaledVector(n, Math.sin(ang))
              .normalize();
            const wn = pNormToWorld(localN);
            posArr.push(wp.x, wp.y, wp.z);
            normArr.push(wn.x, wn.y, wn.z);
            const [au, av] = mapAtlasUV(0, ((j / perim) * 4) % 1, (tv * 6) % 1);
            uvArr.push(au, av);
            cColor.copy(baseColor).multiplyScalar(0.92 + 0.1 * Math.abs(Math.sin(ang * 5)));
            colArr.push(cColor.r, cColor.g, cColor.b);
          }
        }
        const stride = perim + 1;
        for (let iv = 0; iv < stepsV; iv += 1) {
          for (let j = 0; j < perim; j += 1) {
            const a = iv * stride + j;
            const b = (iv + 1) * stride + j;
            const d = (iv + 1) * stride + j + 1;
            const e = iv * stride + j + 1;
            idxArr.push(a, b, d);
            idxArr.push(a, d, e);
          }
        }

        // Close bottom hem cleanly so tail reads solid from every angle
        const endC = ringCenters[stepsV];
        const endT = ringTangents[stepsV];
        const endN = ringNorms[stepsV];
        const hemCenterWorld = pLocalToWorld(endC);
        const hemNormalWorld = pNormToWorld(new THREE.Vector3(0, -1, 0));
        const [hcu, hcv] = mapAtlasUV(0, 0.5, 0.5);
        const hemIdx = posArr.length / 3;
        posArr.push(hemCenterWorld.x, hemCenterWorld.y, hemCenterWorld.z);
        normArr.push(hemNormalWorld.x, hemNormalWorld.y, hemNormalWorld.z);
        uvArr.push(hcu, hcv);
        cColor.copy(baseColor).multiplyScalar(0.9);
        colArr.push(cColor.r, cColor.g, cColor.b);
        const lastRowBase = stepsV * stride;
        for (let j = 0; j < perim; j += 1) {
          idxArr.push(hemIdx, lastRowBase + j, lastRowBase + j + 1);
        }

        pushMesh(posArr, normArr, uvArr, colArr, idxArr);

        // 5 slender crocheted yarn fringe tassels at tail bottom
        const tasselLen = 0.28;
        const tasselGeo = new THREE.CylinderGeometry(0.024, 0.018, tasselLen, 6);
        const tasselMat = new THREE.MeshStandardMaterial({
          color: baseColor.clone().multiplyScalar(0.92),
          roughness: 0.92,
        });
        for (let f = 0; f < 5; f += 1) {
          const frac = (f - 2) / 2;
          const basePos = endC
            .clone()
            .addScaledVector(endT, frac * spec.width * 0.42)
            .addScaledVector(endN, 0.04);
          basePos.y -= tasselLen * 0.46;
          const mesh = new THREE.Mesh(tasselGeo, tasselMat);
          mesh.position.copy(pLocalToWorld(basePos));
          mesh.rotation.z = frac * 0.06;
          if (renderMode === 'fabric') {
            mesh.castShadow = true;
            mesh.receiveShadow = true;
          }
          group.add(mesh);
        }
      }
    }

    this.contentGroup.add(group);
    return group;
  }

  private tagAssemblyObject(
    obj: THREE.Object3D | undefined,
    meta: { pieceId: string; parentId: string | null; role: PieceRole }
  ) {
    if (!obj) return;
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.userData = { ...meta };
        const list = this.parentMeshesById.get(meta.pieceId);
        if (list) list.push(child);
        else this.parentMeshesById.set(meta.pieceId, [child]);
      }
    });
  }

  private resolveParentAttachY(
    pFull: SolvedPiece,
    pEffectiveH: number,
    conn: ResolvedPieceConnection
  ): number {
    if (conn.attachRowRange && pFull.rings.length > 0 && pFull.ringAvgY.length > 0) {
      const [r1, r2] = conn.attachRowRange;
      const midR = (r1 + r2) * 0.5;
      let bestIdx = 0;
      let bestDiff = Infinity;
      for (let i = 0; i < pFull.rings.length; i += 1) {
        const d = Math.abs(pFull.rings[i].round.roundNumber - midR);
        if (d < bestDiff) {
          bestDiff = d;
          bestIdx = i;
        }
      }
      const y = pFull.ringAvgY[bestIdx];
      if (Number.isFinite(y)) {
        return Math.max(0.05, Math.min(Math.max(0.05, pFull.height - 0.05), y));
      }
    }
    return conn.heightRatio * pEffectiveH;
  }

  private resolveAzimuthOffset(
    pFull: SolvedPiece,
    targetLocalY: number,
    conn: ResolvedPieceConnection
  ): number {
    const offsetPts = conn.azimuthOffsetStitches;
    if (!offsetPts || pFull.rings.length === 0 || pFull.ringAvgY.length === 0) return 0;
    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < pFull.ringAvgY.length; i += 1) {
      const d = Math.abs(pFull.ringAvgY[i] - targetLocalY);
      if (d < bestDiff) {
        bestDiff = d;
        bestIdx = i;
      }
    }
    const ringCount = Math.max(6, pFull.rings[bestIdx]?.count ?? 12);
    return (offsetPts / ringCount) * Math.PI * 2;
  }

  private addLegBodyBridgeMesh(
    spreadX: number,
    legTopY: number,
    thighR: number,
    bridgeChains: number,
    colorHex: string,
    renderMode: RenderMode,
    meta: { pieceId: string; parentId: string | null; role: PieceRole }
  ) {
    const mat =
      renderMode === 'fabric'
        ? this.fabricMaterial
        : renderMode === 'connections'
          ? this.xrayMaterial
          : this.ghostMaterial;
    const baseColor = new THREE.Color(colorHex);
    const tubeR = Math.max(0.2, Math.min(thighR * 0.85, thighR * (0.58 + bridgeChains * 0.04)));
    const dip = Math.min(tubeR * 0.55, 0.14 + bridgeChains * 0.025);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-spreadX * 0.92, legTopY + tubeR * 0.25, 0.06),
      new THREE.Vector3(-spreadX * 0.4, legTopY - dip * 0.4, 0.06),
      new THREE.Vector3(0, legTopY - dip, 0.06),
      new THREE.Vector3(spreadX * 0.4, legTopY - dip * 0.4, 0.06),
      new THREE.Vector3(spreadX * 0.92, legTopY + tubeR * 0.25, 0.06),
    ]);
    const geo = new THREE.TubeGeometry(curve, 14, tubeR, 10, false);
    const uvAttr = geo.getAttribute('uv');
    if (uvAttr) {
      for (let i = 0; i < uvAttr.count; i += 1) {
        const [au, av] = mapAtlasUV(0, (uvAttr.getX(i) * 3) % 1, (uvAttr.getY(i) * 2) % 1);
        uvAttr.setXY(i, au, av);
      }
      uvAttr.needsUpdate = true;
    }
    const posAttr = geo.getAttribute('position');
    const colArr = new Float32Array(posAttr.count * 3);
    const tmp = new THREE.Color();
    for (let i = 0; i < posAttr.count; i += 1) {
      const shade = 0.9 + 0.08 * Math.sin((posAttr.getX(i) / Math.max(0.2, spreadX)) * Math.PI);
      tmp.copy(baseColor).multiplyScalar(shade);
      colArr[i * 3] = tmp.r;
      colArr[i * 3 + 1] = tmp.g;
      colArr[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData = { ...meta };
    if (renderMode === 'fabric') {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
    this.contentGroup.add(mesh);
  }

  public update(pattern: ParsedPattern, options: SceneUpdateOptions): { sceneHeightUnits: number } {
    if (this.disposed) return { sceneHeightUnits: 0 };

    this.applyMaterialOptions(
      options.stitchStyle,
      options.hookPreset,
      options.yarnFiber ?? 'algodon'
    );
    this.clearDynamicContent();

    const graph = resolveAssemblyGraph(pattern);
    const viewKey = `${options.selectedPieceId}|${pattern.pieces.map((p) => p.id).join(',')}`;

    if (options.selectedPieceId !== 'all') {
      const piece = pattern.pieces.find((p) => p.id === options.selectedPieceId);
      if (piece) {
        const node = graph.byId.get(piece.id);
        const shapeMode = node?.shapeMode ?? piece.shapeMode ?? 'normal';
        const visibleRounds = piece.rounds.slice(0, Math.max(0, options.maxRoundsToShow));
        const solved = this.getSolvedPiece(piece, visibleRounds, options.stitchStyle, shapeMode);
        const identity = new THREE.Matrix4().identity();
        this.appendSolvedPiece(solved, identity, options.renderMode, {
          pieceId: piece.id,
          parentId: null,
          role: node?.role ?? 'other',
        });

        if (options.showEyes && (node?.role === 'head' || solved.headRegion !== null)) {
          const fullSolved = this.getSolvedPiece(piece, piece.rounds, options.stitchStyle, shapeMode);
          this.addSafetyEyes(
            identity,
            fullSolved,
            visibleRounds.length,
            piece.rounds.length,
            options.eyeStyle,
            fullSolved.headRegion,
            piece.eyeRowRange,
            piece.eyebrowColorHex,
            piece.eyeStitchSeparation,
            piece.eyebrowRowRange,
            piece.eyebrowWidthStitches
          );
          this.addSafetyNose(identity, fullSolved, piece, visibleRounds.length);
          if (piece.mouthColorHex) {
            this.addHeadMouth(identity, fullSolved, piece, visibleRounds.length, fullSolved.headRegion);
          }
        } else if (
          node?.role === 'snout' &&
          (piece.noseColorHex || piece.noseRowRange || piece.mouthColorHex)
        ) {
          const fullSolved = this.getSolvedPiece(piece, piece.rounds, options.stitchStyle, shapeMode);
          this.addSnoutDetails(
            identity,
            fullSolved,
            piece,
            new THREE.Vector3(0, -1, 0),
            visibleRounds.length
          );
        }
      }
    } else {
      let remaining = Math.max(0, options.maxRoundsToShow);
      interface BuiltEntry {
        piece: ParsedPiece;
        conn: ResolvedPieceConnection;
        full: SolvedPiece;
        built: SolvedPiece;
        visibleCount: number;
      }

      const entriesById = new Map<string, BuiltEntry>();
      for (const piece of pattern.pieces) {
        const conn = graph.byId.get(piece.id)!;
        const full = this.getSolvedPiece(piece, piece.rounds, options.stitchStyle, conn.shapeMode);
        let visibleCount = 0;
        if (remaining > 0) {
          visibleCount = Math.min(remaining, piece.rounds.length);
          remaining -= visibleCount;
        }
        const visibleRounds = piece.rounds.slice(0, visibleCount);
        const built =
          visibleCount === piece.rounds.length
            ? full
            : this.getSolvedPiece(piece, visibleRounds, options.stitchStyle, conn.shapeMode);
        entriesById.set(piece.id, { piece, conn, full, built, visibleCount });
      }

      const makeTransform = (
        pos: [number, number, number],
        rot: [number, number, number] = [0, 0, 0]
      ) => {
        const obj = new THREE.Object3D();
        obj.position.set(pos[0], pos[1], pos[2]);
        obj.rotation.set(rot[0], rot[1], rot[2]);
        obj.updateMatrix();
        return obj.matrix.clone();
      };

      const makeAnchoredTransform = (
        worldPos: THREE.Vector3,
        rot: [number, number, number],
        localPivot: [number, number, number]
      ) => {
        const tPivot = new THREE.Matrix4().makeTranslation(
          -localPivot[0],
          -localPivot[1],
          -localPivot[2]
        );
        const rMat = new THREE.Matrix4().makeRotationFromEuler(
          new THREE.Euler(rot[0], rot[1], rot[2])
        );
        const tWorld = new THREE.Matrix4().makeTranslation(
          worldPos.x,
          worldPos.y,
          worldPos.z
        );
        return tWorld.multiply(rMat).multiply(tPivot);
      };

      const makeQuatAnchoredTransform = (
        worldPos: THREE.Vector3,
        quat: THREE.Quaternion,
        localPivot: [number, number, number]
      ) => {
        const tPivot = new THREE.Matrix4().makeTranslation(
          -localPivot[0],
          -localPivot[1],
          -localPivot[2]
        );
        const rMat = new THREE.Matrix4().makeRotationFromQuaternion(quat);
        const tWorld = new THREE.Matrix4().makeTranslation(
          worldPos.x,
          worldPos.y,
          worldPos.z
        );
        return tWorld.multiply(rMat).multiply(tPivot);
      };

      const worldMatricesById = new Map<string, THREE.Matrix4>();
      const crownLayerByParent = new Map<string, number>();
      const localOrigin = new THREE.Vector3();

      const degToRad = (deg: number) => (deg * Math.PI) / 180;

      // Determine vertical lift for root body if any appendages attach below it
      const rootEntry = graph.rootId ? entriesById.get(graph.rootId) ?? null : null;
      let rootElevation = 0;
      if (rootEntry) {
        const legsBelow = graph.nodes.filter(
          (n) => n.parentId === rootEntry.piece.id && n.zone === 'abajo'
        );
        if (legsBelow.length > 0) {
          const legEntry = entriesById.get(legsBelow[0].pieceId);
          if (legEntry) {
            if (legsBelow[0].joinType === 'sentado') {
              rootElevation = 0.04;
            } else {
              const qty = legEntry.piece.quantity;
              const angleRad = degToRad(legsBelow[0].angleDeg);
              if (qty >= 3 && qty !== 4) {
                rootElevation = Math.max(
                  legEntry.full.maxRadius * 0.9,
                  legEntry.full.height *
                    Math.max(0.35, Math.cos(angleRad)) *
                    (1 - legsBelow[0].insertDepth * 0.45) -
                    rootEntry.full.torsoHeight * 0.08
                );
              } else {
                rootElevation = legEntry.full.height * (1 - legsBelow[0].insertDepth);
              }
            }
          }
        }
      }

      const hasSeparateHeadPiece = graph.nodes.some((n) => n.role === 'head');
      let orphanCursorX = rootEntry ? rootEntry.full.maxRadius + 3.0 : 0;

      for (const conn of graph.topoOrder) {
        const entry = entriesById.get(conn.pieceId);
        if (!entry) continue;

        const pieceMeta = { pieceId: conn.pieceId, parentId: conn.parentId, role: conn.role };
        const parentEntry = conn.parentId ? entriesById.get(conn.parentId) ?? null : null;
        const parentMatrix = conn.parentId ? worldMatricesById.get(conn.parentId) ?? null : null;

        // Root or orphan piece
        if (!parentEntry || !parentMatrix) {
          let mat: THREE.Matrix4;
          if (rootEntry && conn.pieceId === rootEntry.piece.id) {
            mat = makeTransform([0, rootElevation, 0]);
          } else if (graph.nodes.length === 1 && entry.piece.quantity === 1) {
            mat = makeTransform([0, 0, 0]);
          } else {
            mat = makeTransform([orphanCursorX, 0, 0]);
            orphanCursorX += Math.max(2.2, entry.full.maxRadius * 2.4);
          }
          worldMatricesById.set(conn.pieceId, mat);
          this.parentMetaById.set(conn.pieceId, {
            piece: entry.piece,
            full: entry.full,
            matrix: mat,
            role: conn.role,
          });
          for (let q = 0; q < entry.piece.quantity; q += 1) {
            const qMat =
              q === 0
                ? mat
                : mat
                    .clone()
                    .multiply(makeTransform([q * Math.max(2.0, entry.full.maxRadius * 2.2), 0, 0]));
            this.appendSolvedPiece(entry.built, qMat, options.renderMode, pieceMeta);
            const hasGlasses = graph.nodes.some(
              (n) => n.parentId === conn.pieceId && n.shapeMode === 'gafas'
            );
            const hasChildSnout = graph.nodes.some(
              (n) => n.parentId === conn.pieceId && n.role === 'snout'
            );
            if (
              options.showEyes &&
              !hasGlasses &&
              q === 0 &&
              (conn.role === 'head' ||
                (!hasSeparateHeadPiece && conn.role === 'body' && entry.full.headRegion !== null))
            ) {
              this.addSafetyEyes(
                qMat,
                entry.full,
                entry.visibleCount,
                entry.piece.rounds.length,
                options.eyeStyle,
                entry.full.headRegion,
                entry.piece.eyeRowRange,
                entry.piece.eyebrowColorHex,
                entry.piece.eyeStitchSeparation,
                entry.piece.eyebrowRowRange,
                entry.piece.eyebrowWidthStitches
              );
              this.addSafetyNose(qMat, entry.full, entry.piece, entry.visibleCount);
              if (entry.piece.mouthColorHex && !hasChildSnout) {
                this.addHeadMouth(qMat, entry.full, entry.piece, entry.visibleCount, entry.full.headRegion);
              }
            }
          }
          continue;
        }

        const pFull = parentEntry.full;
        const pEffectiveH = conn.zone === 'arriba' ? pFull.height : pFull.torsoHeight;
        const pLocalToWorld = (v: THREE.Vector3) => v.clone().applyMatrix4(parentMatrix);
        const pNormToWorld = (n: THREE.Vector3) =>
          n.clone().transformDirection(parentMatrix).normalize();

        // Generic crocheted scarf / collar wrapped around neck or waist
        if (conn.shapeMode === 'bufanda' || conn.zone === 'cuello') {
          const scarfGrp = this.addCrochetedScarf(
            entry.piece,
            entry.visibleCount,
            pFull,
            parentMatrix,
            conn,
            options.renderMode
          );
          this.tagAssemblyObject(scarfGrp, pieceMeta);
          worldMatricesById.set(conn.pieceId, parentMatrix.clone());
          if (options.renderMode === 'connections') {
            const neckWorld = pLocalToWorld(
              new THREE.Vector3(0, Math.min(pFull.height, conn.heightRatio * pFull.torsoHeight), 0)
            );
            this.addConnectionMarker(neckWorld, neckWorld.clone().add(new THREE.Vector3(0, 0.25, 0)), false);
          }
          continue;
        }

        // Generic radial floral crown / sunflower halo / lion mane layers
        if (conn.shapeMode === 'corona-floral') {
          const layerIdx = crownLayerByParent.get(parentEntry.piece.id) ?? 0;
          crownLayerByParent.set(parentEntry.piece.id, layerIdx + 1);
          const crownMesh = this.addFloralCrown(
            entry.piece,
            entry.visibleCount,
            pFull,
            parentMatrix,
            conn,
            options.renderMode,
            layerIdx,
            this.currentPuffScale
          );
          this.tagAssemblyObject(crownMesh, pieceMeta);
          worldMatricesById.set(conn.pieceId, parentMatrix.clone());
          if (options.renderMode === 'connections') {
            const cWorld = pLocalToWorld(
              new THREE.Vector3(pFull.centroidX, conn.heightRatio * pFull.height, pFull.centroidZ)
            );
            this.addConnectionMarker(cWorld, cWorld.clone().add(new THREE.Vector3(0, 0, -0.5)), false);
          }
          continue;
        }

        // Generic crocheted hair wig & spiky layered bangs
        if (conn.shapeMode === 'peluca') {
          const wigGrp = this.addHairWig(entry.piece, entry.visibleCount, pFull, parentMatrix, options.renderMode);
          this.tagAssemblyObject(wigGrp, pieceMeta);
          worldMatricesById.set(conn.pieceId, parentMatrix.clone());
          continue;
        }

        // Generic front glasses / sunglasses with bridge and side temples
        if (conn.shapeMode === 'gafas') {
          const glassesGrp = this.addGlasses(
            entry.piece,
            entry.visibleCount,
            pFull,
            parentMatrix,
            conn,
            options.renderMode
          );
          this.tagAssemblyObject(glassesGrp, pieceMeta);
          worldMatricesById.set(conn.pieceId, parentMatrix.clone());
          continue;
        }

        // ZONE: abajo (sentado horizontal forward, 1 centered, 2 biped, 4 quadruped, 3+/8 radial)
        if (conn.zone === 'abajo') {
          const qty = entry.piece.quantity;
          const legAnchorY = pEffectiveH * 0.08;
          const parentBottomWorld = pLocalToWorld(new THREE.Vector3(0, legAnchorY, 0));

          if (conn.joinType === 'sentado') {
            const halfThick = entry.full.maxRadius * (conn.shapeMode === 'plana' ? 0.42 : 0.72);
            const lowerSurf = this.sampleParentSurface(
              pFull,
              Math.max(0.2, halfThick * 1.2),
              Math.PI / 2
            );
            const lowerR = Math.max(
              0.65,
              Math.hypot(lowerSurf.pos.x - pFull.centroidX, lowerSurf.pos.z - pFull.centroidZ)
            );
            const isChunkyHind = entry.full.height <= entry.full.maxRadius * 1.8;
            // Separate seated hind paws respecting their real outer radius so they never collide at belly center
            const sepAz = isChunkyHind
              ? Math.max(0.76, Math.min(1.12, (entry.full.maxRadius * 1.32) / lowerR))
              : Math.max(0.54, Math.min(1.02, (entry.full.maxRadius * 1.18) / lowerR));
            const placements: Array<{ sx: number; sz: number; yaw: number }> =
              qty === 1
                ? [{ sx: 0, sz: 1, yaw: 0 }]
                : qty === 4
                  ? [
                      { sx: -1, sz: 1, yaw: -degToRad(Math.max(12, conn.angleDeg)) },
                      { sx: 1, sz: 1, yaw: degToRad(Math.max(12, conn.angleDeg)) },
                      { sx: -1, sz: -1, yaw: Math.PI + degToRad(conn.angleDeg) },
                      { sx: 1, sz: -1, yaw: Math.PI - degToRad(conn.angleDeg) },
                    ]
                  : [
                      { sx: -1, sz: 1, yaw: -degToRad(Math.max(16, conn.angleDeg)) },
                      { sx: 1, sz: 1, yaw: degToRad(Math.max(16, conn.angleDeg)) },
                    ];

            for (let q = 0; q < placements.length; q += 1) {
              const pl = placements[q];
              const heelSurf = this.sampleParentSurface(
                pFull,
                Math.max(0.18, halfThick * 1.15),
                pl.sx * sepAz + (pl.sz < 0 ? Math.PI : 0)
              );
              const outH = new THREE.Vector3(
                heelSurf.pos.x - pFull.centroidX,
                0,
                heelSurf.pos.z - pFull.centroidZ
              ).normalize();
              const sinkFrac = isChunkyHind ? Math.max(0.38, conn.insertDepth * 0.72) : Math.max(0.18, conn.insertDepth * 0.65);
              const heelLocal = heelSurf.pos
                .clone()
                .addScaledVector(outH, -entry.full.height * sinkFrac);
              const pRef = pLocalToWorld(heelLocal);
              const anchorWorld = new THREE.Vector3(pRef.x, halfThick + 0.01, pRef.z);
              const quat = new THREE.Quaternion().setFromEuler(
                new THREE.Euler(-Math.PI / 2, pl.yaw, 0, 'YXZ')
              );
              const lMat = makeQuatAnchoredTransform(anchorWorld, quat, [0, entry.full.height, 0]);
              if (q === 0) worldMatricesById.set(conn.pieceId, lMat);
              this.appendSolvedPiece(entry.built, lMat, options.renderMode, pieceMeta);
              if (options.renderMode === 'connections') {
                this.addConnectionMarker(parentBottomWorld, anchorWorld, false);
              }
            }
            continue;
          }

          if (qty === 1) {
            const lMat = makeTransform([0, 0, 0], [0, 0, degToRad(conn.angleDeg)]);
            worldMatricesById.set(conn.pieceId, lMat);
            this.appendSolvedPiece(entry.built, lMat, options.renderMode, pieceMeta);
            if (options.renderMode === 'connections') {
              const topWorld = new THREE.Vector3(0, entry.full.height, 0).applyMatrix4(lMat);
              this.addConnectionMarker(parentBottomWorld, topWorld, false);
            }
          } else if (qty === 2) {
            // Use upper thigh rim radius so wide boots or slim anime legs stay tucked cleanly under hips
            const thighR = Math.max(0.25, entry.full.topRingRadius);
            const legTopCount = entry.full.rings[entry.full.rings.length - 1]?.count ?? 0;
            const bodyRound0 = parentEntry.piece.rounds[0];
            const explicitBridge = Math.max(
              entry.piece.legJoinBridgeChains ?? 0,
              parentEntry.piece.legJoinBridgeChains ?? 0
            );
            const inferredBridge =
              explicitBridge === 0 &&
              bodyRound0 &&
              !bodyRound0.isMagicRing &&
              legTopCount > 0 &&
              bodyRound0.producedCount >= 2 * legTopCount - 2
                ? 2
                : 0;
            const bridgeChains = explicitBridge > 0 ? explicitBridge : inferredBridge;
            const bridgeExtra =
              bridgeChains > 0
                ? bridgeChains * STITCH_STYLE_PARAMS[this.currentStyle].stitchWidth * 0.28
                : 0;
            const naturalSpread = Math.max(
              thighR * 0.88,
              Math.min(pFull.maxRadius * 0.44, entry.full.maxRadius * 0.9) + bridgeExtra
            );
            const maxFlushSpread = Math.max(thighR * 0.78, pFull.maxRadius - thighR * 0.96);
            const spreadX = Math.min(naturalSpread, maxFlushSpread);
            const firstMat = makeTransform([-spreadX, 0, 0.06], [0.03, 0, degToRad(conn.angleDeg)]);
            worldMatricesById.set(conn.pieceId, firstMat);
            for (const side of [-1, 1] as const) {
              const lMat = makeTransform(
                [side * spreadX, 0, 0.06],
                [0.03, 0, -side * degToRad(conn.angleDeg)]
              );
              this.appendSolvedPiece(entry.built, lMat, options.renderMode, pieceMeta);
              if (options.renderMode === 'connections') {
                const topWorld = new THREE.Vector3(0, entry.full.height, 0).applyMatrix4(lMat);
                this.addConnectionMarker(parentBottomWorld, topWorld, false);
              }
            }
            if (bridgeChains > 0 && entry.visibleCount > 0 && parentEntry.visibleCount > 0) {
              const legTopColor =
                bodyRound0?.colorHex ??
                entry.built.rings[entry.built.rings.length - 1]?.round.colorHex ??
                '#F5C842';
              const legTopY = Math.max(0.25, entry.full.height * (1 - conn.insertDepth * 0.45));
              this.addLegBodyBridgeMesh(
                spreadX,
                legTopY,
                thighR,
                bridgeChains,
                legTopColor,
                options.renderMode,
                pieceMeta
              );
            }
          } else if (qty === 4) {
            const spreadX = Math.max(entry.full.maxRadius * 1.05, pFull.maxRadius * 0.44);
            const spreadZ = Math.max(entry.full.maxRadius * 1.05, pFull.maxRadius * 0.48);
            const corners: Array<[-1 | 1, -1 | 1]> = [
              [-1, 1],
              [1, 1],
              [-1, -1],
              [1, -1],
            ];
            for (let q = 0; q < corners.length; q += 1) {
              const [sx, sz] = corners[q];
              const lMat = makeTransform(
                [sx * spreadX, 0, sz * spreadZ],
                [sz * 0.03, 0, -sx * degToRad(conn.angleDeg)]
              );
              if (q === 0) worldMatricesById.set(conn.pieceId, lMat);
              this.appendSolvedPiece(entry.built, lMat, options.renderMode, pieceMeta);
              if (options.renderMode === 'connections') {
                const topWorld = new THREE.Vector3(0, entry.full.height, 0).applyMatrix4(lMat);
                this.addConnectionMarker(parentBottomWorld, topWorld, false);
              }
            }
          } else {
            const tilt = degToRad(Math.max(12, conn.angleDeg));
            const attachLocalY = Math.max(entry.full.maxRadius * 0.35, pEffectiveH * 0.14);
            const sink = entry.full.height * conn.insertDepth * 0.55;
            for (let q = 0; q < qty; q += 1) {
              const az = (q / qty) * Math.PI * 2 + Math.PI / qty;
              const surf = this.sampleParentSurface(pFull, attachLocalY, az);
              const worldSurf = pLocalToWorld(surf.pos);
              const radialHorizontal = new THREE.Vector3(Math.sin(az), 0, Math.cos(az));
              const targetRimLocal = radialHorizontal
                .clone()
                .multiplyScalar(Math.min(pFull.maxRadius * 0.62, Math.hypot(surf.pos.x, surf.pos.z) * 0.92));
              targetRimLocal.y = Math.max(surf.pos.y, attachLocalY);
              const rimWorld = pLocalToWorld(targetRimLocal);
              const tipDir = new THREE.Vector3(
                Math.sin(tilt) * radialHorizontal.x,
                -Math.cos(tilt),
                Math.sin(tilt) * radialHorizontal.z
              ).normalize();
              const anchorWorld = rimWorld.clone().addScaledVector(tipDir, -sink);
              const quat = new THREE.Quaternion().setFromUnitVectors(
                new THREE.Vector3(0, -1, 0),
                tipDir
              );
              const lMat = makeQuatAnchoredTransform(anchorWorld, quat, [0, entry.full.height, 0]);
              if (q === 0) worldMatricesById.set(conn.pieceId, lMat);
              this.appendSolvedPiece(entry.built, lMat, options.renderMode, pieceMeta);
              if (options.renderMode === 'connections') {
                this.addConnectionMarker(worldSurf, anchorWorld, false);
              }
            }
          }
          continue;
        }

        // ZONE: frente-abajo (Seated quadruped front legs hugging side-front chest & planted on table)
        if (conn.zone === 'frente-abajo') {
          const sides: Array<-1 | 0 | 1> = entry.piece.quantity === 1 ? [0] : [-1, 1];
          const attachLocalY = Math.max(
            entry.full.height * 0.68,
            Math.min(pEffectiveH * 0.78, conn.heightRatio * pEffectiveH)
          );
          for (let sIdx = 0; sIdx < sides.length; sIdx += 1) {
            const side = sides[sIdx];
            const az = side * 0.58;
            const surf = this.sampleParentSurface(pFull, attachLocalY, az);
            const worldSurf = pLocalToWorld(surf.pos);
            const worldNorm = pNormToWorld(surf.norm);
            const shoulderWorld = worldSurf
              .clone()
              .addScaledVector(worldNorm, -entry.full.maxRadius * 0.38);
            shoulderWorld.y = Math.max(
              entry.full.height * 0.72,
              Math.min(worldSurf.y, entry.full.height * 0.96)
            );
            // Aim paw gently inward & forward onto table y = 0 so front legs hug the chest organically
            const targetFootX = worldSurf.x - side * entry.full.maxRadius * 0.12;
            const targetFootZ = worldSurf.z + Math.max(0.55, entry.full.height * 0.22);
            const legVec = new THREE.Vector3(
              targetFootX - shoulderWorld.x,
              Math.max(0.06, entry.full.maxRadius * 0.24) - shoulderWorld.y,
              targetFootZ - shoulderWorld.z
            ).normalize();
            const quat = new THREE.Quaternion().setFromUnitVectors(
              new THREE.Vector3(0, -1, 0),
              legVec
            );
            const cMat = makeQuatAnchoredTransform(shoulderWorld, quat, [0, entry.full.height, 0]);
            if (sIdx === 0) worldMatricesById.set(conn.pieceId, cMat);
            this.appendSolvedPiece(entry.built, cMat, options.renderMode, pieceMeta);
            if (options.renderMode === 'connections') {
              this.addConnectionMarker(worldSurf, shoulderWorld, false);
            }
          }
          continue;
        }

        // ZONE: arriba (Head on neck dowel, stem/crown on top, flat side accent, or radial ring)
        if (
          conn.zone === 'arriba' &&
          !(entry.piece.quantity === 2 && (conn.role === 'ear' || conn.role === 'horn'))
        ) {
          const isRibbedParent = parentEntry.piece.ribsCount >= 4;
          const localTopY = isRibbedParent ? pFull.height - pFull.height * 0.14 : pFull.height;
          const neckLength = Math.max(pFull.height - pFull.torsoHeight, pFull.height * 0.24);
          const isEmbedded = conn.joinType === 'incrustado';

          let childBottomLocalY: number;
          if (isEmbedded) {
            childBottomLocalY = localTopY - neckLength * conn.insertDepth;
          } else {
            childBottomLocalY = localTopY - entry.full.height * conn.insertDepth;
          }

          const centerTopSibling = graph.nodes.find(
            (n) =>
              n.parentId === conn.parentId &&
              n.zone === 'arriba' &&
              n.pieceId !== conn.pieceId &&
              n.shapeMode !== 'plana' &&
              n.shapeMode !== 'hoja'
          );

          if ((conn.shapeMode === 'plana' || conn.shapeMode === 'hoja') && centerTopSibling) {
            const siblingEntry = entriesById.get(centerTopSibling.pieceId);
            const siblingRadius = siblingEntry ? siblingEntry.full.maxRadius : 0.36;
            const offsetX = Math.max(0.32, siblingRadius * 1.15);
            const accentWorld = pLocalToWorld(
              new THREE.Vector3(offsetX, localTopY - 0.06, 0.05)
            );
            const accentMat = makeTransform(
              [accentWorld.x, accentWorld.y, accentWorld.z],
              [0.08, -0.15, -degToRad(Math.max(20, conn.angleDeg))]
            );
            worldMatricesById.set(conn.pieceId, accentMat);
            this.appendSolvedPiece(entry.built, accentMat, options.renderMode, pieceMeta);
            if (options.renderMode === 'connections') {
              this.addConnectionMarker(
                pLocalToWorld(new THREE.Vector3(0, localTopY, 0)),
                accentWorld,
                false
              );
            }
            continue;
          }

          if (entry.piece.quantity >= 3) {
            const qty = entry.piece.quantity;
            const ringR = Math.max(entry.full.maxRadius * 0.85, pFull.maxRadius * 0.38);
            const tilt = degToRad(Math.max(18, conn.angleDeg));
            for (let q = 0; q < qty; q += 1) {
              const az = (q / qty) * Math.PI * 2;
              const anchorWorld = pLocalToWorld(
                new THREE.Vector3(Math.sin(az) * ringR, childBottomLocalY, Math.cos(az) * ringR)
              );
              const outUp = new THREE.Vector3(
                Math.sin(tilt) * Math.sin(az),
                Math.cos(tilt),
                Math.sin(tilt) * Math.cos(az)
              ).normalize();
              const quat = new THREE.Quaternion().setFromUnitVectors(
                new THREE.Vector3(0, 1, 0),
                outUp
              );
              const qMat = makeQuatAnchoredTransform(anchorWorld, quat, [0, 0, 0]);
              if (q === 0) worldMatricesById.set(conn.pieceId, qMat);
              this.appendSolvedPiece(entry.built, qMat, options.renderMode, pieceMeta);
              if (options.renderMode === 'connections') {
                this.addConnectionMarker(
                  pLocalToWorld(new THREE.Vector3(0, localTopY, 0)),
                  anchorWorld,
                  false
                );
              }
            }
            continue;
          }

          if (entry.piece.quantity === 2) {
            const spreadX = Math.max(entry.full.maxRadius * 1.05, pFull.maxRadius * 0.32);
            for (let sIdx = 0; sIdx < 2; sIdx += 1) {
              const side = sIdx === 0 ? -1 : 1;
              const attachWorld = pLocalToWorld(
                new THREE.Vector3(side * spreadX, childBottomLocalY, 0)
              );
              const cMat = makeTransform(
                [attachWorld.x, attachWorld.y, attachWorld.z],
                [0, 0, -side * degToRad(conn.angleDeg)]
              );
              if (sIdx === 0) worldMatricesById.set(conn.pieceId, cMat);
              this.appendSolvedPiece(entry.built, cMat, options.renderMode, pieceMeta);
              if (options.renderMode === 'connections') {
                this.addConnectionMarker(
                  pLocalToWorld(new THREE.Vector3(0, localTopY, 0)),
                  attachWorld,
                  false
                );
              }
            }
            continue;
          }

          const isHorizChild = entry.full.orientation === 'horizontal';
          const attachLocalY = isHorizChild
            ? localTopY - Math.max(neckLength * conn.insertDepth, entry.full.height * 0.22)
            : childBottomLocalY;
          const attachLocalZ = isHorizChild ? entry.full.height * 0.16 : 0;
          const attachWorld = pLocalToWorld(new THREE.Vector3(0, attachLocalY, attachLocalZ));
          const cMat = makeTransform(
            [attachWorld.x, attachWorld.y, attachWorld.z],
            [isHorizChild ? 0.1 : 0, 0, degToRad(conn.angleDeg)]
          );
          worldMatricesById.set(conn.pieceId, cMat);
          this.parentMetaById.set(conn.pieceId, {
            piece: entry.piece,
            full: entry.full,
            matrix: cMat,
            role: conn.role,
          });
          this.appendSolvedPiece(entry.built, cMat, options.renderMode, pieceMeta);

          const hasGlasses = graph.nodes.some(
            (n) => n.parentId === conn.pieceId && n.shapeMode === 'gafas'
          );
          const hasChildSnout = graph.nodes.some(
            (n) => n.parentId === conn.pieceId && n.role === 'snout'
          );
          if (options.showEyes && conn.role === 'head' && !hasGlasses) {
            this.addSafetyEyes(
              cMat,
              entry.full,
              entry.visibleCount,
              entry.piece.rounds.length,
              options.eyeStyle,
              entry.full.headRegion,
              entry.piece.eyeRowRange,
              entry.piece.eyebrowColorHex,
              entry.piece.eyeStitchSeparation,
              entry.piece.eyebrowRowRange,
              entry.piece.eyebrowWidthStitches
            );
            this.addSafetyNose(cMat, entry.full, entry.piece, entry.visibleCount);
            if (entry.piece.mouthColorHex && !hasChildSnout) {
              this.addHeadMouth(cMat, entry.full, entry.piece, entry.visibleCount, entry.full.headRegion);
            }
          }

          if (options.renderMode === 'connections') {
            const neckBaseWorld = pLocalToWorld(new THREE.Vector3(0, pFull.torsoHeight, 0));
            const neckTipWorld = pLocalToWorld(new THREE.Vector3(0, pFull.height, 0));
            this.addConnectionMarker(
              isEmbedded ? neckBaseWorld : pLocalToWorld(new THREE.Vector3(0, localTopY, 0)),
              attachWorld,
              isEmbedded,
              isEmbedded ? neckTipWorld : undefined
            );
          }
          continue;
        }

        // ZONES: lados, lado-izq, lado-der (Arms, wings, floppy ears, sitting hind legs, upright leaves)
        if (conn.zone === 'lados' || conn.zone === 'lado-izq' || conn.zone === 'lado-der') {
          const targetLocalY = this.resolveParentAttachY(pFull, pEffectiveH, conn);
          const azOffset = this.resolveAzimuthOffset(pFull, targetLocalY, conn);
          const sides: Array<-1 | 1> =
            conn.zone === 'lado-izq'
              ? [-1]
              : conn.zone === 'lado-der'
                ? [1]
                : entry.piece.quantity === 2
                  ? [-1, 1]
                  : [1];
          const isFlatDiskEar =
            conn.role === 'ear' &&
            (conn.shapeMode === 'plana' || entry.full.height < entry.full.maxRadius * 0.72);
          const isLowerSittingLeg =
            conn.role === 'leg' &&
            pFull.orientation !== 'horizontal' &&
            targetLocalY < pFull.height * 0.42;

          for (let sIdx = 0; sIdx < sides.length; sIdx += 1) {
            const side = sides[sIdx];
            const az = side * (Math.PI / 2) + (sides.length === 2 ? side * azOffset : azOffset);
            const surf =
              pFull.orientation === 'horizontal'
                ? this.sampleHorizontalParentSurface(pFull, conn, side)
                : this.sampleParentSurface(pFull, targetLocalY, az);
            const worldSurf = pLocalToWorld(surf.pos);
            const worldNorm = pNormToWorld(surf.norm);

            let cMat: THREE.Matrix4;
            let anchorWorld: THREE.Vector3;

            let pieceToRender = entry.built;

            if (conn.shapeMode === 'hoja') {
              // Upright leaf sprouts gracefully upward & outward from stem base [0, 0, 0]
              anchorWorld = worldSurf.clone().addScaledVector(worldNorm, -0.05);
              const rot: [number, number, number] = [
                0.08,
                -side * 0.16,
                -side * degToRad(Math.max(24, conn.angleDeg)),
              ];
              cMat = makeAnchoredTransform(anchorWorld, rot, [0, 0, 0]);
            } else if (isFlatDiskEar) {
              // Flat oval/disk ear drapes smoothly downward along the cheek using an explicit det=+1 basis
              let minX = Infinity;
              let maxX = -Infinity;
              let minZ = Infinity;
              let maxZ = -Infinity;
              for (let i = 0; i < entry.full.nodeCount; i += 1) {
                const px = entry.full.positions[i * 3];
                const pz = entry.full.positions[i * 3 + 2];
                if (px < minX) minX = px;
                if (px > maxX) maxX = px;
                if (pz < minZ) minZ = pz;
                if (pz > maxZ) maxZ = pz;
              }
              const spanX = Math.max(0.2, maxX - minX);
              const spanZ = Math.max(0.2, maxZ - minZ);
              const cxEar = (minX + maxX) * 0.5;
              const czEar = (minZ + maxZ) * 0.5;
              const cyEar = entry.full.height * 0.5;

              anchorWorld = worldSurf.clone().addScaledVector(worldNorm, -0.04);
              const drape = degToRad(Math.max(14, Math.min(28, Math.abs(conn.angleDeg) || 18)));
              const downDir = new THREE.Vector3(
                side * Math.sin(drape),
                -Math.cos(drape),
                0.14
              ).normalize();
              const outNormal = new THREE.Vector3(
                side * Math.cos(drape),
                Math.sin(drape),
                -0.10
              ).normalize();
              outNormal.addScaledVector(downDir, -outNormal.dot(downDir)).normalize();

              let e1: THREE.Vector3;
              const e2 = outNormal;
              let e3: THREE.Vector3;
              let pivot: [number, number, number];
              if (spanZ > spanX) {
                e3 = downDir;
                e1 = new THREE.Vector3().crossVectors(e2, e3).normalize();
                pivot = [cxEar, cyEar, minZ + spanZ * 0.14];
              } else {
                e1 = side === 1 ? downDir.clone() : downDir.clone().negate();
                e3 = new THREE.Vector3().crossVectors(e1, e2).normalize();
                pivot = [side === 1 ? minX + spanX * 0.14 : maxX - spanX * 0.14, cyEar, czEar];
              }
              const rMat = new THREE.Matrix4().makeBasis(e1, e2, e3);
              const tPivot = new THREE.Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2]);
              const tWorld = new THREE.Matrix4().makeTranslation(
                anchorWorld.x,
                anchorWorld.y,
                anchorWorld.z
              );
              cMat = tWorld.multiply(rMat).multiply(tPivot);
            } else if (isLowerSittingLeg) {
              // Lower sitting hind legs extend forward-outward (+Z, ±X) in a seated V along the floor
              const rawSink = entry.full.height * conn.insertDepth * 0.25;
              const sink = Math.min(rawSink, pFull.maxRadius * 0.18);
              anchorWorld = worldSurf.clone().addScaledVector(worldNorm, -sink);
              const sitQuat = new THREE.Quaternion().setFromEuler(
                new THREE.Euler(-1.28, side * 0.42, side * 0.12, 'YXZ')
              );
              cMat = makeQuatAnchoredTransform(anchorWorld, sitQuat, [0, entry.full.height, 0]);
            } else if (conn.shapeMode === 'plana' || conn.shapeMode === 'filas') {
              const sink = entry.full.height * conn.insertDepth * 0.28;
              anchorWorld = worldSurf.clone().addScaledVector(worldNorm, -sink);
              const rot: [number, number, number] = [
                0.08,
                -side * 0.12,
                side * (Math.PI / 2 + degToRad(conn.angleDeg)),
              ];
              cMat = makeAnchoredTransform(anchorWorld, rot, [0, entry.full.height, 0]);
            } else {
              const absAng = Math.abs(conn.angleDeg);
              const signAng = Math.sign(conn.angleDeg) || 1;
              const bendT = Math.max(0, Math.min(1, (absAng - 85) / 22));
              const bendWeight = bendT * bendT * (3 - 2 * bendT);

              const rawSink = entry.full.height * conn.insertDepth * 0.22;
              const maxSafeSink = Math.min(entry.full.maxRadius * 0.55, pFull.maxRadius * 0.16);
              const sink = Math.min(rawSink, maxSafeSink) * (1 - 0.55 * bendWeight);

              if (bendWeight > 0.01) {
                const horizNorm = new THREE.Vector3(worldNorm.x, 0, worldNorm.z);
                if (horizNorm.lengthSq() > 1e-4) {
                  horizNorm.normalize();
                } else {
                  horizNorm.set(side, 0, 0);
                }
                anchorWorld = worldSurf.clone().addScaledVector(horizNorm, -sink);
              } else {
                anchorWorld = worldSurf.clone().addScaledVector(worldNorm, -sink);
              }

              const shoulderDeg = absAng <= 95 ? absAng : 95 + (absAng - 95) * 0.12;
              const elbowExtraDeg = (absAng - shoulderDeg) * 1.45 * bendWeight;
              const shoulderRotZ = side * signAng * degToRad(shoulderDeg);
              const shoulderRotY = -side * signAng * 0.24 * bendWeight;
              const shoulderRotX = -0.14 * (1 - bendWeight) + 0.18 * bendWeight;
              const elbowBendZ = side * signAng * degToRad(elbowExtraDeg);
              const elbowBendX = -0.42 * bendWeight;
              const shoulderQuat = new THREE.Quaternion().setFromEuler(
                new THREE.Euler(shoulderRotX, shoulderRotY, shoulderRotZ, 'YXZ')
              );
              cMat = makeQuatAnchoredTransform(anchorWorld, shoulderQuat, [0, entry.full.height, 0]);
              if (bendWeight > 0.01) {
                pieceToRender = bendSolvedLimb(entry.built, elbowBendZ, elbowBendX);
              }
            }

            if (sIdx === 0) {
              worldMatricesById.set(conn.pieceId, cMat);
            }
            this.appendSolvedPiece(pieceToRender, cMat, options.renderMode, pieceMeta);

            if (options.renderMode === 'connections') {
              this.addConnectionMarker(worldSurf, anchorWorld, conn.joinType === 'incrustado');
            }
          }
          continue;
        }

        // ZONE: superior-lados (Horns, antennae, ossicones, flat dog/cat/bear ears on upper crown)
        if (
          conn.zone === 'superior-lados' ||
          (conn.zone === 'arriba' &&
            entry.piece.quantity === 2 &&
            (conn.role === 'ear' || conn.role === 'horn'))
        ) {
          const targetLocalY = this.resolveParentAttachY(pFull, pEffectiveH, conn);
          const azOffset = this.resolveAzimuthOffset(pFull, targetLocalY, conn);
          const sides: Array<-1 | 0 | 1> = entry.piece.quantity === 2 ? [-1, 1] : [0];
          const isHorizHead = pFull.orientation === 'horizontal';
          const isEar = conn.role === 'ear' || conn.shapeMode === 'filas';
          const parentLatR = isHorizHead
            ? Math.max(0.5, pFull.lateralRadius || pFull.height * 0.5)
            : pFull.maxRadius;

          for (let sIdx = 0; sIdx < sides.length; sIdx += 1) {
            const side = sides[sIdx];
            let crownLocal: THREE.Vector3;

            let earNormLocal: THREE.Vector3 | null = null;
            if (isHorizHead) {
              // Find closest actual skull surface node so ears always sit 100% flush with zero floating gap
              const targetX = pFull.centroidX + side * parentLatR * (isEar ? 0.72 : 0.34);
              const targetY = pFull.height * (isEar ? 0.88 : 0.9);
              const targetZ = pFull.centroidZ - parentLatR * 0.24;
              let bestIdx = 0;
              let bestDistSq = Infinity;
              for (let i = 0; i < pFull.nodeCount; i += 1) {
                const px = pFull.positions[i * 3];
                const py = pFull.positions[i * 3 + 1];
                const pz = pFull.positions[i * 3 + 2];
                if (side !== 0 && (px - pFull.centroidX) * side < 0) continue;
                const dx = px - targetX;
                const dy = py - targetY;
                const dz = pz - targetZ;
                const d2 = dx * dx + dy * dy + dz * dz;
                if (d2 < bestDistSq) {
                  bestDistSq = d2;
                  bestIdx = i;
                }
              }
              crownLocal = new THREE.Vector3(
                pFull.positions[bestIdx * 3],
                pFull.positions[bestIdx * 3 + 1],
                pFull.positions[bestIdx * 3 + 2]
              );
            } else if (isEar) {
              const surf = this.sampleParentSurface(
                pFull,
                targetLocalY,
                side * Math.PI * 0.5 + side * azOffset
              );
              crownLocal = new THREE.Vector3(surf.pos.x, surf.pos.y, surf.pos.z - 0.04);
              earNormLocal = surf.norm.clone();
            } else {
              const xOffset = side * parentLatR * 0.34;
              const baseAz =
                side === 0
                  ? 0
                  : Math.asin(Math.min(0.85, Math.abs(xOffset) / Math.max(0.4, parentLatR))) * side;
              const az = baseAz + (side === 0 ? azOffset : side * azOffset);
              const surf = this.sampleParentSurface(pFull, targetLocalY, az);
              crownLocal = new THREE.Vector3(
                azOffset ? surf.pos.x : xOffset,
                Math.max(surf.pos.y, conn.attachRowRange ? targetLocalY : pFull.height * 0.91),
                azOffset ? surf.pos.z : -0.06
              );
            }

            const worldSurf = pLocalToWorld(crownLocal);
            let anchorWorld: THREE.Vector3;
            if (!isHorizHead && isEar && earNormLocal) {
              const worldNorm = pNormToWorld(earNormLocal);
              const earSink = Math.min(
                entry.full.height * conn.insertDepth * 0.28,
                entry.full.maxRadius * 0.24
              );
              anchorWorld = worldSurf.clone().addScaledVector(worldNorm, -earSink);
            } else {
              const sink = entry.full.height * conn.insertDepth * (isHorizHead ? 0.42 : 0.38);
              anchorWorld = worldSurf.clone().add(new THREE.Vector3(0, -sink, 0));
            }

            let cMat: THREE.Matrix4;
            if (conn.shapeMode === 'filas' && entry.full.rings.length > 0) {
              const firstCount = entry.full.rings[0].count;
              const lastCount = entry.full.rings[entry.full.rings.length - 1].count;
              const rawAngle = Math.abs(conn.angleDeg || 35);
              if (firstCount > lastCount) {
                // Wide base at row 0 -> narrow tip at last row: pivot at [0,0,0], tip extends +Y
                const rot: [number, number, number] = [
                  isHorizHead ? 0.18 : 0.08,
                  -side * 0.22,
                  -side * degToRad(rawAngle),
                ];
                cMat = makeAnchoredTransform(anchorWorld, rot, [0, 0, 0]);
              } else {
                // Narrow start at row 0 -> wide rounded flap at last row (e.g. Pitbull PDF ear): pivot at top edge [0,H,0]
                const isFloppy = rawAngle >= 45;
                const foldRad = isFloppy
                  ? degToRad(Math.min(62, Math.max(30, rawAngle - 16)))
                  : degToRad(Math.min(34, rawAngle));
                const rot: [number, number, number] = [
                  isHorizHead ? (isFloppy ? 0.24 : 0.14) : 0.08,
                  -side * (isFloppy ? 0.34 : 0.28),
                  isFloppy ? side * foldRad : side * (Math.PI - foldRad),
                ];
                cMat = makeAnchoredTransform(
                  isFloppy ? worldSurf.clone().add(new THREE.Vector3(0, 0.06, 0)) : anchorWorld,
                  rot,
                  [0, entry.full.height, 0]
                );
              }
            } else {
              const rot: [number, number, number] = [
                -0.06,
                0,
                side * (Math.PI - degToRad(conn.angleDeg)),
              ];
              cMat = makeAnchoredTransform(anchorWorld, rot, [0, entry.full.height, 0]);
            }
            if (sIdx === 0) {
              worldMatricesById.set(conn.pieceId, cMat);
            }
            const earToRender =
              conn.joinType === 'cosido' &&
              conn.shapeMode !== 'filas' &&
              entry.built.rings.length === entry.full.rings.length
                ? conformOpenRimToParent(entry.built, cMat, pFull, parentMatrix, (p, y, az) =>
                    this.sampleParentSurface(p, y, az)
                  )
                : entry.built;
            this.appendSolvedPiece(earToRender, cMat, options.renderMode, pieceMeta);

            if (options.renderMode === 'connections') {
              this.addConnectionMarker(worldSurf, anchorWorld, false);
            }
          }
          continue;
        }

        // ZONES: frente, frente-izq, frente-der, atras (Patches, cheeks, spots, snout, tail, spines)
        const baseLocalY = this.resolveParentAttachY(pFull, pEffectiveH, conn);
        const baseAzOffset = this.resolveAzimuthOffset(pFull, baseLocalY, conn);
        const baseAzimuth =
          (conn.zone === 'atras'
            ? Math.PI
            : conn.zone === 'frente-izq'
              ? -0.45
              : conn.zone === 'frente-der'
                ? 0.22
                : 0) + baseAzOffset;

        if (conn.joinType === 'parche' || conn.role === 'spot') {
          const qty = entry.piece.quantity;
          const sizeRatio = entry.full.maxRadius / Math.max(0.6, pFull.maxRadius);
          const angularSpread = Math.min(0.95, Math.max(0.38, sizeRatio * 1.85));
          const verticalSpread = Math.min(0.28, Math.max(0.13, sizeRatio * 0.65));

          for (let q = 0; q < qty; q += 1) {
            let patchY = baseLocalY;
            let az = baseAzimuth;

            if (qty === 2 && conn.zone === 'frente') {
              // Tight central pair for twin snout pads (HOCICO ×2), wide pair for blush cheeks
              az = (q === 0 ? -1 : 1) * (conn.role === 'snout' ? 0.24 : 0.76) + baseAzOffset;
            } else if (qty > 1) {
              const theta =
                qty <= 5
                  ? (q / qty) * Math.PI * 2 + (baseAzimuth >= 0 ? 0.4 : -0.4)
                  : q * 2.399963229728653 + (baseAzimuth >= 0 ? 0.35 : -0.35);
              const radialFrac = qty <= 5 ? 0.82 : Math.sqrt((q + 0.55) / qty);
              az = baseAzimuth + Math.cos(theta) * angularSpread * radialFrac;
              const baseRatio = baseLocalY / Math.max(0.2, pEffectiveH);
              const hR = Math.max(
                0.15,
                Math.min(0.92, baseRatio + Math.sin(theta) * verticalSpread * radialFrac)
              );
              patchY = hR * pEffectiveH;
            }

            const surf = this.sampleParentSurface(pFull, patchY, az);
            const patchR = entry.full.maxRadius;
            const horizR = Math.max(
              0.5,
              Math.hypot(surf.pos.x - pFull.centroidX, surf.pos.z - pFull.centroidZ)
            );
            const smoothNormLocal = surf.norm.clone().multiplyScalar(4);
            const rimSamples: THREE.Vector3[] = [];
            for (let k = 0; k < 8; k += 1) {
              const phi = (k / 8) * Math.PI * 2;
              const sY = Math.max(
                0.04 * pFull.height,
                Math.min(0.96 * pFull.height, patchY + Math.sin(phi) * patchR * 0.78)
              );
              const sAz = az + (Math.cos(phi) * patchR * 0.78) / horizR;
              const rSurf = this.sampleParentSurface(pFull, sY, sAz);
              rimSamples.push(rSurf.pos);
              smoothNormLocal.add(rSurf.norm);
            }
            smoothNormLocal.normalize();

            let maxRimDot = -Infinity;
            const delta = new THREE.Vector3();
            for (const rPos of rimSamples) {
              delta.subVectors(rPos, surf.pos);
              const d = delta.dot(smoothNormLocal);
              if (d > maxRimDot) maxRimDot = d;
            }
            const baseClear = entry.full.rings.length <= 1 ? 0.095 : 0.13;
            const minClear = 0.088;
            const clearance = Math.min(0.28, Math.max(minClear, baseClear + Math.max(0, maxRimDot)));
            const worldSurf = pLocalToWorld(surf.pos);
            const worldNorm = pNormToWorld(smoothNormLocal);
            const anchorWorld = worldSurf.clone().addScaledVector(worldNorm, clearance);
            const quat = new THREE.Quaternion().setFromUnitVectors(
              new THREE.Vector3(0, -1, 0),
              worldNorm
            );
            const sMat = makeQuatAnchoredTransform(anchorWorld, quat, [0, 0, 0]);
            if (q === 0) {
              worldMatricesById.set(conn.pieceId, sMat);
            }
            this.appendSolvedPiece(entry.built, sMat, options.renderMode, pieceMeta);
            if (options.renderMode === 'connections') {
              this.addConnectionMarker(worldSurf, anchorWorld, false);
            }
          }
          continue;
        }

        // Multiple back appendages distributed vertically (e.g. dino spines / dorsal plates)
        if (conn.zone === 'atras' && entry.piece.quantity > 1) {
          const qty = entry.piece.quantity;
          const centerRatio = baseLocalY / Math.max(0.2, pEffectiveH);
          const hStart = Math.max(0.18, centerRatio - 0.22);
          const hEnd = Math.min(0.92, centerRatio + 0.22);
          for (let q = 0; q < qty; q += 1) {
            const t = qty === 1 ? 0.5 : q / (qty - 1);
            const hR = hStart + (hEnd - hStart) * t;
            const surf = this.sampleParentSurface(pFull, hR * pEffectiveH, baseAzimuth);
            const worldSurf = pLocalToWorld(surf.pos);
            const worldNorm = pNormToWorld(surf.norm);
            const sink = entry.full.height * conn.insertDepth * 0.6;
            const anchorWorld = worldSurf.clone().addScaledVector(worldNorm, -sink);
            const quat = new THREE.Quaternion().setFromUnitVectors(
              new THREE.Vector3(0, -1, 0),
              worldNorm
            );
            const sMat = makeQuatAnchoredTransform(anchorWorld, quat, [0, entry.full.height, 0]);
            if (q === 0) worldMatricesById.set(conn.pieceId, sMat);
            this.appendSolvedPiece(entry.built, sMat, options.renderMode, pieceMeta);
            if (options.renderMode === 'connections') {
              this.addConnectionMarker(worldSurf, anchorWorld, conn.joinType === 'incrustado');
            }
          }
          continue;
        }

        // Case 1: Horizontal child (e.g. nose-first Dachshund head) attached to frente
        if (
          entry.full.orientation === 'horizontal' &&
          (conn.zone === 'frente' || conn.zone === 'frente-izq' || conn.zone === 'frente-der')
        ) {
          let childMinZ = Infinity;
          for (let i = 0; i < entry.full.nodeCount; i += 1) {
            const pz = entry.full.positions[i * 3 + 2];
            if (pz < childMinZ) childMinZ = pz;
          }
          if (!Number.isFinite(childMinZ)) childMinZ = -0.5;

          let worldSurf: THREE.Vector3;
          let anchorWorld: THREE.Vector3;
          if (pFull.orientation === 'horizontal') {
            const hSurf = this.sampleHorizontalParentSurface(pFull, conn, 0);
            const chestY = Math.max(hSurf.pos.y, pFull.height * Math.max(0.70, conn.heightRatio));
            worldSurf = pLocalToWorld(new THREE.Vector3(hSurf.pos.x, chestY, hSurf.pos.z));
            anchorWorld = worldSurf.clone().add(
              new THREE.Vector3(
                0,
                -entry.full.height * conn.insertDepth * 0.35,
                -entry.full.height * conn.insertDepth * 0.25
              )
            );
          } else {
            const vSurf = this.sampleParentSurface(pFull, baseLocalY, baseAzimuth);
            worldSurf = pLocalToWorld(vSurf.pos);
            const worldNorm = pNormToWorld(vSurf.norm);
            anchorWorld = worldSurf
              .clone()
              .addScaledVector(worldNorm, -entry.full.height * conn.insertDepth * 0.3);
          }
          const pivotZ = pFull.orientation === 'horizontal' ? childMinZ * 0.32 : childMinZ * 0.35;
          const cMat = makeAnchoredTransform(
            anchorWorld,
            [0.06, 0, degToRad(conn.angleDeg)],
            [0, entry.full.height * 0.16, pivotZ]
          );
          worldMatricesById.set(conn.pieceId, cMat);
          this.parentMetaById.set(conn.pieceId, {
            piece: entry.piece,
            full: entry.full,
            matrix: cMat,
            role: conn.role,
          });
          this.appendSolvedPiece(entry.built, cMat, options.renderMode, pieceMeta);

          const hasGlasses = graph.nodes.some(
            (n) => n.parentId === conn.pieceId && n.shapeMode === 'gafas'
          );
          const hasChildSnout = graph.nodes.some(
            (n) => n.parentId === conn.pieceId && n.role === 'snout'
          );
          if (options.showEyes && conn.role === 'head' && !hasGlasses) {
            this.addSafetyEyes(
              cMat,
              entry.full,
              entry.visibleCount,
              entry.piece.rounds.length,
              options.eyeStyle,
              entry.full.headRegion,
              entry.piece.eyeRowRange,
              entry.piece.eyebrowColorHex,
              entry.piece.eyeStitchSeparation,
              entry.piece.eyebrowRowRange,
              entry.piece.eyebrowWidthStitches
            );
            this.addSafetyNose(cMat, entry.full, entry.piece, entry.visibleCount);
            if (entry.piece.mouthColorHex && !hasChildSnout) {
              this.addHeadMouth(
                cMat,
                entry.full,
                entry.piece,
                entry.visibleCount,
                entry.full.headRegion
              );
            }
          }
          if (options.renderMode === 'connections') {
            this.addConnectionMarker(worldSurf, anchorWorld, conn.joinType === 'incrustado');
          }
          continue;
        }

        // Case 2: Paired pieces (quantity === 2) on frente (e.g. front paws/arms, twin snout/tusks)
        if (entry.piece.quantity === 2 && conn.zone === 'frente') {
          const spreadAz = Math.min(
            0.76,
            Math.max(
              0.46,
              Math.asin(
                Math.min(0.82, (entry.full.maxRadius * 1.32) / Math.max(0.5, pFull.maxRadius))
              )
            )
          );
          const isLimb = conn.role === 'arm' || conn.role === 'leg';
          const isLowerSitting = baseLocalY < pFull.height * 0.42;
          for (let sIdx = 0; sIdx < 2; sIdx += 1) {
            const side: -1 | 1 = sIdx === 0 ? -1 : 1;
            const az = side * spreadAz + side * baseAzOffset;
            const surf = this.sampleParentSurface(pFull, baseLocalY, az);
            const worldSurf = pLocalToWorld(surf.pos);
            const worldNorm = pNormToWorld(surf.norm);

            let anchorWorld: THREE.Vector3;
            let cMat: THREE.Matrix4;
            if (isLimb) {
              const sink = Math.min(entry.full.height * conn.insertDepth * 0.25, pFull.maxRadius * 0.18);
              anchorWorld = worldSurf.clone().addScaledVector(worldNorm, -sink);
              const limbEuler = isLowerSitting
                ? new THREE.Euler(-1.28, side * 0.32, side * 0.08, 'YXZ')
                : new THREE.Euler(
                    -0.22,
                    side * 0.10,
                    side * degToRad(Math.min(12, Math.abs(conn.angleDeg) * 0.35)),
                    'YXZ'
                  );
              const limbQuat = new THREE.Quaternion().setFromEuler(limbEuler);
              cMat = makeQuatAnchoredTransform(anchorWorld, limbQuat, [0, entry.full.height, 0]);
            } else {
              const outDir = worldNorm.clone().normalize();
              const sink = entry.full.height * conn.insertDepth;
              anchorWorld = worldSurf.clone().addScaledVector(outDir, -sink);
              const quat = new THREE.Quaternion().setFromUnitVectors(
                new THREE.Vector3(0, -1, 0),
                outDir
              );
              cMat = makeQuatAnchoredTransform(anchorWorld, quat, [0, entry.full.height, 0]);
            }
            if (sIdx === 0) worldMatricesById.set(conn.pieceId, cMat);
            this.appendSolvedPiece(entry.built, cMat, options.renderMode, pieceMeta);
            if (options.renderMode === 'connections') {
              this.addConnectionMarker(worldSurf, anchorWorld, conn.joinType === 'incrustado');
            }
          }
          continue;
        }

        // Case 3: Snout / beak / nose (front) or single tail (back, horizontal rump aware + floor-safe clamp)
        const targetLocalY = baseLocalY;
        const isHorizTail = conn.zone === 'atras' && pFull.orientation === 'horizontal';
        const surf = isHorizTail
          ? this.sampleHorizontalParentSurface(pFull, conn, 0)
          : this.sampleParentSurface(pFull, targetLocalY, baseAzimuth);
        const worldSurf = pLocalToWorld(surf.pos);
        const worldNorm = pNormToWorld(surf.norm);
        let outDir = isHorizTail
          ? new THREE.Vector3(0, 0.55, -0.84).normalize()
          : conn.role === 'snout'
            ? new THREE.Vector3(worldNorm.x, worldNorm.y * 0.22, worldNorm.z).normalize()
            : worldNorm.clone();
        const sink = entry.full.height * conn.insertDepth;
        let anchorWorld = worldSurf.clone().addScaledVector(outDir, -sink);
        // Prevent tails from dipping below the table surface (y = 0)
        if (!isHorizTail && conn.zone === 'atras' && anchorWorld.y + outDir.y * entry.full.height < 0.1) {
          outDir = new THREE.Vector3(outDir.x, Math.max(0.2, outDir.y + 0.58), outDir.z).normalize();
          anchorWorld = worldSurf.clone().addScaledVector(outDir, -sink * 0.5);
        }
        const quat = new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, -1, 0),
          outDir
        );
        const cMat = makeQuatAnchoredTransform(anchorWorld, quat, [0, entry.full.height, 0]);
        worldMatricesById.set(conn.pieceId, cMat);
        const frontToRender =
          conn.joinType === 'cosido' &&
          entry.built.rings.length === entry.full.rings.length
            ? conformOpenRimToParent(entry.built, cMat, pFull, parentMatrix, (p, y, az) =>
                this.sampleParentSurface(p, y, az)
              )
            : entry.built;
        this.appendSolvedPiece(frontToRender, cMat, options.renderMode, pieceMeta);
        if (conn.role === 'snout' && (entry.piece.noseColorHex || entry.piece.noseRowRange || entry.piece.mouthColorHex)) {
          this.addSnoutDetails(cMat, entry.full, entry.piece, outDir, entry.visibleCount);
        }

        if (options.renderMode === 'connections') {
          this.addConnectionMarker(
            worldSurf,
            localOrigin.copy(anchorWorld),
            conn.joinType === 'incrustado'
          );
        }
      }
    }

    // Position real ground contact shadow catcher, studio vignette, and dynamic shadow camera frustum
    let sceneHeightUnits = 0;
    this.contentGroup.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.contentGroup);
    if (!box.isEmpty()) {
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      sceneHeightUnits = size.y;
      const radius = Math.max(1.8, Math.max(size.x, size.z) * 0.72);
      this.shadowPlane.position.set(center.x, box.min.y - 0.006, center.z);
      this.shadowDisk.scale.set(radius / 4.5, 1, radius / 4.5);
      this.shadowDisk.position.set(center.x, box.min.y - 0.02, center.z);

      const extent = Math.max(5.5, Math.max(size.x, size.y, size.z) * 0.95);
      this.keyLight.target.position.copy(center);
      this.keyLight.target.updateMatrixWorld();
      this.keyLight.position.set(center.x + extent * 1.1, center.y + extent * 1.9, center.z + extent * 1.45);
      const sCam = this.keyLight.shadow.camera;
      sCam.left = -extent;
      sCam.right = extent;
      sCam.top = extent;
      sCam.bottom = -extent;
      sCam.near = 0.5;
      sCam.far = extent * 6.5;
      sCam.updateProjectionMatrix();
    }

    const isMulti = options.selectedPieceId === 'all' && pattern.pieces.length > 1;
    const shouldReframe =
      Boolean(options.reframe) || !this.hasFramedOnce || this.lastViewKey !== viewKey;
    if (shouldReframe) {
      this.lastViewKey = viewKey;
      this.lastIsMultiPiece = isMulti;
      this.frameCamera(isMulti, box);
      this.hasFramedOnce = true;
    }

    return { sceneHeightUnits };
  }

  private frameCamera(isMultiPieceAssembled: boolean, precomputedBox?: THREE.Box3) {
    this.contentGroup.updateMatrixWorld(true);
    const box =
      precomputedBox && !precomputedBox.isEmpty()
        ? precomputedBox
        : new THREE.Box3().setFromObject(this.contentGroup);
    if (box.isEmpty()) {
      this.controls.target.set(0, 2, 0);
      this.camera.position.set(6, 5, 12);
      this.controls.update();
      return;
    }

    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const vFov = (this.camera.fov * Math.PI) / 180;
    const aspect = Math.max(0.5, this.camera.aspect);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const fitY = size.y / (2 * Math.tan(vFov / 2));
    const fitX = Math.max(size.x, size.z) / (2 * Math.tan(hFov / 2));
    const distance =
      Math.max(fitY, fitX, 2) * (isMultiPieceAssembled ? 1.38 : 1.56);

    this.controls.maxDistance = Math.max(60, distance * 2.5);
    const prevDamping = this.controls.enableDamping;
    this.controls.enableDamping = false;
    this.controls.target.copy(center);
    // Warm 3/4 view highlighting stitch relief and front profile
    const dir = new THREE.Vector3(0.42, 0.24, 0.88).normalize();
    this.camera.position.copy(center).addScaledVector(dir, distance);
    this.controls.update();
    this.controls.enableDamping = prevDamping;
  }

  public resetCamera() {
    this.frameCamera(this.lastIsMultiPiece);
  }

  public resize() {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  public dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.clearDynamicContent();
    this.solveCache.clear();
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDownBound);
    this.renderer.domElement.removeEventListener('pointermove', this.onPointerMoveBound);
    this.renderer.domElement.removeEventListener('pointerup', this.onPointerUpBound);
    this.renderer.domElement.removeEventListener('pointercancel', this.onPointerUpBound);
    this.envRT.dispose();
    this.fabricMaterial.dispose();
    this.selectedFabricMaterial.dispose();
    this.xrayMaterial.dispose();
    this.ghostMaterial.dispose();
    this.topoLineMaterial.dispose();
    this.topoNodeGeometry.dispose();
    this.topoNodeMaterial.dispose();
    this.eyeMaterial.dispose();
    this.eyeSocketMaterial.dispose();
    this.eyeWhiteMaterial.dispose();
    this.eyeLashMaterial.dispose();
    this.catchlightMaterial.dispose();
    this.connAnchorGeo.dispose();
    this.connParentMat.dispose();
    this.connChildMat.dispose();
    this.connLineMat.dispose();
    this.connAxisMat.dispose();
    this.shadowPlane.geometry.dispose();
    (this.shadowPlane.material as THREE.Material).dispose();
    this.shadowDisk.geometry.dispose();
    (this.shadowDisk.material as THREE.Material).dispose();
    this.controls.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
