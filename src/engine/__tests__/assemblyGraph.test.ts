import { describe, expect, it } from 'vitest';
import { DEFAULT_GIRAFFE_PATTERN, DEFAULT_YARN_PALETTE } from '../../data/defaultPattern';
import { parseCrochetPattern } from '../../parser/crochetParser';
import { detectNeckTubeInfo, resolveAssemblyGraph } from '../assemblyGraph';

describe('assemblyGraph', () => {
  it('detecta automáticamente el cuello estructural largo en un CUERPO con remate estrecho', () => {
    const pattern = `CUERPO
Color: amarillo
1v: am de 6pb (6)
2v: 6aum (12)
3v: (1pb, 1aum)×6 (18)
4v: (2pb, 1aum)×6 (24)
5v-7v: 24pb (24)
8v: (2pb, 1dism)×6 (18)
9v: (1pb, 1dism)×6 (12)
10v-14v: 12pb (12)

CABEZA
Color: amarillo
1v: am de 6pb (6)
2v: 6aum (12)`;

    const parsed = parseCrochetPattern(pattern, DEFAULT_YARN_PALETTE);
    const neck = detectNeckTubeInfo(parsed.pieces[0]);
    expect(neck.hasNeckTube).toBe(true);
    expect(neck.neckRoundsCount).toBeGreaterThanOrEqual(5);

    const graph = resolveAssemblyGraph(parsed);
    const headConn = graph.byId.get(parsed.pieces[1].id);
    expect(headConn?.parentName).toBe('CUERPO');
    expect(headConn?.joinType).toBe('incrustado');
    expect(headConn?.insertDepth).toBeCloseTo(0.78, 2);
  });

  it('respeta directivas explícitas Forma y Conectar del patrón real de jirafa', () => {
    const parsed = parseCrochetPattern(DEFAULT_GIRAFFE_PATTERN, DEFAULT_YARN_PALETTE);
    const graph = resolveAssemblyGraph(parsed);

    expect(graph.rootId).toBe(parsed.pieces[0].id);

    const cabeza = graph.nodes.find((n) => n.role === 'head');
    expect(cabeza?.explicit).toBe(true);
    expect(cabeza?.joinType).toBe('incrustado');
    expect(cabeza?.insertDepth).toBeCloseTo(0.78, 2);

    const brazos = graph.nodes.find((n) => n.role === 'arm');
    expect(brazos?.shapeMode).toBe('borde-aplanado');
    expect(brazos?.joinType).toBe('aplanado');
    expect(brazos?.heightRatio).toBeCloseTo(0.76, 2);

    const orejas = graph.nodes.find((n) => n.role === 'ear');
    expect(orejas?.shapeMode).toBe('plana');

    const hocico = graph.nodes.find((n) => n.role === 'snout');
    expect(hocico?.shapeMode).toBe('oval');

    const manchas = graph.nodes.filter((n) => n.role === 'spot');
    expect(manchas).toHaveLength(2);
    expect(manchas.every((m) => m.shapeMode === 'parche' && m.joinType === 'parche')).toBe(true);

    // Topological order guarantees every parent appears before its children
    const seen = new Set<string>();
    for (const node of graph.topoOrder) {
      if (node.parentId) {
        expect(seen.has(node.parentId)).toBe(true);
      }
      seen.add(node.pieceId);
    }
  });

  it('rompe ciclos accidentales de conexión sin colapsar', () => {
    const cyclic = `PIEZA A
Color: amarillo
Conectar: PIEZA B, arriba, cosido
1v: am de 6pb (6)

PIEZA B
Color: café
Conectar: PIEZA A, arriba, cosido
1v: am de 6pb (6)`;

    const parsed = parseCrochetPattern(cyclic, DEFAULT_YARN_PALETTE);
    const graph = resolveAssemblyGraph(parsed);
    expect(graph.topoOrder).toHaveLength(2);
    // At least one node must have been promoted to root to break the cycle
    expect(graph.nodes.some((n) => n.parentId === null)).toBe(true);
  });

  it('resuelve rol scarf, zona cuello, forma bufanda y unión sentado', () => {
    const pattern = `CUERPO
Color: negro
1v: am de 6pb (6)
2v: 6aum (12)

PATAS (×2)
Color: naranja
Forma: plana
Conectar: CUERPO, abajo, sentado, prof 30%, ángulo 22°
1v: am de 6pb (6)

BUFANDA
Color: rojo
1v: 18cad (18)`;
    const parsed = parseCrochetPattern(pattern, DEFAULT_YARN_PALETTE);
    const graph = resolveAssemblyGraph(parsed);

    const legs = graph.nodes.find((n) => n.role === 'leg');
    expect(legs?.joinType).toBe('sentado');
    expect(legs?.zone).toBe('abajo');

    const scarf = graph.nodes.find((n) => n.role === 'scarf');
    expect(scarf?.zone).toBe('cuello');
    expect(scarf?.shapeMode).toBe('bufanda');
    expect(scarf?.parentName).toBe('CUERPO');
  });

  it('infiere roles peluca, gafas, pétalos y hojas sobre tallo sin cuerpo', () => {
    const pattern = `TALLO
Color: verde
1v: am de 6pb (6)

CABEZA
Color: piel
Conectar: TALLO, arriba, incrustado
1v: am de 6pb (6)

PELUCA
Color: blanco
1v: am de 6pb (6)

GAFAS
Color: negro
1v: am de 6pb (6)

PETALOS CHICOS (×15)
Color: amarillo
1v: 15pb (15)

HOJAS (×2)
Color: verde
1v: am de 6pb (6)`;
    const parsed = parseCrochetPattern(pattern, DEFAULT_YARN_PALETTE);
    const graph = resolveAssemblyGraph(parsed);

    const hair = graph.nodes.find((n) => n.role === 'hair');
    expect(hair?.shapeMode).toBe('peluca');
    expect(hair?.parentName).toBe('CABEZA');

    const glasses = graph.nodes.find((n) => n.role === 'glasses');
    expect(glasses?.shapeMode).toBe('gafas');
    expect(glasses?.parentName).toBe('CABEZA');

    const petals = graph.nodes.find((n) => n.role === 'petal');
    expect(petals?.shapeMode).toBe('corona-floral');
    expect(petals?.parentName).toBe('CABEZA');

    const leaves = graph.nodes.find((n) => n.role === 'leaf');
    expect(leaves?.shapeMode).toBe('hoja');
    expect(leaves?.parentName).toBe('TALLO');
  });

  it('propaga attachRowRange y azimuthOffsetStitches (explícito y en prosa) y deriva heightRatio', () => {
    const pattern = `CABEZA
Color: amarillo
1v: am de 6pb (6)
2v-16v: 6pb (6)

OREJAS (×2)
Color: café
Conectar: CABEZA, lados, cosido, vuelta 12v-15v, desp 2 pts
1v: am de 6pb (6)

MANCHA
Color: café
Coser entre las vueltas 5 y 7
1v: am de 6pb (6)`;

    const parsed = parseCrochetPattern(pattern, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);
    const graph = resolveAssemblyGraph(parsed);

    const ears = graph.byId.get(parsed.pieces[1].id);
    expect(ears?.attachRowRange).toEqual([12, 15]);
    expect(ears?.azimuthOffsetStitches).toBe(2);
    expect(ears?.heightRatio).toBeCloseTo((13.5 - 1) / (16 - 1), 2);
    expect(ears?.autoSummary).toContain('12v-15v');

    const spot = graph.byId.get(parsed.pieces[2].id);
    expect(spot?.attachRowRange).toEqual([5, 7]);
    expect(spot?.heightRatio).toBeCloseTo((6 - 1) / (16 - 1), 2);
    expect(spot?.autoSummary).toContain('5v-7v');
  });
});
