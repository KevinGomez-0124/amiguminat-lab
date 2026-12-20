import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { ParsedPattern, ParsedPiece, ParsedRound } from '../types/amigurumi';
import { normalizeText } from '../parser/crochetParser';

const STITCH_ARC = 0.42;
const BASE_ROW_HEIGHT = 0.4;

export interface SceneUpdateOptions {
  selectedPieceId: string | 'all';
  maxRoundsToShow: number;
  showEyes: boolean;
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
  | 'other';

interface RingMetric {
  round: ParsedRound;
  radius: number;
  y: number;
}

interface BuiltPieceGeometry {
  piece: ParsedPiece;
  role: PieceRole;
  rings: RingMetric[];
  maxRadius: number;
  height: number;
}

interface InstanceTransform {
  matrix: THREE.Matrix4;
  color: THREE.Color;
}

function detectPieceRole(pieceName: string): PieceRole {
  const norm = normalizeText(pieceName);
  if (/(cuerpo|torso|panza|barriga)/.test(norm)) return 'body';
  if (/(cabeza|craneo)/.test(norm)) return 'head';
  if (/(pata|pierna|pie)/.test(norm)) return 'leg';
  if (/(brazo|ala|mano)/.test(norm)) return 'arm';
  if (/(hocico|nariz|trompa|pico)/.test(norm)) return 'snout';
  if (/oreja/.test(norm)) return 'ear';
  if (/(cuern|osicono|antena)/.test(norm)) return 'horn';
  if (/(cola|rabito|rabo)/.test(norm)) return 'tail';
  return 'other';
}

function computePieceRings(piece: ParsedPiece, visibleRounds: ParsedRound[]): BuiltPieceGeometry {
  const rings: RingMetric[] = [];
  let currentY = 0;
  let prevRadius = 0;
  let maxRadius = 0.35;

  for (let i = 0; i < visibleRounds.length; i += 1) {
    const round = visibleRounds[i];
    const count = Math.max(1, round.producedCount);
    let radius = count <= 1 ? 0.12 : (count * STITCH_ARC) / (2 * Math.PI);

    if (round.loopMode === 'BLO') radius *= 0.94;
    else if (round.loopMode === 'FLO') radius *= 1.06;

    const stitchLen = BASE_ROW_HEIGHT * round.heightFactor;
    const dr = Math.abs(radius - prevRadius);
    const dy =
      i === 0
        ? 0
        : Math.max(stitchLen * 0.45, Math.sqrt(Math.max(0, stitchLen * stitchLen - 0.55 * dr * dr)));

    currentY += dy;
    rings.push({ round, radius, y: currentY });

    if (radius > maxRadius) maxRadius = radius;
    prevRadius = radius;
  }

  return {
    piece,
    role: detectPieceRole(piece.name),
    rings,
    maxRadius,
    height: rings.length > 0 ? rings[rings.length - 1].y : 0,
  };
}

function computeFullMetrics(piece: ParsedPiece): { maxRadius: number; height: number } {
  const full = computePieceRings(piece, piece.rounds);
  return { maxRadius: full.maxRadius, height: full.height };
}

export class CrochetScene3D {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private contentGroup: THREE.Group;
  private shadowDisk: THREE.Mesh;
  private stitchGeometry: THREE.BufferGeometry;
  private stitchMaterial: THREE.MeshStandardMaterial;
  private coreMaterial: THREE.MeshStandardMaterial;
  private eyeMaterial: THREE.MeshStandardMaterial;
  private catchlightMaterial: THREE.MeshBasicMaterial;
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

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 200);
    this.camera.position.set(8.5, 9.5, 19.5);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'default',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 2.5;
    this.controls.maxDistance = 60;
    this.controls.maxPolarAngle = Math.PI * 0.56;
    this.controls.target.set(0, 4.5, 0);

