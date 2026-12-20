import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type {
  HookPresetId,
  ParsedPattern,
  ParsedPiece,
  ParsedRound,
  RenderMode,
  StitchStyle,
} from '../types/amigurumi';
import { normalizeText } from '../parser/crochetParser';
import { getCrochetTextureAtlas, type CrochetTextureAtlas } from './crochetTexture';
import { solveCrochetPiece, type RingSliceInfo, type SolvedPiece } from './crochetTopology';

export interface SceneUpdateOptions {
  selectedPieceId: string | 'all';
  maxRoundsToShow: number;
  showEyes: boolean;
  stitchStyle: StitchStyle;
  renderMode: RenderMode;
  hookPreset: HookPresetId;
  reframe?: boolean;
}

type PieceRole =
  | 'body'
  | 'head'
  | 'leg'
  | 'arm'
  | 'snout'
  | 'ear'
  | 'horn'
  | 'tail'
  | 'stem'
  | 'leaf'
  | 'other';

function detectPieceRole(pieceName: string): PieceRole {
  const norm = normalizeText(pieceName);
  if (/(cuerpo|torso|panza|barriga|calabaza)/.test(norm)) return 'body';
  if (/(cabeza|craneo)/.test(norm)) return 'head';
  if (/(pata|pierna|pie)/.test(norm)) return 'leg';
  if (/(brazo|ala|mano)/.test(norm)) return 'arm';
  if (/(hocico|nariz|trompa|pico)/.test(norm)) return 'snout';
  if (/oreja/.test(norm)) return 'ear';
  if (/(cuern|osicono|antena)/.test(norm)) return 'horn';
  if (/(cola|rabito|rabo)/.test(norm)) return 'tail';
  if (/(tallo|cabito|pedunculo|ramita|palito)/.test(norm)) return 'stem';
  if (/(hoja|hojita)/.test(norm)) return 'leaf';
  return 'other';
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
  const wrapped = wrapFloat(s, count);
  const i0 = Math.floor(wrapped) % count;
  const i1 = (i0 + 1) % count;
  const t = wrapped - Math.floor(wrapped);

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
  if (bodyType === 'pma' || bodyType === 'pa') return 1;
  if (bodyType === 'pd' || bodyType === 'cad') return 3;
  return 0;
}

function mapAtlasUV(tileIdx: number, localU: number, localV: number): [number, number] {
  const padU = 0.005;
  const tileWidth = 0.25;
  const u = tileIdx * tileWidth + padU + localU * (tileWidth - padU * 2);
  const v = 0.01 + localV * 0.98;
  return [u, v];
}

