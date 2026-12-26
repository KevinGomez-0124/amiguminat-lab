import * as THREE from 'three';
import type { StitchStyle, YarnFiberId } from '../types/amigurumi';

export interface CrochetTextureAtlas {
  style: StitchStyle;
  fiber: YarnFiberId;
  albedoMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

const TILE_SIZE = 256;
const TILE_COUNT = 4;
const ATLAS_WIDTH = TILE_SIZE * TILE_COUNT;
const ATLAS_HEIGHT = TILE_SIZE;

const atlasCache = new Map<string, CrochetTextureAtlas>();

interface FiberTextureProfile {
  valley: number;
  radiusScale: number;
  twistFreqScale: number;
  twistAmp: number;
  grainAmp: number;
  fuzzAmp: number;
  normalStrength: number;
  aoBase: number;
  aoRange: number;
  roughMax: number;
  roughRange: number;
}

const FIBER_TEXTURE_PROFILES: Record<YarnFiberId, FiberTextureProfile> = {
  algodon: {
    valley: 0.1,
    radiusScale: 1.0,
    twistFreqScale: 1.0,
    twistAmp: 0.11,
    grainAmp: 0.042,
    fuzzAmp: 0.028,
    normalStrength: 3.85,
    aoBase: 0.56,
    aoRange: 0.48,
    roughMax: 0.98,
    roughRange: 0.2,
  },
  chenille: {
    valley: 0.26,
    radiusScale: 1.38,
    twistFreqScale: 0.6,
    twistAmp: 0.04,
    grainAmp: 0.068,
    fuzzAmp: 0.055,
    normalStrength: 2.65,
    aoBase: 0.72,
    aoRange: 0.32,
    roughMax: 0.88,
    roughRange: 0.26,
  },
  macrame: {
    valley: 0.06,
    radiusScale: 1.04,
    twistFreqScale: 1.65,
    twistAmp: 0.2,
    grainAmp: 0.012,
    fuzzAmp: 0.008,
    normalStrength: 4.45,
    aoBase: 0.48,
    aoRange: 0.54,
    roughMax: 0.99,
    roughRange: 0.13,
  },
  acrilico: {
    valley: 0.14,
    radiusScale: 1.12,
    twistFreqScale: 0.9,
    twistAmp: 0.085,
    grainAmp: 0.065,
    fuzzAmp: 0.048,
    normalStrength: 3.35,
    aoBase: 0.62,
    aoRange: 0.42,
    roughMax: 0.97,
    roughRange: 0.15,
  },
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function segmentDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { dist: number; t: number } {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-8) {
    return { dist: Math.hypot(px - ax, py - ay), t: 0 };
  }
  const t = clamp(((px - ax) * vx + (py - ay) * vy) / lenSq, 0, 1);
  return { dist: Math.hypot(px - (ax + vx * t), py - (ay + vy * t)), t };
}

/** Smooth raised yarn strand profile with fiber-specific twist & grain */
function strandHeight(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  radius: number,
  twistFreq = 22,
  profile: FiberTextureProfile = FIBER_TEXTURE_PROFILES.algodon
): number {
  const scaledRadius = radius * profile.radiusScale;
  const { dist, t } = segmentDist(px, py, ax, ay, bx, by);
  if (dist >= scaledRadius) return 0;
  const q = dist / scaledRadius;
  const roundProfile = Math.sqrt(Math.max(0, 1 - q * q));
  const angle = Math.atan2(by - ay, bx - ax);
  const perp =
    (px - (ax + (bx - ax) * t)) * -Math.sin(angle) +
    (py - (ay + (by - ay) * t)) * Math.cos(angle);
  const twist =
    profile.twistAmp *
    Math.sin(t * twistFreq * profile.twistFreqScale + (perp / scaledRadius) * 4.2);
  const grain = woolNoise(px * 240, py * 240) * profile.grainAmp;
  return clamp(roundProfile * (0.95 + twist) + grain * roundProfile, 0, 1.06);
}

/** Deterministic subtle wool fiber micro-noise */
function woolNoise(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return (s - Math.floor(s)) * 2 - 1;
}

function sampleTileHeight(
  tileIdx: number,
  u: number,
  v: number,
  style: StitchStyle,
  profile: FiberTextureProfile
): number {
  let h = profile.valley;

  const drawTopChain = (yBase: number, r: number) => {
    h = Math.max(h, strandHeight(u, v, 0.02, yBase, 0.5, yBase + 0.09, r, 18, profile) * 0.95);
    h = Math.max(h, strandHeight(u, v, 0.5, yBase + 0.09, 0.98, yBase, r, 18, profile) * 0.97);
    h = Math.max(
      h,
      strandHeight(u, v, 0.12, yBase + 0.06, 0.88, yBase + 0.06, r * 0.58, 16, profile) * 0.78
    );
  };

  const drawBody = (yBot: number, yTop: number, r: number) => {
    if (style === 'X') {
      const backLeg = strandHeight(u, v, 0.18, yBot, 0.83, yTop, r, 22, profile) * 0.88;
      const frontLeg = strandHeight(u, v, 0.17, yTop, 0.82, yBot, r, 22, profile) * 1.03;
      h = Math.max(h, backLeg);
      if (frontLeg > 0.05) {
        h = Math.max(h, 0.22 + frontLeg * 0.78);
      }
      const baseAnchor =
        strandHeight(u, v, 0.28, yBot - 0.02, 0.72, yBot - 0.02, r * 0.72, 14, profile) * 0.76;
      h = Math.max(h, baseAnchor);
    } else {
      const leftLeg = strandHeight(u, v, 0.16, yTop, 0.48, yBot, r * 0.98, 22, profile) * 0.98;
      const rightLeg = strandHeight(u, v, 0.84, yTop, 0.52, yBot, r * 0.98, 22, profile) * 1.0;
      const core = strandHeight(u, v, 0.5, yBot, 0.5, yTop * 0.9, r * 0.82, 18, profile) * 0.62;
      h = Math.max(h, core, leftLeg, rightLeg);
    }
  };

  if (tileIdx === 0) {
    drawBody(0.11, 0.75, 0.235);
    drawTopChain(0.85, 0.155);
    h = Math.max(h, strandHeight(u, v, 0.0, 0.42, 0.22, 0.46, 0.14, 12, profile) * 0.66);
    h = Math.max(h, strandHeight(u, v, 0.78, 0.46, 1.0, 0.42, 0.14, 12, profile) * 0.66);
  } else if (tileIdx === 1) {
    h = Math.max(0.05, profile.valley - 0.01);
    const postLeft = strandHeight(u, v, 0.43, 0.08, 0.47, 0.78, 0.16, 22, profile) * 0.95;
    const postRight = strandHeight(u, v, 0.57, 0.08, 0.53, 0.78, 0.16, 22, profile) * 0.92;
    const wrapBar = strandHeight(u, v, 0.24, 0.48, 0.76, 0.38, 0.135, 14, profile) * 0.98;
    const lowerWrap = strandHeight(u, v, 0.28, 0.2, 0.72, 0.26, 0.115, 12, profile) * 0.78;
    h = Math.max(h, postLeft, postRight, wrapBar, lowerWrap);
    drawTopChain(0.86, 0.125);
  } else if (tileIdx === 2) {
    const ridge1 = strandHeight(u, v, 0.0, 0.14, 1.0, 0.14, 0.145, 22, profile) * 1.04;
    const ridgeShadow = v < 0.24 && v > 0.2 ? -0.06 : 0;
    h = Math.max(h, ridge1) + ridgeShadow;
    drawBody(0.32, 0.76, 0.175);
    drawTopChain(0.86, 0.12);
  } else {
    h = Math.min(0.35, profile.valley + 0.08);
    const braidA = strandHeight(u, v, 0.02, 0.34, 0.54, 0.68, 0.2, 16, profile) * 0.96;
    const braidB = strandHeight(u, v, 0.46, 0.68, 0.98, 0.34, 0.2, 16, profile) * 0.98;
    const braidLower = strandHeight(u, v, 0.05, 0.24, 0.95, 0.24, 0.15, 14, profile) * 0.74;
    h = Math.max(h, braidA, braidB, braidLower);
  }

  h += woolNoise(u * TILE_SIZE, v * TILE_SIZE) * profile.fuzzAmp;
  return clamp(h, 0, 1);
}

function buildAtlas(style: StitchStyle, fiber: YarnFiberId): CrochetTextureAtlas {
  const profile = FIBER_TEXTURE_PROFILES[fiber] ?? FIBER_TEXTURE_PROFILES.algodon;
  const cacheKey = `${style}:${fiber}`;
  const heightField = new Float32Array(ATLAS_WIDTH * ATLAS_HEIGHT);

  for (let tile = 0; tile < TILE_COUNT; tile += 1) {
    const xOffset = tile * TILE_SIZE;
    for (let py = 0; py < ATLAS_HEIGHT; py += 1) {
      const v = 1 - py / (ATLAS_HEIGHT - 1);
      for (let px = 0; px < TILE_SIZE; px += 1) {
        const u = px / (TILE_SIZE - 1);
        heightField[py * ATLAS_WIDTH + (xOffset + px)] = sampleTileHeight(tile, u, v, style, profile);
      }
    }
  }

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = ATLAS_WIDTH;
  albedoCanvas.height = ATLAS_HEIGHT;
  const albedoCtx = albedoCanvas.getContext('2d')!;
  const albedoImg = albedoCtx.createImageData(ATLAS_WIDTH, ATLAS_HEIGHT);

  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = ATLAS_WIDTH;
  normalCanvas.height = ATLAS_HEIGHT;
  const normalCtx = normalCanvas.getContext('2d')!;
  const normalImg = normalCtx.createImageData(ATLAS_WIDTH, ATLAS_HEIGHT);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = ATLAS_WIDTH;
  roughCanvas.height = ATLAS_HEIGHT;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(ATLAS_WIDTH, ATLAS_HEIGHT);

  const sampleH = (x: number, y: number) => {
    const cx = clamp(x, 0, ATLAS_WIDTH - 1);
    const cy = clamp(y, 0, ATLAS_HEIGHT - 1);
    return heightField[cy * ATLAS_WIDTH + cx];
  };

  for (let y = 0; y < ATLAS_HEIGHT; y += 1) {
    for (let x = 0; x < ATLAS_WIDTH; x += 1) {
      const idx = y * ATLAS_WIDTH + x;
      const p4 = idx * 4;
      const h = heightField[idx];

      const shade = Math.round(
        clamp(profile.aoBase + Math.pow(Math.max(0, h), 0.72) * profile.aoRange, 0.45, 1.04) * 255
      );
      albedoImg.data[p4] = shade;
      albedoImg.data[p4 + 1] = shade;
      albedoImg.data[p4 + 2] = shade;
      albedoImg.data[p4 + 3] = 255;

      const tileMinX = Math.floor(x / TILE_SIZE) * TILE_SIZE;
      const tileMaxX = tileMinX + TILE_SIZE - 1;
      const xl = Math.max(tileMinX, x - 1);
      const xr = Math.min(tileMaxX, x + 1);

      const tl = sampleH(xl, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(xr, y - 1);
      const l = sampleH(xl, y);
      const r = sampleH(xr, y);
      const bl = sampleH(xl, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(xr, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * profile.normalStrength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * profile.normalStrength;
      let nx = -dx;
      let ny = dy;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      normalImg.data[p4] = Math.round((nx * 0.5 + 0.5) * 255);
      normalImg.data[p4 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normalImg.data[p4 + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normalImg.data[p4 + 3] = 255;

      const rough = Math.round(
        clamp(profile.roughMax - h * profile.roughRange, 0.55, 0.99) * 255
      );
      roughImg.data[p4] = rough;
      roughImg.data[p4 + 1] = rough;
      roughImg.data[p4 + 2] = rough;
      roughImg.data[p4 + 3] = 255;
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  normalCtx.putImageData(normalImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.ClampToEdgeWrapping;
  albedoMap.wrapT = THREE.ClampToEdgeWrapping;
  albedoMap.anisotropy = 4;
  albedoMap.needsUpdate = true;

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.wrapS = THREE.ClampToEdgeWrapping;
  normalMap.wrapT = THREE.ClampToEdgeWrapping;
  normalMap.anisotropy = 4;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = 4;
  roughnessMap.needsUpdate = true;

  return {
    style,
    fiber,
    albedoMap,
    normalMap,
    roughnessMap,
    dispose: () => {
      albedoMap.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
      atlasCache.delete(cacheKey);
    },
  };
}

export function getCrochetTextureAtlas(
  style: StitchStyle,
  fiber: YarnFiberId = 'algodon'
): CrochetTextureAtlas {
  const key = `${style}:${fiber}`;
  const existing = atlasCache.get(key);
  if (existing) return existing;
  const created = buildAtlas(style, fiber);
  atlasCache.set(key, created);
  return created;
}