    // Warm artisanal studio lighting
    const hemiLight = new THREE.HemisphereLight(0xfffaf5, 0xf2d5cc, 1.25);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff8ee, 1.2);
    keyLight.position.set(10, 18, 14);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xffdfd6, 0.6);
    rimLight.position.set(-10, 8, -12);
    this.scene.add(rimLight);

    // Soft studio ground disk
    const diskGeo = new THREE.CircleGeometry(4.5, 48);
    diskGeo.rotateX(-Math.PI / 2);
    const diskMat = new THREE.MeshBasicMaterial({
      color: 0xf5d5ce,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.shadowDisk = new THREE.Mesh(diskGeo, diskMat);
    this.shadowDisk.position.y = -0.18;
    this.scene.add(this.shadowDisk);

    this.contentGroup = new THREE.Group();
    this.scene.add(this.contentGroup);

    // Capsule rotated horizontally so each instance resembles a plump knit/crochet stitch
    this.stitchGeometry = new THREE.CapsuleGeometry(0.155, 0.14, 2, 6);
    this.stitchGeometry.rotateZ(Math.PI / 2);

    // Base color MUST stay pure white so InstancedMesh per-instance color displays accurately
    this.stitchMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.02,
    });

    this.coreMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    this.eyeMaterial = new THREE.MeshStandardMaterial({
      color: 0x181818,
      roughness: 0.12,
      metalness: 0.15,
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

  private clearDynamicContent() {
    const toRemove = [...this.contentGroup.children];
    for (const child of toRemove) {
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if (obj.geometry !== this.stitchGeometry) {
            obj.geometry.dispose();
          }
          if (
            obj.material !== this.stitchMaterial &&
            obj.material !== this.coreMaterial &&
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

  private appendPieceGeometry(
    built: BuiltPieceGeometry,
    worldMatrix: THREE.Matrix4,
    instances: InstanceTransform[]
  ) {
    if (built.rings.length === 0) return;

    const dummy = new THREE.Object3D();
    const localMat = new THREE.Matrix4();
    const baseColor = new THREE.Color();

    // Inner lathe core to give solid body without hollow gaps
    if (built.rings.length >= 2) {
      const points: THREE.Vector2[] = [];
      for (let i = 0; i < built.rings.length; i += 1) {
        const ring = built.rings[i];
        const innerR = Math.max(0.05, ring.radius * 0.78);
        points.push(new THREE.Vector2(innerR, ring.y));
      }
      const coreGeo = new THREE.LatheGeometry(points, 20);
      const coreColor = new THREE.Color(built.rings[0].round.colorHex).multiplyScalar(0.86);
      const mat = this.coreMaterial.clone();
      mat.color = coreColor;
      const coreMesh = new THREE.Mesh(coreGeo, mat);
      coreMesh.applyMatrix4(worldMatrix);
      this.contentGroup.add(coreMesh);
    }

    // Individual crochet stitches as instances
    for (let rIdx = 0; rIdx < built.rings.length; rIdx += 1) {
      const ring = built.rings[rIdx];
      const count = Math.max(1, ring.round.producedCount);
      const stagger = (rIdx % 2) * ((Math.PI * 2) / count) * 0.5;
      const stitchList = ring.round.stitches;

      for (let sIdx = 0; sIdx < count; sIdx += 1) {
        const theta = (sIdx / count) * Math.PI * 2 + stagger;
        const x = Math.cos(theta) * ring.radius;
        const z = Math.sin(theta) * ring.radius;

        dummy.position.set(x, ring.y, z);
        // Align horizontal capsule tangent to the ring perimeter
        dummy.rotation.set(0, -theta + Math.PI / 2, 0);

        const hScale = Math.min(1.35, Math.max(0.65, ring.round.heightFactor));
        const rScale = count <= 6 ? 0.92 : 1.0;
        dummy.scale.set(rScale, hScale, rScale);
        dummy.updateMatrix();

        localMat.copy(worldMatrix).multiply(dummy.matrix);

        const stitchData = stitchList[sIdx];
        const hex = stitchData ? stitchData.colorHex : ring.round.colorHex;
        baseColor.set(hex);

        // Subtle deterministic brightness jitter (±3%) to accentuate stitch texture
        const jitter = ((rIdx * 17 + sIdx * 31) % 7) - 3; // -3..3
        const factor = 1 + jitter * 0.011;
        baseColor.multiplyScalar(factor);

        instances.push({
          matrix: localMat.clone(),
          color: baseColor.clone(),
        });
      }
    }
  }

  private addSafetyEyes(headMatrix: THREE.Matrix4, headFullMetrics: { maxRadius: number; height: number }, headVisibleRounds: number, headTotalRounds: number) {
    if (headTotalRounds === 0 || headVisibleRounds < Math.max(2, Math.floor(headTotalRounds * 0.45))) {
      return;
    }

    const eyeRadius = Math.max(0.18, headFullMetrics.maxRadius * 0.13);
    const eyeY = headFullMetrics.height * 0.52;
    const eyeZ = headFullMetrics.maxRadius * 0.96;
    const eyeSpreadX = headFullMetrics.maxRadius * 0.44;

    const eyeGeo = new THREE.SphereGeometry(eyeRadius, 14, 12);
    const catchGeo = new THREE.SphereGeometry(eyeRadius * 0.28, 8, 8);

    const group = new THREE.Group();
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, this.eyeMaterial);
      eye.position.set(side * eyeSpreadX, eyeY, eyeZ);

      const catchlight = new THREE.Mesh(catchGeo, this.catchlightMaterial);
      catchlight.position.set(eyeRadius * 0.28 * side, eyeRadius * 0.34, eyeRadius * 0.85);
      eye.add(catchlight);

      group.add(eye);
    }

    group.applyMatrix4(headMatrix);
    this.contentGroup.add(group);
  }

  public update(pattern: ParsedPattern, options: SceneUpdateOptions) {
    if (this.disposed) return;

    this.clearDynamicContent();

    const instances: InstanceTransform[] = [];
    const viewKey = `${options.selectedPieceId}`;

    if (options.selectedPieceId !== 'all') {
      const piece = pattern.pieces.find((p) => p.id === options.selectedPieceId);
      if (piece) {
        const visibleRounds = piece.rounds.slice(0, Math.max(0, options.maxRoundsToShow));
        const built = computePieceRings(piece, visibleRounds);
        const identity = new THREE.Matrix4().identity();
        this.appendPieceGeometry(built, identity, instances);

        if (options.showEyes && built.role === 'head') {
          const full = computeFullMetrics(piece);
          this.addSafetyEyes(identity, full, visibleRounds.length, piece.rounds.length);
        }
      }
    } else {
      // Assembled view: slice sequentially across pattern pieces (×2 units grow in sync)
      let remaining = Math.max(0, options.maxRoundsToShow);
      const visibleMap = new Map<string, ParsedRound[]>();
      const fullMap = new Map<string, { maxRadius: number; height: number }>();

      for (const piece of pattern.pieces) {
        fullMap.set(piece.id, computeFullMetrics(piece));
        if (remaining <= 0) {
          visibleMap.set(piece.id, []);
        } else {
          const take = Math.min(remaining, piece.rounds.length);
          visibleMap.set(piece.id, piece.rounds.slice(0, take));
          remaining -= take;
        }
      }

      const rolePieces = pattern.pieces.map((p) => ({
        piece: p,
        role: detectPieceRole(p.name),
        full: fullMap.get(p.id)!,
        built: computePieceRings(p, visibleMap.get(p.id) ?? []),
      }));

      const legs = rolePieces.filter((x) => x.role === 'leg');
      const body = rolePieces.find((x) => x.role === 'body');
      const head = rolePieces.find((x) => x.role === 'head');
      const arms = rolePieces.filter((x) => x.role === 'arm');
      const snouts = rolePieces.filter((x) => x.role === 'snout');
      const ears = rolePieces.filter((x) => x.role === 'ear');
      const horns = rolePieces.filter((x) => x.role === 'horn');
      const tails = rolePieces.filter((x) => x.role === 'tail');
      const others = rolePieces.filter((x) => x.role === 'other');

      const legHeight = legs[0]?.full.height ?? 0;
      const bodyRadius = body?.full.maxRadius ?? 1.8;
      const bodyHeight = body?.full.height ?? 3.0;
      const bodyBottom = legHeight * 0.72;
      const bodyTop = bodyBottom + bodyHeight;
      const headHeight = head?.full.height ?? 3.0;
      const headRadius = head?.full.maxRadius ?? 2.1;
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

      // T(worldPos) * R(rot) * T(-localPivot) so localPivot lands exactly at worldPos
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
          this.appendPieceGeometry(
            item.built,
            makeTransform([-bodyRadius * 0.48, 0, 0.12], [0.05, 0, 0.05]),
            instances
          );
          this.appendPieceGeometry(
            item.built,
            makeTransform([bodyRadius * 0.48, 0, 0.12], [0.05, 0, -0.05]),
            instances
          );
        } else {
          for (let q = 0; q < qty; q += 1) {
            const offset = (q - (qty - 1) / 2) * (item.full.maxRadius * 2.1);
            this.appendPieceGeometry(item.built, makeTransform([offset, 0, 0]), instances);
          }
        }
      }

      // Body
      if (body) {
        this.appendPieceGeometry(body.built, makeTransform([0, bodyBottom, 0]), instances);
      }

      // Arms (yellow shoulder anchored at torso sides, brown hoof hanging down/outward/forward)
      for (const item of arms) {
        const armY = bodyBottom + bodyHeight * 0.56;
        const armPivot: [number, number, number] = [0, item.full.height, 0];
        if (item.piece.quantity === 2) {
          this.appendPieceGeometry(
            item.built,
            makeAnchoredTransform([-bodyRadius * 0.88, armY, 0.22], [-0.22, 0, -0.52], armPivot),
            instances
          );
          this.appendPieceGeometry(
            item.built,
            makeAnchoredTransform([bodyRadius * 0.88, armY, 0.22], [-0.22, 0, 0.52], armPivot),
            instances
          );
        } else {
          this.appendPieceGeometry(
            item.built,
            makeAnchoredTransform([bodyRadius * 0.88, armY, 0.22], [-0.22, 0, 0.52], armPivot),
            instances
          );
        }
      }

      // Head
      const headMatrix = makeTransform([0, headBottom, 0]);
      if (head) {
        this.appendPieceGeometry(head.built, headMatrix, instances);
        if (options.showEyes) {
          this.addSafetyEyes(
            headMatrix,
            head.full,
            visibleMap.get(head.piece.id)?.length ?? 0,
            head.piece.rounds.length
          );
        }
      }

      // Snout (open base anchored flush on front of face, closed white tip facing +Z)
      for (const item of snouts) {
        const snoutY = headCenterY - headHeight * 0.14;
        const snoutZ = headRadius * 0.8;
        this.appendPieceGeometry(
          item.built,
          makeAnchoredTransform([0, snoutY, snoutZ], [-Math.PI / 2, 0, 0], [0, item.full.height, 0]),
          instances
        );
      }

      // Ears (upper sides of head, angled outward)
      for (const item of ears) {
        const earY = headBottom + headHeight * 0.78;
        const earX = headRadius * 0.85;
        if (item.piece.quantity === 2) {
          this.appendPieceGeometry(
            item.built,
            makeTransform([-earX, earY, -0.15], [0.08, 0, 1.05]),
            instances
          );
          this.appendPieceGeometry(
            item.built,
            makeTransform([earX, earY, -0.15], [0.08, 0, -1.05]),
            instances
          );
        } else {
          this.appendPieceGeometry(
            item.built,
            makeTransform([earX, earY, -0.15], [0.08, 0, -1.05]),
            instances
          );
        }
      }

      // Horns (yellow base anchored at crown, brown tip angled upward and slightly outward)
      for (const item of horns) {
        const hornBaseY = headBottom + headHeight * 0.88;
        const hornX = headRadius * 0.34;
        const hornPivot: [number, number, number] = [0, item.full.height, 0];
        if (item.piece.quantity === 2) {
          this.appendPieceGeometry(
            item.built,
            makeAnchoredTransform([-hornX, hornBaseY, -0.05], [-0.08, 0, Math.PI + 0.18], hornPivot),
            instances
          );
          this.appendPieceGeometry(
            item.built,
            makeAnchoredTransform([hornX, hornBaseY, -0.05], [-0.08, 0, Math.PI - 0.18], hornPivot),
            instances
          );
        } else {
          this.appendPieceGeometry(
            item.built,
            makeAnchoredTransform([0, hornBaseY, -0.05], [-0.08, 0, Math.PI], hornPivot),
            instances
          );
        }
      }

      // Tail
      for (const item of tails) {
        this.appendPieceGeometry(
          item.built,
          makeTransform([0, bodyBottom + bodyHeight * 0.25, -bodyRadius * 0.9], [1.1, 0, 0]),
          instances
        );
      }

      // Any unrecognized pieces lined up neatly beside the figure on the ground
      let extraCursorX = bodyRadius + 3.2;
      for (const item of others) {
        for (let q = 0; q < item.piece.quantity; q += 1) {
          this.appendPieceGeometry(item.built, makeTransform([extraCursorX, 0, 0]), instances);
          extraCursorX += Math.max(2.0, item.full.maxRadius * 2.4);
        }
      }
    }

    // Build single InstancedMesh for all stitches (1 draw call!)
    if (instances.length > 0) {
      const instancedMesh = new THREE.InstancedMesh(
        this.stitchGeometry,
        this.stitchMaterial,
        instances.length
      );
      instancedMesh.castShadow = false;
      instancedMesh.receiveShadow = false;

      for (let i = 0; i < instances.length; i += 1) {
        instancedMesh.setMatrixAt(i, instances[i].matrix);
        instancedMesh.setColorAt(i, instances[i].color);
      }
      instancedMesh.instanceMatrix.needsUpdate = true;
      if (instancedMesh.instanceColor) {
        instancedMesh.instanceColor.needsUpdate = true;
      }
      instancedMesh.computeBoundingSphere();
      this.contentGroup.add(instancedMesh);
    }

    // Scale studio shadow disk based on bounding box
    const box = new THREE.Box3().setFromObject(this.contentGroup);
    if (!box.isEmpty()) {
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const radius = Math.max(1.8, Math.max(size.x, size.z) * 0.72);
      this.shadowDisk.scale.set(radius / 4.5, 1, radius / 4.5);
      this.shadowDisk.position.set(center.x, Math.min(-0.18, box.min.y - 0.14), center.z);
    }

    const shouldReframe = Boolean(options.reframe) || !this.hasFramedOnce || this.lastViewKey !== viewKey;
    if (shouldReframe) {
      this.lastViewKey = viewKey;
      this.frameCamera(options.selectedPieceId === 'all');
      this.hasFramedOnce = true;
    }
  }

  private frameCamera(isAssembled: boolean) {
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
    const distance = (maxDim / (2 * Math.tan(fovRad / 2))) * (isAssembled ? 1.48 : 1.75);

    this.controls.target.copy(center);
    // Warm 3/4 view showing front snout, eyes, legs, arms, ears & horns
    const dir = new THREE.Vector3(0.42, 0.24, 0.88).normalize();
    this.camera.position.copy(center).addScaledVector(dir, distance);
    this.controls.update();
  }

  public resetCamera() {
    this.frameCamera(this.lastViewKey === 'all');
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
    this.stitchGeometry.dispose();
    this.stitchMaterial.dispose();
    this.coreMaterial.dispose();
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