function buildPieceFabricGeometry(solved: SolvedPiece): THREE.BufferGeometry {
  const posArr: number[] = [];
  const normArr: number[] = [];
  const uvArr: number[] = [];
  const colArr: number[] = [];
  const idxArr: number[] = [];

  const color = new THREE.Color();
  const botL = new THREE.Vector3();
  const botR = new THREE.Vector3();
  const topL = new THREE.Vector3();
  const topR = new THREE.Vector3();
  const botLN = new THREE.Vector3();
  const botRN = new THREE.Vector3();
  const topLN = new THREE.Vector3();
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

  // Bottom magic ring cap fan (each wedge uses the exact color of its ring-0 stitch)
  if (solved.hasBottomCap && solved.bottomCapNode >= 0 && solved.rings.length > 0) {
    const r0 = solved.rings[0];
    const centerP = new THREE.Vector3(
      solved.positions[solved.bottomCapNode * 3],
      solved.positions[solved.bottomCapNode * 3 + 1],
      solved.positions[solved.bottomCapNode * 3 + 2]
    );
    const centerN = new THREE.Vector3(0, -1, 0);

    for (let j = 0; j < r0.count; j += 1) {
      const unit = r0.round.stitches[j];
      const hex = unit ? unit.colorHex : r0.round.colorHex;
      color.set(hex);
      const jitter = 1 + (((j * 31) % 5) - 2) * 0.01;
      color.multiplyScalar(jitter);

      sampleRing(solved, r0, j - 0.5, tmpP, tmpN);
      const p1 = tmpP.clone();
      const n1 = tmpN.clone().lerp(centerN, 0.55).normalize();
      sampleRing(solved, r0, j + 0.5, tmpP, tmpN);
      const p2 = tmpP.clone();
      const n2 = tmpN.clone().lerp(centerN, 0.55).normalize();

      const [cu, cv] = mapAtlasUV(0, 0.5, 0.15);
      const [u1, v1] = mapAtlasUV(0, 0.1, 0.85);
      const [u2, v2] = mapAtlasUV(0, 0.9, 0.85);

      const ic = pushVertex(centerP, centerN, cu, cv, color);
      const i1 = pushVertex(p1, n1, u1, v1, color);
      const i2 = pushVertex(p2, n2, u2, v2, color);
      // Downward-facing normal (-Y outward)
      idxArr.push(ic, i1, i2);
    }
  }

  // Continuous 2×2 micro-cell per stitch across every ring r >= 1
  for (let r = 1; r < solved.rings.length; r += 1) {
    const ring = solved.rings[r];
    const prevRing = solved.rings[r - 1];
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
      sampleRing(solved, prevRing, b1, botR, botRN);
      sampleRing(solved, ring, t0, topL, topLN);
      sampleRing(solved, ring, t1, topR, topRN);

      // Subtle sculpted puff in stitch cell center (zero cracks along shared edges)
      const centerPuff =
        bodyType === 'bobble'
          ? 0.165
          : bodyType === 'pd' || bodyType === 'cad'
            ? 0.012
            : bodyType === 'pma' || bodyType === 'pa'
              ? 0.026
              : 0.032;

      const tileIdx = getTileIndex(bodyType, loopMode);
      const cellIndices: number[][] = [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ];

      for (let iv = 0; iv <= 2; iv += 1) {
        const vFrac = iv * 0.5;
        for (let iu = 0; iu <= 2; iu += 1) {
          const uFrac = iu * 0.5;

          bP.lerpVectors(botL, botR, uFrac);
          tP.lerpVectors(topL, topR, uFrac);
          tmpP.lerpVectors(bP, tP, vFrac);

          bN.lerpVectors(botLN, botRN, uFrac);
          tN.lerpVectors(topLN, topRN, uFrac);
          tmpN.lerpVectors(bN, tN, vFrac).normalize();

          let lift = 0;
          if (iu === 1 && iv === 1) {
            lift = centerPuff;
          } else if (loopMode === 'BLO' && iu === 1 && iv === 0) {
            // Subtle crisp horizontal front-loop ridge without breaking seam with adjacent non-BLO stitches
            lift = 0.038;
          } else if (bodyType === 'bobble' && (iu === 1 || iv === 1)) {
            lift = 0.045;
          }

          if (lift !== 0) {
            tmpP.addScaledVector(tmpN, lift);
          }

          const [au, av] = mapAtlasUV(tileIdx, uFrac, vFrac);
          cellIndices[iv][iu] = pushVertex(tmpP, tmpN, au, av, color);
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
  }

  // Optional closed top cap fan when piece finishes decreasing cleanly
  if (solved.hasTopCap && solved.topCapNode >= 0 && solved.rings.length > 0) {
    const lastRing = solved.rings[solved.rings.length - 1];
    const topP = new THREE.Vector3(
      solved.positions[solved.topCapNode * 3],
      solved.positions[solved.topCapNode * 3 + 1],
      solved.positions[solved.topCapNode * 3 + 2]
    );
    const topN = new THREE.Vector3(0, 1, 0);

    for (let j = 0; j < lastRing.count; j += 1) {
      const unit = lastRing.round.stitches[j];
      const hex = unit ? unit.colorHex : lastRing.round.colorHex;
      color.set(hex);
      const jitter = 1 + (((j * 17) % 5) - 2) * 0.01;
      color.multiplyScalar(jitter);

      sampleRing(solved, lastRing, j - 0.5, tmpP, tmpN);
      const p1 = tmpP.clone();
      const n1 = tmpN.clone().lerp(topN, 0.55).normalize();
      sampleRing(solved, lastRing, j + 0.5, tmpP, tmpN);
      const p2 = tmpP.clone();
      const n2 = tmpN.clone().lerp(topN, 0.55).normalize();

      const [cu, cv] = mapAtlasUV(0, 0.5, 0.85);
      const [u1, v1] = mapAtlasUV(0, 0.1, 0.15);
      const [u2, v2] = mapAtlasUV(0, 0.9, 0.15);

      const ic = pushVertex(topP, topN, cu, cv, color);
      const i1 = pushVertex(p1, n1, u1, v1, color);
      const i2 = pushVertex(p2, n2, u2, v2, color);
      // Upward-facing normal (+Y outward)
      idxArr.push(ic, i2, i1);
    }
  }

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
    return { sheen: 0.25, sheenRoughness: 0.85, normalScale: 1.05 };
  }
  if (hookPreset === '4.0mm') {
    return { sheen: 0.88, sheenRoughness: 0.52, normalScale: 1.45 };
  }
  return { sheen: 0.48, sheenRoughness: 0.72, normalScale: 1.25 };
}

function makePieceCacheKey(
  piece: ParsedPiece,
  visibleCount: number,
  stitchStyle: StitchStyle
): string {
  let sig = `${piece.id}|${piece.ribsCount}|${visibleCount}|${stitchStyle}`;
  for (let i = 0; i < visibleCount; i += 1) {
    const r = piece.rounds[i];
    sig += `|${r.roundNumber}:${r.producedCount}:${r.consumedCount}:${r.loopMode}:${r.colorHex}`;
    if (r.stitches.length > 0) {
      // Capture structural or inline loop/color variations compactly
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
  private contentGroup: THREE.Group;
  private shadowDisk: THREE.Mesh;
  private fabricMaterial: THREE.MeshPhysicalMaterial;
  private ghostMaterial: THREE.MeshStandardMaterial;
  private topoLineMaterial: THREE.LineBasicMaterial;
  private topoNodeGeometry: THREE.BufferGeometry;
  private topoNodeMaterial: THREE.MeshBasicMaterial;
  private eyeMaterial: THREE.MeshStandardMaterial;
  private catchlightMaterial: THREE.MeshBasicMaterial;
  private atlas: CrochetTextureAtlas;
  private currentStyle: StitchStyle = 'X';
  private solveCache = new Map<string, SolvedPiece>();
  private rafId: number | null = null;
  private disposed = false;
  private hasFramedOnce = false;
  private lastViewKey = '';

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
    this.renderer.toneMappingExposure = 1.04;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 2.0;
    this.controls.maxDistance = 60;
    this.controls.maxPolarAngle = Math.PI * 0.62;
    this.controls.target.set(0, 3.5, 0);

    // Warm artisanal studio lighting highlighting woven stitch normal relief
    const hemiLight = new THREE.HemisphereLight(0xfffaf4, 0xf2d5cc, 1.05);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff8ed, 1.45);
    keyLight.position.set(9, 15, 13);
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xffe9e2, 0.65);
    fillLight.position.set(-10, 5, 8);
    this.scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xfff0dc, 0.7);
    rimLight.position.set(-6, 10, -14);
    this.scene.add(rimLight);

    // Soft studio ground disk
    const diskGeo = new THREE.CircleGeometry(4.5, 48);
    diskGeo.rotateX(-Math.PI / 2);
    const diskMat = new THREE.MeshBasicMaterial({
      color: 0xf5d5ce,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.shadowDisk = new THREE.Mesh(diskGeo, diskMat);
    this.shadowDisk.position.y = -0.06;
    this.scene.add(this.shadowDisk);

    this.contentGroup = new THREE.Group();
    this.scene.add(this.contentGroup);

    this.atlas = getCrochetTextureAtlas('X');

    this.fabricMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: this.atlas.albedoMap,
      normalMap: this.atlas.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: this.atlas.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
      sheen: 0.48,
      sheenColor: new THREE.Color('#FFF7F2'),
      sheenRoughness: 0.72,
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

    this.eyeMaterial = new THREE.MeshStandardMaterial({
      color: 0x161616,
      roughness: 0.1,
      metalness: 0.18,
    });

    this.catchlightMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });

    this.startLoop();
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
    stitchStyle: StitchStyle
  ): SolvedPiece {
    const key = makePieceCacheKey(piece, visibleRounds.length, stitchStyle);
    const cached = this.solveCache.get(key);
    if (cached) return cached;

    if (this.solveCache.size > 160) {
      this.solveCache.clear();
    }
    const solved = solveCrochetPiece(piece, visibleRounds, stitchStyle);
    this.solveCache.set(key, solved);
    return solved;
  }

  private applyMaterialOptions(stitchStyle: StitchStyle, hookPreset: HookPresetId) {
    if (this.currentStyle !== stitchStyle) {
      this.currentStyle = stitchStyle;
      this.atlas = getCrochetTextureAtlas(stitchStyle);
      this.fabricMaterial.map = this.atlas.albedoMap;
      this.fabricMaterial.normalMap = this.atlas.normalMap;
      this.fabricMaterial.roughnessMap = this.atlas.roughnessMap;
      this.fabricMaterial.needsUpdate = true;
    }

    const tuning = getHookMaterialTuning(hookPreset);
    this.fabricMaterial.sheen = tuning.sheen;
    this.fabricMaterial.sheenRoughness = tuning.sheenRoughness;
    this.fabricMaterial.normalScale.set(tuning.normalScale, tuning.normalScale);
  }

  private clearDynamicContent() {
    const toRemove = [...this.contentGroup.children];
    for (const child of toRemove) {
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
          if (obj.geometry !== this.topoNodeGeometry) {
            obj.geometry.dispose();
          }
          if (
            obj.material !== this.fabricMaterial &&
            obj.material !== this.ghostMaterial &&
            obj.material !== this.topoLineMaterial &&
            obj.material !== this.topoNodeMaterial &&
            obj.material !== this.eyeMaterial &&
            obj.material !== this.catchlightMaterial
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
    renderMode: RenderMode
  ) {
    if (solved.rings.length === 0) return;

    const geo = buildPieceFabricGeometry(solved);
    const mesh = new THREE.Mesh(
      geo,
      renderMode === 'fabric' ? this.fabricMaterial : this.ghostMaterial
    );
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

  private findSurfaceEyeAnchor(
    solvedHead: SolvedPiece,
    side: -1 | 1,
    targetY: number,
    targetSpreadX: number
  ): { pos: THREE.Vector3; norm: THREE.Vector3 } {
    const targetX = solvedHead.centroidX + side * targetSpreadX;
    let bestDist = Infinity;
    let bestPos = new THREE.Vector3(targetX, targetY, solvedHead.maxRadius * 0.9);
    let bestNorm = new THREE.Vector3(side * 0.35, 0.1, 0.93).normalize();

    for (const ring of solvedHead.rings) {
      for (let j = 0; j < ring.count; j += 1) {
        const idx = ring.nodeStart + j;
        const px = solvedHead.positions[idx * 3];
        const py = solvedHead.positions[idx * 3 + 1];
        const pz = solvedHead.positions[idx * 3 + 2];
        if (pz < solvedHead.centroidZ) continue; // front hemisphere only

        const d = Math.hypot(px - targetX, (py - targetY) * 1.4);
        if (d < bestDist) {
          bestDist = d;
          bestPos.set(px, py, pz);
          bestNorm
            .set(
              solvedHead.normals[idx * 3],
              solvedHead.normals[idx * 3 + 1],
              solvedHead.normals[idx * 3 + 2]
            )
            .normalize();
        }
      }
    }
    return { pos: bestPos, norm: bestNorm };
  }

  private addSafetyEyes(
    headMatrix: THREE.Matrix4,
    solvedHead: SolvedPiece,
    headVisibleRounds: number,
    headTotalRounds: number
  ) {
    if (
      headTotalRounds === 0 ||
      headVisibleRounds < Math.max(2, Math.floor(headTotalRounds * 0.45))
    ) {
      return;
    }

    const eyeRadius = Math.max(0.18, solvedHead.maxRadius * 0.135);
    const eyeY = solvedHead.height * 0.54;
    const eyeSpreadX = solvedHead.maxRadius * 0.42;

    const eyeGeo = new THREE.SphereGeometry(eyeRadius, 16, 14);
    const catchGeo = new THREE.SphereGeometry(eyeRadius * 0.27, 8, 8);

    const group = new THREE.Group();
    for (const side of [-1, 1] as const) {
      const anchor = this.findSurfaceEyeAnchor(solvedHead, side, eyeY, eyeSpreadX);
      const eye = new THREE.Mesh(eyeGeo, this.eyeMaterial);
      eye.position.copy(anchor.pos).addScaledVector(anchor.norm, eyeRadius * 0.35);

      const catchlight = new THREE.Mesh(catchGeo, this.catchlightMaterial);
      catchlight.position.set(eyeRadius * 0.26 * side, eyeRadius * 0.34, eyeRadius * 0.84);
      eye.add(catchlight);

      group.add(eye);
    }

    group.applyMatrix4(headMatrix);
    this.contentGroup.add(group);
  }

  public update(pattern: ParsedPattern, options: SceneUpdateOptions) {
    if (this.disposed) return;

    this.applyMaterialOptions(options.stitchStyle, options.hookPreset);
    this.clearDynamicContent();

    const viewKey = `${options.selectedPieceId}|${pattern.pieces.map((p) => p.id).join(',')}`;

    if (options.selectedPieceId !== 'all') {
      const piece = pattern.pieces.find((p) => p.id === options.selectedPieceId);
      if (piece) {
        const visibleRounds = piece.rounds.slice(0, Math.max(0, options.maxRoundsToShow));
        const solved = this.getSolvedPiece(piece, visibleRounds, options.stitchStyle);
        const identity = new THREE.Matrix4().identity();
        this.appendSolvedPiece(solved, identity, options.renderMode);

        if (options.showEyes && detectPieceRole(piece.name) === 'head') {
          const fullSolved = this.getSolvedPiece(piece, piece.rounds, options.stitchStyle);
          this.addSafetyEyes(identity, fullSolved, visibleRounds.length, piece.rounds.length);
        }
      }
    } else {
      let remaining = Math.max(0, options.maxRoundsToShow);
      const rolePieces = pattern.pieces.map((piece) => {
        const full = this.getSolvedPiece(piece, piece.rounds, options.stitchStyle);
        let visibleCount = 0;
        if (remaining > 0) {
          visibleCount = Math.min(remaining, piece.rounds.length);
          remaining -= visibleCount;
        }
        const visibleRounds = piece.rounds.slice(0, visibleCount);
        const built =
          visibleCount === piece.rounds.length
            ? full
            : this.getSolvedPiece(piece, visibleRounds, options.stitchStyle);
        return {
          piece,
          role: detectPieceRole(piece.name),
          full,
          built,
          visibleCount,
        };
      });

      const legs = rolePieces.filter((x) => x.role === 'leg');
      const body = rolePieces.find((x) => x.role === 'body');
      const head = rolePieces.find((x) => x.role === 'head');
      const arms = rolePieces.filter((x) => x.role === 'arm');
      const snouts = rolePieces.filter((x) => x.role === 'snout');
      const ears = rolePieces.filter((x) => x.role === 'ear');
      const horns = rolePieces.filter((x) => x.role === 'horn');
      const tails = rolePieces.filter((x) => x.role === 'tail');
      const stems = rolePieces.filter((x) => x.role === 'stem');
      const leaves = rolePieces.filter((x) => x.role === 'leaf');
      const others = rolePieces.filter((x) => x.role === 'other');

      const legHeight = legs[0]?.full.height ?? 0;
      const bodyRadius = body?.full.maxRadius ?? 1.75;
      const bodyHeight = body?.full.height ?? 3.0;
      const bodyBottom = legHeight * 0.72;
      const bodyTop = bodyBottom + bodyHeight;
      const headHeight = head?.full.height ?? 3.0;
      const headRadius = head?.full.maxRadius ?? 2.05;
      const headBottom = body ? bodyTop - headHeight * 0.14 : legHeight;
      const headCenterY = headBottom + headHeight * 0.5;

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
        worldPos: [number, number, number],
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
          worldPos[0],
          worldPos[1],
          worldPos[2]
        );
        return tWorld.multiply(rMat).multiply(tPivot);
      };

      // Legs
      for (const item of legs) {
        const qty = item.piece.quantity;
        if (qty === 2) {
          this.appendSolvedPiece(
            item.built,
            makeTransform([-bodyRadius * 0.48, 0, 0.08], [0.04, 0, 0.04]),
            options.renderMode
          );
          this.appendSolvedPiece(
            item.built,
            makeTransform([bodyRadius * 0.48, 0, 0.08], [0.04, 0, -0.04]),
            options.renderMode
          );
        } else {
          for (let q = 0; q < qty; q += 1) {
            const offset = (q - (qty - 1) / 2) * (item.full.maxRadius * 2.1);
            this.appendSolvedPiece(item.built, makeTransform([offset, 0, 0]), options.renderMode);
          }
        }
      }

      // Body
      if (body) {
        this.appendSolvedPiece(body.built, makeTransform([0, bodyBottom, 0]), options.renderMode);
      }

      // Arms (yellow shoulder tucked inside torso sides, brown hoof hanging outward/forward)
      for (const item of arms) {
        const armY = bodyBottom + bodyHeight * 0.5;
        const armPivot: [number, number, number] = [0, item.full.height, 0];
        if (item.piece.quantity === 2) {
          this.appendSolvedPiece(
            item.built,
            makeAnchoredTransform([-bodyRadius * 0.72, armY, 0.14], [-0.18, 0, -0.44], armPivot),
            options.renderMode
          );
          this.appendSolvedPiece(
            item.built,
            makeAnchoredTransform([bodyRadius * 0.72, armY, 0.14], [-0.18, 0, 0.44], armPivot),
            options.renderMode
          );
        } else {
          this.appendSolvedPiece(
            item.built,
            makeAnchoredTransform([bodyRadius * 0.72, armY, 0.14], [-0.18, 0, 0.44], armPivot),
            options.renderMode
          );
        }
      }

      // Head
      const headMatrix = makeTransform([0, headBottom, 0]);
      if (head) {
        this.appendSolvedPiece(head.built, headMatrix, options.renderMode);
        if (options.showEyes) {
          this.addSafetyEyes(headMatrix, head.full, head.visibleCount, head.piece.rounds.length);
        }
      }

      // Snout (open base anchored flush on front of face, closed white tip facing +Z)
      for (const item of snouts) {
        const snoutY = headCenterY - headHeight * 0.14;
        const snoutZ = headRadius * 0.8;
        this.appendSolvedPiece(
          item.built,
          makeAnchoredTransform([0, snoutY, snoutZ], [-Math.PI / 2, 0, 0], [0, item.full.height, 0]),
          options.renderMode
        );
      }

      // Ears (upper sides of head, angled outward)
      for (const item of ears) {
        const earY = headBottom + headHeight * 0.78;
        const earX = headRadius * 0.84;
        if (item.piece.quantity === 2) {
          this.appendSolvedPiece(
            item.built,
            makeTransform([-earX, earY, -0.14], [0.08, 0, 1.05]),
            options.renderMode
          );
          this.appendSolvedPiece(
            item.built,
            makeTransform([earX, earY, -0.14], [0.08, 0, -1.05]),
            options.renderMode
          );
        } else {
          this.appendSolvedPiece(
            item.built,
            makeTransform([earX, earY, -0.14], [0.08, 0, -1.05]),
            options.renderMode
          );
        }
      }

      // Horns (yellow base anchored at crown, brown tip angled upward and slightly outward)
      for (const item of horns) {
        const hornBaseY = headBottom + headHeight * 0.88;
        const hornX = headRadius * 0.34;
        const hornPivot: [number, number, number] = [0, item.full.height, 0];
        if (item.piece.quantity === 2) {
          this.appendSolvedPiece(
            item.built,
            makeAnchoredTransform([-hornX, hornBaseY, -0.05], [-0.08, 0, Math.PI + 0.18], hornPivot),
            options.renderMode
          );
          this.appendSolvedPiece(
            item.built,
            makeAnchoredTransform([hornX, hornBaseY, -0.05], [-0.08, 0, Math.PI - 0.18], hornPivot),
            options.renderMode
          );
        } else {
          this.appendSolvedPiece(
            item.built,
            makeAnchoredTransform([0, hornBaseY, -0.05], [-0.08, 0, Math.PI], hornPivot),
            options.renderMode
          );
        }
      }

      // Tail
      for (const item of tails) {
        this.appendSolvedPiece(
          item.built,
          makeTransform([0, bodyBottom + bodyHeight * 0.25, -bodyRadius * 0.88], [1.1, 0, 0]),
          options.renderMode
        );
      }

      // Stem (centered on top crown, nestled inside pumpkin dimple when ribbed)
      const crownY =
        (body?.piece.ribsCount ?? 0) >= 4 ? bodyTop - bodyHeight * 0.14 : bodyTop;
      for (const item of stems) {
        const stemY = crownY - item.full.height * 0.18;
        this.appendSolvedPiece(
          item.built,
          makeTransform([0, stemY, 0], [0, 0, 0.14]),
          options.renderMode
        );
      }

      // Leaf (attached at base of stem, angled outward across the crown)
      const stemRadius = stems[0]?.full.maxRadius ?? 0.36;
      leaves.forEach((item, idx) => {
        const angle = idx * 1.15;
        const offsetX = Math.cos(angle) * stemRadius * 1.15;
        const offsetZ = Math.sin(angle) * stemRadius * 1.15;
        this.appendSolvedPiece(
          item.built,
          makeTransform([offsetX, crownY - 0.06, offsetZ], [0.06, -angle, -0.82]),
          options.renderMode
        );
      });

      // Unrecognized standalone pieces arranged neatly (or centered if single piece!)
      if (!body && !head && legs.length === 0 && others.length === 1 && others[0].piece.quantity === 1) {
        this.appendSolvedPiece(others[0].built, makeTransform([0, 0, 0]), options.renderMode);
      } else {
        let extraCursorX = body || head ? bodyRadius + 3.0 : 0;
        for (const item of others) {
          for (let q = 0; q < item.piece.quantity; q += 1) {
            this.appendSolvedPiece(
              item.built,
              makeTransform([extraCursorX, 0, 0]),
              options.renderMode
            );
            extraCursorX += Math.max(2.2, item.full.maxRadius * 2.4);
          }
        }
      }
    }

    // Scale studio shadow disk based on resolved bounding box
    const box = new THREE.Box3().setFromObject(this.contentGroup);
    if (!box.isEmpty()) {
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const radius = Math.max(1.8, Math.max(size.x, size.z) * 0.72);
      this.shadowDisk.scale.set(radius / 4.5, 1, radius / 4.5);
      this.shadowDisk.position.set(center.x, Math.min(-0.06, box.min.y - 0.08), center.z);
    }

    const shouldReframe =
      Boolean(options.reframe) || !this.hasFramedOnce || this.lastViewKey !== viewKey;
    if (shouldReframe) {
      this.lastViewKey = viewKey;
      this.frameCamera(options.selectedPieceId === 'all' && pattern.pieces.length > 1);
      this.hasFramedOnce = true;
    }
  }

  private frameCamera(isMultiPieceAssembled: boolean) {
    const box = new THREE.Box3().setFromObject(this.contentGroup);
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

    const maxDim = Math.max(size.x, size.y, size.z, 2);
    const fovRad = (this.camera.fov * Math.PI) / 180;
    const distance =
      (maxDim / (2 * Math.tan(fovRad / 2))) * (isMultiPieceAssembled ? 1.52 : 1.78);

    this.controls.target.copy(center);
    // Warm 3/4 view highlighting stitch relief and front profile
    const dir = new THREE.Vector3(0.42, 0.24, 0.88).normalize();
    this.camera.position.copy(center).addScaledVector(dir, distance);
    this.controls.update();
  }

  public resetCamera() {
    this.frameCamera(this.lastViewKey.startsWith('all|') && this.lastViewKey.includes(','));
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
    this.fabricMaterial.dispose();
    this.ghostMaterial.dispose();
    this.topoLineMaterial.dispose();
    this.topoNodeGeometry.dispose();
    this.topoNodeMaterial.dispose();
    this.eyeMaterial.dispose();
    this.catchlightMaterial.dispose();
    this.shadowDisk.geometry.dispose();
    (this.shadowDisk.material as THREE.Material).dispose();
    this.controls.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
