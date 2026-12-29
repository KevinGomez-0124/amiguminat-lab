import { describe, expect, it } from 'vitest';
import {
  DEFAULT_YARN_PALETTE,
  SPHERE_TEST_PATTERN,
} from '../../data/defaultPattern';
import { parseCrochetPattern } from '../../parser/crochetParser';
import { solveCrochetPiece, STITCH_STYLE_PARAMS } from '../crochetTopology';

function ringCentroid(
  positions: Float32Array,
  nodeStart: number,
  count: number
): { x: number; y: number; z: number } {
  let x = 0;
  let y = 0;
  let z = 0;
  for (let j = 0; j < count; j += 1) {
    const idx = nodeStart + j;
    x += positions[idx * 3];
    y += positions[idx * 3 + 1];
    z += positions[idx * 3 + 2];
  }
  return { x: x / count, y: y / count, z: z / count };
}

describe('solveCrochetPiece (motor topológico XPBD)', () => {
  it('resuelve la bolita perfecta como una esfera proporcionada sin NaN y con tensión cercana a 1.0', () => {
    const parsed = parseCrochetPattern(SPHERE_TEST_PATTERN, DEFAULT_YARN_PALETTE);
    const piece = parsed.pieces[0];
    const solved = solveCrochetPiece(piece, piece.rounds, 'X');

    for (let i = 0; i < solved.positions.length; i += 1) {
      expect(Number.isFinite(solved.positions[i])).toBe(true);
    }

    expect(solved.hasBottomCap).toBe(true);
    expect(solved.hasTopCap).toBe(true);

    const ratio = solved.height / (2 * solved.maxRadius);
    expect(ratio).toBeGreaterThanOrEqual(0.82);
    expect(ratio).toBeLessThanOrEqual(1.18);

    expect(solved.meanStrain).toBeGreaterThan(0.82);
    expect(solved.meanStrain).toBeLessThan(1.18);
  });

  it('desplaza el centroide hacia el lado con aumentos agrupados (asimetría real)', () => {
    const symPattern = `SIM
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: (2pb, 1aum)×6 (24)
5v: 24pb (24)`;

    const asymPattern = `ASIM
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: 6pb, 6aum, 6pb (24)
5v: 24pb (24)`;

    const symParsed = parseCrochetPattern(symPattern, DEFAULT_YARN_PALETTE);
    const asymParsed = parseCrochetPattern(asymPattern, DEFAULT_YARN_PALETTE);

    const symSolved = solveCrochetPiece(symParsed.pieces[0], symParsed.pieces[0].rounds, 'X');
    const asymSolved = solveCrochetPiece(asymParsed.pieces[0], asymParsed.pieces[0].rounds, 'X');

    const symR4 = symSolved.rings[3];
    const asymR4 = asymSolved.rings[3];
    const symC = ringCentroid(symSolved.positions, symR4.nodeStart, symR4.count);
    const asymC = ringCentroid(asymSolved.positions, asymR4.nodeStart, asymR4.count);

    const symOffset = Math.hypot(symC.x, symC.z);
    const asymOffset = Math.hypot(asymC.x, asymC.z);

    expect(asymOffset).toBeGreaterThan(symOffset + 0.08);
  });

  it('genera inclinación real en altura Y cuando un lado lleva puntos altos (pa) frente a pb', () => {
    const tiltedPattern = `INCLINADA
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: 6pb, 6pa, 6pb (18)`;

    const parsed = parseCrochetPattern(tiltedPattern, DEFAULT_YARN_PALETTE);
    const piece = parsed.pieces[0];
    const solved = solveCrochetPiece(piece, piece.rounds, 'X');
    const r4 = solved.rings[3];

    let pbYSum = 0;
    let pbCount = 0;
    let paYSum = 0;
    let paCount = 0;

    for (let j = 0; j < r4.count; j += 1) {
      const y = solved.positions[(r4.nodeStart + j) * 3 + 1];
      if (r4.round.stitches[j].bodyType === 'pa') {
        paYSum += y;
        paCount += 1;
      } else {
        pbYSum += y;
        pbCount += 1;
      }
    }

    expect(paCount).toBe(6);
    expect(pbCount).toBe(12);
    expect(paYSum / paCount).toBeGreaterThan(pbYSum / pbCount + 0.14);
  });

  it('crea una transición angular más cerrada en BLO que en BOTH (planta a pared)', () => {
    const makeBaseCup = (mod: string) => `BASE
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: ${mod} 18pb (18)
5v: 18pb (18)`;

    const bothParsed = parseCrochetPattern(makeBaseCup(''), DEFAULT_YARN_PALETTE);
    const bloParsed = parseCrochetPattern(makeBaseCup('BLO'), DEFAULT_YARN_PALETTE);

    const bothSolved = solveCrochetPiece(bothParsed.pieces[0], bothParsed.pieces[0].rounds, 'X');
    const bloSolved = solveCrochetPiece(bloParsed.pieces[0], bloParsed.pieces[0].rounds, 'X');

    const measureAvgRadius = (solved: ReturnType<typeof solveCrochetPiece>, ringIdx: number) => {
      const ring = solved.rings[ringIdx];
      let sum = 0;
      for (let j = 0; j < ring.count; j += 1) {
        const idx = ring.nodeStart + j;
        sum += Math.hypot(
          solved.positions[idx * 3] - solved.centroidX,
          solved.positions[idx * 3 + 2] - solved.centroidZ
        );
      }
      return sum / ring.count;
    };

    const bothR4 = measureAvgRadius(bothSolved, 3);
    const bloR4 = measureAvgRadius(bloSolved, 3);

    // BLO pulls the corner tighter / steeper upward rather than ballooning outward
    expect(bloR4).toBeLessThan(bothR4);
  });

  it('esculpe gajos radiales y achata los polos cuando la pieza define Gajos: 6', () => {
    const pumpkinPattern = `CUERPO DE LA CALABAZA
Color: naranja
Gajos: 6
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: (2pb, 1aum)×6 (24)
5v-9v: 24pb (24)
10v: (2pb, 1dism)×6 (18)
11v: (1pb, 1dism)×6 (12)
12v: 6dism (6)`;

    const smoothPattern = pumpkinPattern.replace('Gajos: 6\n', '');

    const ribbedParsed = parseCrochetPattern(pumpkinPattern, DEFAULT_YARN_PALETTE);
    const smoothParsed = parseCrochetPattern(smoothPattern, DEFAULT_YARN_PALETTE);

    const ribbed = solveCrochetPiece(ribbedParsed.pieces[0], ribbedParsed.pieces[0].rounds, 'X');
    const smooth = solveCrochetPiece(smoothParsed.pieces[0], smoothParsed.pieces[0].rounds, 'X');

    for (let i = 0; i < ribbed.positions.length; i += 1) {
      expect(Number.isFinite(ribbed.positions[i])).toBe(true);
    }

    // Measure equatorial ring radial spread (ring index 6 -> middle of 5v-9v)
    const eqRing = ribbed.rings[6];
    let minR = Infinity;
    let maxR = -Infinity;
    for (let j = 0; j < eqRing.count; j += 1) {
      const idx = eqRing.nodeStart + j;
      const r = Math.hypot(
        ribbed.positions[idx * 3] - ribbed.centroidX,
        ribbed.positions[idx * 3 + 2] - ribbed.centroidZ
      );
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
    }

    expect(maxR - minR).toBeGreaterThan(0.14);
    expect(ribbed.height).toBeLessThan(smooth.height);
  });

  it('aplica deformaciones reales (plana, parche, borde-aplanado) y calcula torsoHeight con cuello', () => {
    const sampleArm = `BRAZO
Forma: borde-aplanado
1v: am de 6pb (6)
2v: 6aum (12)
3v-6v: 12pb (12)`;
    const armParsed = parseCrochetPattern(sampleArm, DEFAULT_YARN_PALETTE).pieces[0];
    const armFlat = solveCrochetPiece(armParsed, armParsed.rounds, 'X', 'borde-aplanado');
    const armNorm = solveCrochetPiece(armParsed, armParsed.rounds, 'X', 'normal');
    // Top rim X span should be pinched narrower than normal
    const rimSpanX = (s: ReturnType<typeof solveCrochetPiece>) => {
      const r = s.rings[s.rings.length - 1];
      let minX = Infinity;
      let maxX = -Infinity;
      for (let j = 0; j < r.count; j += 1) {
        const x = s.positions[(r.nodeStart + j) * 3];
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
      return maxX - minX;
    };
    expect(rimSpanX(armFlat)).toBeLessThan(rimSpanX(armNorm) * 0.6);

    const sampleSpot = `MANCHA
Forma: parche
1v: am de 6pb (6)
2v: 6aum (12)`;
    const spotParsed = parseCrochetPattern(sampleSpot, DEFAULT_YARN_PALETTE).pieces[0];
    const spotFlat = solveCrochetPiece(spotParsed, spotParsed.rounds, 'X', 'parche');
    const spotNorm = solveCrochetPiece(spotParsed, spotParsed.rounds, 'X', 'normal');
    // Convex contact-lens curve: center bottomCap stays at y = 0 while rim curves back gently (~0.08)
    expect(spotFlat.positions[1]).toBe(0);
    expect(spotFlat.height).toBeGreaterThan(0.05);
    expect(spotFlat.height).toBeLessThan(spotNorm.height * 0.65);

    const bodyWithNeck = `CUERPO
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: (2pb, 1aum)×6 (24)
5v-7v: 24pb (24)
8v: (2pb, 1dism)×6 (18)
9v: (1pb, 1dism)×6 (12)
10v-14v: 12pb (12)`;
    const bodyParsed = parseCrochetPattern(bodyWithNeck, DEFAULT_YARN_PALETTE).pieces[0];
    const solvedBody = solveCrochetPiece(bodyParsed, bodyParsed.rounds, 'X');
    expect(solvedBody.torsoHeight).toBeLessThan(solvedBody.height * 0.8);
  });

  it('produce vueltas más altas para dpa y tpa que para pa', () => {
    const makeTall = (stitch: string) => `ALTURA
1v: am de 12pb (12)
2v: 12${stitch} (12)`;

    const avgY = (stitch: string) => {
      const p = parseCrochetPattern(makeTall(stitch), DEFAULT_YARN_PALETTE).pieces[0];
      const s = solveCrochetPiece(p, p.rounds, 'X');
      const r = s.rings[1];
      let sum = 0;
      for (let j = 0; j < r.count; j += 1) {
        sum += s.positions[(r.nodeStart + j) * 3 + 1];
      }
      return sum / r.count;
    };

    const paY = avgY('pa');
    const dpaY = avgY('dpa');
    const tpaY = avgY('tpa');
    expect(dpaY).toBeGreaterThan(paY + 0.1);
    expect(tpaY).toBeGreaterThan(dpaY + 0.1);
  });

  it('alinea la mitad de la vuelta al frente (+Z) para tapestry y mantiene esferas firmes', () => {
    const ball = `ESFERA
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: (2pb, 1aum)×6 (24)
5v: (3pb, 1aum)×6 (30)
6v-9v: 30pb (30)
10v: (3pb, 1dism)×6 (24)
11v: (2pb, 1dism)×6 (18)
12v: (1pb, 1dism)×6 (12)
13v: 6dism (6)`;
    const p = parseCrochetPattern(ball, DEFAULT_YARN_PALETTE).pieces[0];
    const s = solveCrochetPiece(p, p.rounds, 'X');
    const ratio = s.height / (2 * s.maxRadius);
    expect(ratio).toBeGreaterThanOrEqual(0.88);
    expect(ratio).toBeLessThanOrEqual(1.12);

    // Pure ring check: stitch j = count / 2 sits dead-center front (+Z)
    const ring = `ANILLO
1v: am de 12pb (12)`;
    const rp = parseCrochetPattern(ring, DEFAULT_YARN_PALETTE).pieces[0];
    const rs = solveCrochetPiece(rp, rp.rounds, 'X');
    const midIdx = rs.rings[0].nodeStart + 6;
    expect(rs.positions[midIdx * 3 + 2]).toBeGreaterThan(0);
    expect(Math.abs(rs.positions[midIdx * 3])).toBeLessThan(0.25);
  });

  it('fuerza tapa inferior en piezas de 1 vuelta (>12 pts) para evitar mallas vacías WebGL', () => {
    const singleBig = `PETALO
1v: 19pb (19)`;
    const p = parseCrochetPattern(singleBig, DEFAULT_YARN_PALETTE).pieces[0];
    const s = solveCrochetPiece(p, p.rounds, 'X');
    expect(s.hasBottomCap).toBe(true);
    expect(s.bottomCapNode).toBeGreaterThanOrEqual(0);
  });

  it('resuelve filas abiertas (filas) y hojas almendradas (hoja) con normales hacia +Z', () => {
    const openRows = `OREJA
Forma: filas
1v: 6cad (6)
2v: 6pb, 1 cad y gire (6)
3v: 1dism, 2pb, 1dism (4)`;
    const op = parseCrochetPattern(openRows, DEFAULT_YARN_PALETTE).pieces[0];
    const os = solveCrochetPiece(op, op.rounds, 'X', op.shapeMode);
    expect(os.isOpenRows).toBe(true);
    let minX = Infinity;
    let maxX = -Infinity;
    for (let i = 0; i < os.nodeCount; i += 1) {
      expect(Number.isFinite(os.positions[i * 3])).toBe(true);
      expect(Number.isFinite(os.positions[i * 3 + 1])).toBe(true);
      expect(Number.isFinite(os.positions[i * 3 + 2])).toBe(true);
      minX = Math.min(minX, os.positions[i * 3]);
      maxX = Math.max(maxX, os.positions[i * 3]);
    }
    expect(maxX - minX).toBeGreaterThan(0.5);

    const leaf = `HOJA
Forma: hoja
1v: am de 6pb (6)
2v: 6aum (12)
3v: 12pb (12)`;
    const lp = parseCrochetPattern(leaf, DEFAULT_YARN_PALETTE).pieces[0];
    const ls = solveCrochetPiece(lp, lp.rounds, 'X', lp.shapeMode);
    expect(ls.height).toBeGreaterThan(0.5);
    for (let i = 0; i < ls.nodeCount; i += 1) {
      expect(ls.normals[i * 3 + 2]).toBeGreaterThan(0.8);
    }
  });

  it('aplica orientaciones arriba-abajo y horizontal y aplana suelas tempranas BLO en y=0', () => {
    const topDown = `CABEZA
Sentido: arriba-abajo
1v: am de 6pb (6)
2v: 6aum (12)
3v: 12pb (12)
4v: 6dism (6)`;
    const tp = parseCrochetPattern(topDown, DEFAULT_YARN_PALETTE).pieces[0];
    const ts = solveCrochetPiece(tp, tp.rounds, 'X');
    expect(ts.ringAvgY[0]).toBeGreaterThan(ts.ringAvgY[ts.ringAvgY.length - 1]);

    const horiz = `CABEZA
Sentido: horizontal
1v: am de 6pb (6)
2v: 6aum (12)
3v: 12pb (12)
4v: 6dism (6)`;
    const hp = parseCrochetPattern(horiz, DEFAULT_YARN_PALETTE).pieces[0];
    const hs = solveCrochetPiece(hp, hp.rounds, 'X');
    expect(hs.ringAvgZ[0]).toBeGreaterThan(hs.ringAvgZ[hs.ringAvgZ.length - 1]);

    const boot = `PIE
1v: am de 6pb (6)
2v: 6aum (12)
3v: 12pb BLO (12)
4v: 12pb (12)
5v: 12pb (12)`;
    const bp = parseCrochetPattern(boot, DEFAULT_YARN_PALETTE).pieces[0];
    const bs = solveCrochetPiece(bp, bp.rounds, 'X');
    for (let r = 0; r < 2; r += 1) {
      const rr = bs.rings[r];
      for (let j = 0; j < rr.count; j += 1) {
        const y = bs.positions[(rr.nodeStart + j) * 3 + 1];
        expect(Math.abs(y)).toBeLessThan(1e-4);
      }
    }
  });

  it('modela aumentos asimétricos de frente en cabezas horizontales y calcula lateralRadius menor a maxRadius', () => {
    const browHead = `CABEZA
Sentido: horizontal
1v: 6pb en am (6)
2v: 6aum (12)
3v: (1pb, 1aum) 6x (18)
4v: (2pb, 1aum) 6x (24)
5v: (3pb, 1aum) 6x (30)
6v-8v: 30pb (30)
9v: 9pb, (1pb, 1aum) 6x, 9pb (36)
10v: 9pb, (2pb, 1aum) 6x, 9pb (42)
11v-13v: 42pb (42)
14v: (5pb, 1dism) 6x (36)
15v: (4pb, 1dism) 6x (30)
16v: (3pb, 1dism) 6x (24)
17v: (2pb, 1dism) 6x (18)
18v: (1pb, 1dism) 6x (12)
19v: 6dism (6)`;
    const hp = parseCrochetPattern(browHead, DEFAULT_YARN_PALETTE).pieces[0];
    const hs = solveCrochetPiece(hp, hp.rounds, 'X');

    expect(hs.lateralRadius).toBeLessThan(hs.maxRadius);

    // Mid-Y of snout ring (r5) should sit noticeably lower than mid-Y of expanded brow/skull ring (r11)
    const ringMidY = (rIdx: number) => {
      const rr = hs.rings[rIdx];
      let minY = Infinity;
      let maxY = -Infinity;
      for (let j = 0; j < rr.count; j += 1) {
        const y = hs.positions[(rr.nodeStart + j) * 3 + 1];
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      return (minY + maxY) * 0.5;
    };
    expect(ringMidY(10)).toBeGreaterThan(ringMidY(4) + 0.12);
  });

  it('mantiene plano un disco euclidiano abierto (+6 pts/vuelta) sin relleno', () => {
    const flatDisk = `DISCO
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: (2pb, 1aum)×6 (24)
5v: (3pb, 1aum)×6 (30)`;
    const p = parseCrochetPattern(flatDisk, DEFAULT_YARN_PALETTE).pieces[0];
    const s = solveCrochetPiece(p, p.rounds, 'X');
    const ratio = s.height / (2 * s.maxRadius);
    expect(ratio).toBeLessThan(0.30);
    expect(Number.isFinite(s.meanStrain)).toBe(true);
  });

  it('desarrolla pandeo hiperbólico fuera del plano cuando el perímetro crece rápido (+12 / ×2)', () => {
    const ruffle = `VOLANTE
1v: am de 6pb (6)
2v: 6aum (12)
3v: 12aum (24)
4v: 24aum (48)`;
    const p = parseCrochetPattern(ruffle, DEFAULT_YARN_PALETTE).pieces[0];
    const s = solveCrochetPiece(p, p.rounds, 'X');
    const lastR = s.rings[s.rings.length - 1];
    let minY = Infinity;
    let maxY = -Infinity;
    for (let j = 0; j < lastR.count; j += 1) {
      const y = s.positions[(lastR.nodeStart + j) * 3 + 1];
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    expect(maxY - minY).toBeGreaterThan(0.25);
    expect(s.meanStrain).toBeLessThan(1.35);
  });

  it('curva realmente el eje 3D de un tubo asimétrico (codo/banana con aum y dism opuestos)', () => {
    const curvedTube = `CODO
1v: am de 18pb (18)
2v-7v: 3aum, 4pb, 3dism, 5pb (18)`;
    const parsed = parseCrochetPattern(curvedTube, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);
    const p = parsed.pieces[0];
    const s = solveCrochetPiece(p, p.rounds, 'X');
    const r0 = s.rings[0];
    const rLast = s.rings[s.rings.length - 1];
    const c0 = ringCentroid(s.positions, r0.nodeStart, r0.count);
    const cLast = ringCentroid(s.positions, rLast.nodeStart, rLast.count);
    const lateralShift = Math.hypot(cLast.x - c0.x, cLast.z - c0.z);

    // Intrinsic angle between the ring plane normal of r0 and the ring plane normal of rLast
    const ringNormal = (r: typeof r0): [number, number, number] => {
      const pA = r.nodeStart;
      const pB = r.nodeStart + Math.floor(r.count / 3);
      const pC = r.nodeStart + Math.floor((2 * r.count) / 3);
      const ax = s.positions[pB * 3] - s.positions[pA * 3];
      const ay = s.positions[pB * 3 + 1] - s.positions[pA * 3 + 1];
      const az = s.positions[pB * 3 + 2] - s.positions[pA * 3 + 2];
      const bx = s.positions[pC * 3] - s.positions[pA * 3];
      const by = s.positions[pC * 3 + 1] - s.positions[pA * 3 + 1];
      const bz = s.positions[pC * 3 + 2] - s.positions[pA * 3 + 2];
      const nx = ay * bz - az * by;
      const ny = az * bx - ax * bz;
      const nz = ax * by - ay * bx;
      const len = Math.hypot(nx, ny, nz) || 1;
      return [nx / len, ny / len, nz / len];
    };
    const n0 = ringNormal(r0);
    const nLast = ringNormal(rLast);
    const dot = Math.max(-1, Math.min(1, n0[0] * nLast[0] + n0[1] * nLast[1] + n0[2] * nLast[2]));
    const bendDeg = (Math.acos(dot) * 180) / Math.PI;

    expect(lateralShift).toBeGreaterThan(0.6);
    expect(bendDeg).toBeGreaterThan(35);
    expect(s.meanStrain).toBeLessThan(1.15);
  });

  it('genera una sección oblonga real desde una cadena oval nativa sin Forma: oval', () => {
    const ovalPattern = `HOCICO
1v: 6cad (6)
2v: desde la 2da cad: 1aum, 3pb, 1aum3, 3pb, 1pb (12)
3v-5v: 12pb (12)`;
    const parsed = parseCrochetPattern(ovalPattern, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);
    const p = parsed.pieces[0];
    expect(p.startStyle).toBe('cadena-oval');
    const s = solveCrochetPiece(p, p.rounds, 'X');
    const rWall = s.rings[2];
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let j = 0; j < rWall.count; j += 1) {
      const idx = rWall.nodeStart + j;
      minX = Math.min(minX, s.positions[idx * 3]);
      maxX = Math.max(maxX, s.positions[idx * 3]);
      minZ = Math.min(minZ, s.positions[idx * 3 + 2]);
      maxZ = Math.max(maxZ, s.positions[idx * 3 + 2]);
    }
    expect(maxX - minX).toBeGreaterThan((maxZ - minZ) * 1.3);
  });

  it('pinza el borde superior físicamente al detectar cierre doblado sin Forma: borde-aplanado', () => {
    const foldedText = `OREJA
1v: am de 6pb (6)
2v: 6aum (12)
3v-6v: 12pb (12)
Doblar y cerrar tomando ambos lados`;
    const normalText = `OREJA
1v: am de 6pb (6)
2v: 6aum (12)
3v-6v: 12pb (12)`;
    const fp = parseCrochetPattern(foldedText, DEFAULT_YARN_PALETTE);
    expect(fp.hasErrors).toBe(false);
    expect(fp.pieces[0].closeStyle).toBe('doblado');
    const fs = solveCrochetPiece(fp.pieces[0], fp.pieces[0].rounds, 'X');
    const ns = solveCrochetPiece(
      parseCrochetPattern(normalText, DEFAULT_YARN_PALETTE).pieces[0],
      parseCrochetPattern(normalText, DEFAULT_YARN_PALETTE).pieces[0].rounds,
      'X'
    );
    const rimSpanX = (s: ReturnType<typeof solveCrochetPiece>) => {
      const r = s.rings[s.rings.length - 1];
      let minX = Infinity;
      let maxX = -Infinity;
      for (let j = 0; j < r.count; j += 1) {
        const x = s.positions[(r.nodeStart + j) * 3];
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
      return maxX - minX;
    };
    expect(rimSpanX(fs)).toBeLessThan(rimSpanX(ns) * 0.55);
  });

  it('responde físicamente a Relleno: firme vs sin-relleno y hunde cuencas con Tensar: ojos', () => {
    const makeBall = (extra: string) => `BOLA
${extra}
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: (2pb, 1aum)×6 (24)
5v-8v: 24pb (24)
9v: (2pb, 1dism)×6 (18)
10v: (1pb, 1dism)×6 (12)
11v: 6dism (6)`;

    const firm = solveCrochetPiece(
      parseCrochetPattern(makeBall('Relleno: firme'), DEFAULT_YARN_PALETTE).pieces[0],
      parseCrochetPattern(makeBall('Relleno: firme'), DEFAULT_YARN_PALETTE).pieces[0].rounds,
      'X'
    );
    const unstuffed = solveCrochetPiece(
      parseCrochetPattern(makeBall('Relleno: sin-relleno'), DEFAULT_YARN_PALETTE).pieces[0],
      parseCrochetPattern(makeBall('Relleno: sin-relleno'), DEFAULT_YARN_PALETTE).pieces[0].rounds,
      'X'
    );
    const calcApproxVol = (s: ReturnType<typeof solveCrochetPiece>) => {
      let vol = 0;
      for (let r = 0; r < s.rings.length; r += 1) {
        const rr = s.rings[r];
        let rSum = 0;
        for (let j = 0; j < rr.count; j += 1) {
          const idx = rr.nodeStart + j;
          rSum += Math.hypot(s.positions[idx * 3] - s.centroidX, s.positions[idx * 3 + 2] - s.centroidZ);
        }
        const avgR = rSum / rr.count;
        vol += avgR * avgR;
      }
      return vol * (s.height / s.rings.length);
    };
    expect(calcApproxVol(unstuffed)).toBeLessThan(calcApproxVol(firm));

    // Soft sculpting tie: eyes on round 7 pulled closer together vs untied head
    const tied = solveCrochetPiece(
      parseCrochetPattern(makeBall('Tensar: ojos, 7v, 35%'), DEFAULT_YARN_PALETTE).pieces[0],
      parseCrochetPattern(makeBall('Tensar: ojos, 7v, 35%'), DEFAULT_YARN_PALETTE).pieces[0].rounds,
      'X'
    );
    const eyeSpan = (s: ReturnType<typeof solveCrochetPiece>) => {
      const rr = s.rings[6];
      const findByAz = (az: number) => {
        let best = rr.nodeStart;
        let bestDot = -Infinity;
        const tx = Math.sin(az);
        const tz = Math.cos(az);
        for (let j = 0; j < rr.count; j += 1) {
          const idx = rr.nodeStart + j;
          const dx = s.positions[idx * 3] - s.centroidX;
          const dz = s.positions[idx * 3 + 2] - s.centroidZ;
          const d = Math.hypot(dx, dz) || 1;
          const dot = (dx * tx + dz * tz) / d;
          if (dot > bestDot) {
            bestDot = dot;
            best = idx;
          }
        }
        return best;
      };
      const l = findByAz((28 * Math.PI) / 180);
      const r = findByAz((-28 * Math.PI) / 180);
      return Math.hypot(
        s.positions[l * 3] - s.positions[r * 3],
        s.positions[l * 3 + 1] - s.positions[r * 3 + 1],
        s.positions[l * 3 + 2] - s.positions[r * 3 + 2]
      );
    };
    expect(eyeSpan(tied)).toBeLessThan(eyeSpan(firm) * 0.9);
  });

  it('resuelve vueltas cortas parciales (isShortRow) como cuña frontal sin NaN ni encoger el tubo', () => {
    const pattern = `TALON
1v: am de 6pb (6)
2v: 6aum (12)
3v: 12pb (12)
4v: 5pb, girar (5)
5v: 12pb (12)`;
    const parsed = parseCrochetPattern(pattern, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);
    const p = parsed.pieces[0];
    const s = solveCrochetPiece(p, p.rounds, 'X');

    for (let i = 0; i < s.positions.length; i += 1) {
      expect(Number.isFinite(s.positions[i])).toBe(true);
    }
    expect(Number.isFinite(s.meanStrain)).toBe(true);
    const shortRing = s.rings[3];
    expect(shortRing.round.isShortRow).toBe(true);
    expect(s.ringAvgZ[3]).toBeGreaterThan(0.2);
  });

  it('achata y redondea una calabaza con Gajos: 6 frente a la versión lisa', () => {
    const base = (extra: string) => `CALABAZA
${extra}
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: (2pb, 1aum)×6 (24)
5v-9v: 24pb (24)
10v: (2pb, 1dism)×6 (18)
11v: (1pb, 1dism)×6 (12)
12v: 6dism (6)`;
    const smoothP = parseCrochetPattern(base(''), DEFAULT_YARN_PALETTE).pieces[0];
    const ribbedP = parseCrochetPattern(base('Gajos: 6'), DEFAULT_YARN_PALETTE).pieces[0];
    const smooth = solveCrochetPiece(smoothP, smoothP.rounds, 'X');
    const ribbed = solveCrochetPiece(ribbedP, ribbedP.rounds, 'X');

    expect(ribbed.height).toBeLessThan(smooth.height * 0.9);
    expect(2 * ribbed.maxRadius).toBeGreaterThan(ribbed.height);
  });

  it('redondea una cabeza chibi de 48pb rectos con relleno natural sin NaN ni tensión excesiva', () => {
    const chibiHead = `CABEZA
Color: negro
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: (2pb, 1aum)×6 (24)
5v: (3pb, 1aum)×6 (30)
6v: (4pb, 1aum)×6 (36)
7v: (5pb, 1aum)×6 (42)
8v: (6pb, 1aum)×6 (48)
9v-16v: 48pb (48)
17v: (6pb, 1dism)×6 (42)
18v: (5pb, 1dism)×6 (36)
19v: (4pb, 1dism)×6 (30)
20v: (3pb, 1dism)×6 (24)`;
    const p = parseCrochetPattern(chibiHead, DEFAULT_YARN_PALETTE).pieces[0];
    const s = solveCrochetPiece(p, p.rounds, 'X');

    for (let i = 0; i < s.positions.length; i += 1) {
      expect(Number.isFinite(s.positions[i])).toBe(true);
    }
    const flatCylinderR = (48 * STITCH_STYLE_PARAMS.X.stitchWidth) / (2 * Math.PI);
    expect(s.maxRadius).toBeGreaterThan(flatCylinderR);
    expect(s.meanStrain).toBeGreaterThan(0.85);
    expect(s.meanStrain).toBeLessThan(1.25);
  });

  it('detecta headRegion en piezas combinadas de cabeza y cuerpo tejidas arriba-abajo', () => {
    const combinedTopDown = `CABEZA Y CUERPO
Color: negro
Orientación: arriba-abajo
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: (2pb, 1aum)×6 (24)
5v: (3pb, 1aum)×6 (30)
6v-8v: 30pb (30)
9v: (3pb, 1dism)×6 (24)
10v: (2pb, 1dism)×6 (18)
11v: (1pb, 1dism)×6 (12)
12v: 12pb (12)
13v: (1pb, 1aum)×6 (18)
14v-15v: 18pb (18)
16v: (1pb, 1dism)×6 (12)
17v: 6dism (6)`;
    const p = parseCrochetPattern(combinedTopDown, DEFAULT_YARN_PALETTE).pieces[0];
    const s = solveCrochetPiece(p, p.rounds, 'X');

    expect(s.orientation).toBe('arriba-abajo');
    expect(s.headRegion).not.toBeNull();
    expect(s.headRegion!.startY).toBeLessThan(s.headRegion!.endY);
    expect(s.headRegion!.startY).toBeGreaterThan(0);
    expect(s.torsoHeight).toBeCloseTo(s.headRegion!.startY, 4);
  });
});
