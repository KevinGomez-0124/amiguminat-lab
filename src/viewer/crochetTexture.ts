import * as THREE from 'three';
import type { StitchStyle } from '../types/amigurumi';

export interface CrochetTextureAtlas {
  style: StitchStyle;
  albedoMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

const TILE_SIZE = 256;
const TILE_COUNT = 4;
const ATLAS_WIDTH = TILE_SIZE * TILE_COUNT;
const ATLAS_HEIGHT = TILE_SIZE;

const atlasCache = new Map<StitchStyle, CrochetTextureAtlas>();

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

/** Smooth raised yarn strand profile with subtle helical plies */
function strandHeight(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  radius: number,
  twistFreq = 16
): number {
  const { dist, t } = segmentDist(px, py, ax, ay, bx, by);
  if (dist >= radius) return 0;
  const q = dist / radius;
  const roundProfile = Math.sqrt(Math.max(0, 1 - q * q));
  // Subtle helical yarn twist ridge along strand
  const angle = Math.atan2(by - ay, bx - ax);
  const perp = (px - (ax + (bx - ax) * t)) * -Math.sin(angle) + (py - (ay + (by - ay) * t)) * Math.cos(angle);
  const twist = 0.08 * Math.sin(t * twistFreq + (perp / radius) * 3.8);
  return clamp(roundProfile * (0.94 + twist), 0, 1.05);
}

/** Deterministic subtle wool fiber micro-noise */
function woolNoise(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return (s - Math.floor(s)) * 2 - 1;
}

function sampleTileHeight(tileIdx: number, u: number, v: number, style: StitchStyle): number {
  // Bright, plump base cotton depth so valleys feel softly knitted instead of dark waffle holes
  let h = 0.34;

  // Draw top chain V-head shared by pb, pma/pa, and BLO
  const drawTopChain = (yBase: number, r: number) => {
    h = Math.max(h, strandHeight(u, v, 0.02, yBase, 0.5, yBase + 0.09, r, 14) * 0.94);
    h = Math.max(h, strandHeight(u, v, 0.5, yBase + 0.09, 0.98, yBase, r, 14) * 0.96);
    // Subtle tuck loop wrapping center
    h = Math.max(h, strandHeight(u, v, 0.12, yBase + 0.06, 0.88, yBase + 0.06, r * 0.58, 12) * 0.78);
  };

  // Draw core single crochet body (X = Yarn-Under, V = Yarn-Over)
  const drawBody = (yBot: number, yTop: number, r: number) => {
    if (style === 'X') {
      // Back diagonal leg (lower-left to upper-right)
      const backLeg = strandHeight(u, v, 0.18, yBot, 0.83, yTop, r, 16) * 0.88;
      // Front diagonal leg crossing over (upper-left to lower-right)
      const frontLeg = strandHeight(u, v, 0.17, yTop, 0.82, yBot, r, 16) * 1.02;
      // Slight dip under the crossing for realistic yarn tension
      h = Math.max(h, backLeg);
      if (frontLeg > 0.05) {
        h = Math.max(h, 0.28 + frontLeg * 0.72);
      }
      // Soft base anchor loop
      const baseAnchor = strandHeight(u, v, 0.3, yBot - 0.02, 0.7, yBot - 0.02, r * 0.72, 10) * 0.76;
      h = Math.max(h, baseAnchor);
    } else {
      // Classic Yarn-Over V stitch: two converging legs meeting at bottom center
      const leftLeg = strandHeight(u, v, 0.16, yTop, 0.48, yBot, r * 0.98, 15) * 0.97;
      const rightLeg = strandHeight(u, v, 0.84, yTop, 0.52, yBot, r * 0.98, 15) * 0.99;
      // Slight inner vertical post tucked behind the V
      const core = strandHeight(u, v, 0.5, yBot, 0.5, yTop * 0.9, r * 0.82, 13) * 0.62;
      h = Math.max(h, core, leftLeg, rightLeg);
    }
  };

  if (tileIdx === 0) {
    // Tile 0: pb (plump cotton single crochet X or V)
    drawBody(0.11, 0.75, 0.245);
    drawTopChain(0.84, 0.16);
    // Horizontal connection loops at sides so adjacent stitches interlock cleanly
    h = Math.max(h, strandHeight(u, v, 0.0, 0.42, 0.22, 0.46, 0.145, 8) * 0.68);
    h = Math.max(h, strandHeight(u, v, 0.78, 0.46, 1.0, 0.42, 0.145, 8) * 0.68);
  } else if (tileIdx === 1) {
    // Tile 1: pma / pa (tall twisted vertical post with open valleys)
    h = 0.09; // slightly deeper valley for airy taller stitches
    const postLeft = strandHeight(u, v, 0.43, 0.08, 0.47, 0.78, 0.16, 22) * 0.95;
    const postRight = strandHeight(u, v, 0.57, 0.08, 0.53, 0.78, 0.16, 22) * 0.92;
    const wrapBar = strandHeight(u, v, 0.24, 0.48, 0.76, 0.38, 0.135, 14) * 0.98;
    const lowerWrap = strandHeight(u, v, 0.28, 0.2, 0.72, 0.26, 0.115, 12) * 0.78;
    h = Math.max(h, postLeft, postRight, wrapBar, lowerWrap);
    drawTopChain(0.86, 0.125);
  } else if (tileIdx === 2) {
    // Tile 2: BLO (distinct raised horizontal front-loop ridge along bottom 22%)
    const ridge1 = strandHeight(u, v, 0.0, 0.14, 1.0, 0.14, 0.145, 22) * 1.04;
    const ridgeShadow = v < 0.24 && v > 0.2 ? -0.06 : 0;
    h = Math.max(h, ridge1) + ridgeShadow;
    drawBody(0.32, 0.76, 0.175);
    drawTopChain(0.86, 0.12);
  } else {
    // Tile 3: pd / cad (compact horizontal braided chain)
    h = 0.18;
    const braidA = strandHeight(u, v, 0.02, 0.34, 0.54, 0.68, 0.2, 16) * 0.96;
    const braidB = strandHeight(u, v, 0.46, 0.68, 0.98, 0.34, 0.2, 16) * 0.98;
    const braidLower = strandHeight(u, v, 0.05, 0.24, 0.95, 0.24, 0.15, 14) * 0.74;
    h = Math.max(h, braidA, braidB, braidLower);
  }

  // Organic yarn fuzz micro-grain
  h += woolNoise(u * TILE_SIZE, v * TILE_SIZE) * 0.028;
  return clamp(h, 0, 1);
}

function buildAtlas(style: StitchStyle): CrochetTextureAtlas {
  const heightField = new Float32Array(ATLAS_WIDTH * ATLAS_HEIGHT);

  for (let tile = 0; tile < TILE_COUNT; tile += 1) {
    const xOffset = tile * TILE_SIZE;
    for (let py = 0; py < ATLAS_HEIGHT; py += 1) {
      // Canvas Y=0 is top; UV v=1 is top
      const v = 1 - py / (ATLAS_HEIGHT - 1);
      for (let px = 0; px < TILE_SIZE; px += 1) {
        const u = px / (TILE_SIZE - 1);
        heightField[py * ATLAS_WIDTH + (xOffset + px)] = sampleTileHeight(tile, u, v, style);
      }
    }
  }

  // 1. Albedo grayscale map (0.68..1.00) multiplied by vertex colors
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = ATLAS_WIDTH;
  albedoCanvas.height = ATLAS_HEIGHT;
  const albedoCtx = albedoCanvas.getContext('2d')!;
  const albedoImg = albedoCtx.createImageData(ATLAS_WIDTH, ATLAS_HEIGHT);

  // 2. Normal map (Sobel 3×3 filter)
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = ATLAS_WIDTH;
  normalCanvas.height = ATLAS_HEIGHT;
  const normalCtx = normalCanvas.getContext('2d')!;
  const normalImg = normalCtx.createImageData(ATLAS_WIDTH, ATLAS_HEIGHT);

  // 3. Roughness map (matte wool 0.82..0.96)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = ATLAS_WIDTH;
  roughCanvas.height = ATLAS_HEIGHT;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(ATLAS_WIDTH, ATLAS_HEIGHT);

  const sampleH = (x: number, y: number) => {
    const cx = clamp(x, 0, ATLAS_WIDTH - 1);
    const cy = clamp(y, 0, ATLAS_HEIGHT - 1);
    // Prevent Sobel bleed across tile boundaries
    return heightField[cy * ATLAS_WIDTH + cx];
  };

  const normalStrength = 2.55;

  for (let y = 0; y < ATLAS_HEIGHT; y += 1) {
    for (let x = 0; x < ATLAS_WIDTH; x += 1) {
      const idx = y * ATLAS_WIDTH + x;
      const p4 = idx * 4;
      const h = heightField[idx];

      // Soft ambient occlusion baked into grayscale albedo so cotton reads bright and clean
      const shade = Math.round(clamp(0.83 + h * 0.18, 0.78, 1.0) * 255);
      albedoImg.data[p4] = shade;
      albedoImg.data[p4 + 1] = shade;
      albedoImg.data[p4 + 2] = shade;
      albedoImg.data[p4 + 3] = 255;

      // Clamp X sampling to stay inside the current 256px tile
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

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * normalStrength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * normalStrength;
      // Tangent-space normal (invert dy because canvas Y points downward while UV v points upward)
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

      // Valleys slightly rougher (0.96), raised yarn tops slightly softer (0.82)
      const rough = Math.round(clamp(0.96 - h * 0.14, 0.82, 0.97) * 255);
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
    albedoMap,
    normalMap,
    roughnessMap,
    dispose: () => {
      albedoMap.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
      atlasCache.delete(style);
    },
  };
}

export function getCrochetTextureAtlas(style: StitchStyle): CrochetTextureAtlas {
  const existing = atlasCache.get(style);
  if (existing) return existing;
  const created = buildAtlas(style);
  atlasCache.set(style, created);
  return created;
}
