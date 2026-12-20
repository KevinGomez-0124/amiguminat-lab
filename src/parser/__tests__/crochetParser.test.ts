import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GIRAFFE_PATTERN,
  DEFAULT_YARN_PALETTE,
  PATTERN_PRESETS,
} from '../../data/defaultPattern';
import { parseCrochetPattern } from '../crochetParser';

describe('parseCrochetPattern', () => {
  it('valida correctamente los 3 presets (jirafa, bolita, curva) sin errores', () => {
    for (const preset of Object.values(PATTERN_PRESETS)) {
      const parsed = parseCrochetPattern(preset.pattern, DEFAULT_YARN_PALETTE);
      expect(parsed.hasErrors, `Preset ${preset.id} debería ser válido`).toBe(false);
      expect(parsed.errorRoundsCount).toBe(0);
    }
  });

  it('valida correctamente el patrón precargado de la jirafita AMIGUMINAT', () => {
    const parsed = parseCrochetPattern(DEFAULT_GIRAFFE_PATTERN, DEFAULT_YARN_PALETTE);

    expect(parsed.hasErrors).toBe(false);
    expect(parsed.errorRoundsCount).toBe(0);
    expect(parsed.pieces).toHaveLength(7);
    expect(parsed.totalPhysicalPieces).toBe(11);
    expect(parsed.totalRoundsUnique).toBe(75);
    expect(parsed.validRoundsCount).toBe(75);
    expect(parsed.totalStitches).toBe(1488);

    const byColor = new Map<string, number>();
    for (const piece of parsed.pieces) {
      for (const round of piece.rounds) {
        for (const stitch of round.stitches) {
          byColor.set(stitch.colorName, (byColor.get(stitch.colorName) ?? 0) + piece.quantity);
        }
      }
    }

    expect(byColor.get('Amarillo')).toBe(1194);
    expect(byColor.get('Café')).toBe(204);
    expect(byColor.get('Blanco')).toBe(90);
  });

  it('expande rangos de vueltas correctamente', () => {
    const input = `CUERPO
Color: amarillo
1v: am de 22pb (22)
6v-8v: 22pb`;

    const parsed = parseCrochetPattern(input, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);
    expect(parsed.pieces[0].rounds).toHaveLength(4);
    expect(parsed.pieces[0].rounds.map((r) => r.label)).toEqual(['1v', '6v', '7v', '8v']);
    expect(parsed.totalStitches).toBe(88);
  });

  it('valida expresiones complejas con grupos repetidos y remanentes', () => {
    const input = `PIEZA
18v: am de 52pb (52)
19v: (6pb, 1dism)×6, 4pb (46)`;

    const parsed = parseCrochetPattern(input, DEFAULT_YARN_PALETTE);
    const round19 = parsed.pieces[0].rounds[1];

    expect(round19.status).toBe('valid');
    expect(round19.consumedCount).toBe(52);
    expect(round19.producedCount).toBe(46);
    expect(round19.declaredCount).toBe(46);
  });

  it('detecta errores cuando el conteo escrito no coincide con el calculado', () => {
    const input = `CABEZA
1v: am de 6pb (6)
2v: 6aum (10)`;

    const parsed = parseCrochetPattern(input, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(true);
    expect(parsed.errorRoundsCount).toBe(1);
    expect(parsed.pieces[0].rounds[1].status).toBe('error');
    expect(parsed.pieces[0].rounds[1].messages[0]).toContain('Escrito (10)');
  });

  it('detecta errores cuando la base consumida no coincide con la vuelta anterior', () => {
    const input = `CABEZA
1v: am de 6pb (6)
2v: 8aum (16)`;

    const parsed = parseCrochetPattern(input, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(true);
    expect(parsed.errorRoundsCount).toBe(1);
    expect(parsed.pieces[0].rounds[1].status).toBe('error');
    expect(parsed.pieces[0].rounds[1].messages[0]).toContain('Consume 8 pts base');
  });

  it('soporta todos los puntos (am, pb, aum, dism, pma, pa, pd, cad, BLO, FLO) y cambios de color', () => {
    const input = `PRUEBA
Color: blanco
1v: am de 6pb (6)
2v: BLO 2pb, 1aum, 1dism, 1pma (6)
3v: FLO 2pa, 2pd, 1cad, Cambio de color (rosa coral), 2pb (7)`;

    const parsed = parseCrochetPattern(input, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);
    expect(parsed.pieces[0].rounds[1].loopMode).toBe('BLO');
    expect(parsed.pieces[0].rounds[2].loopMode).toBe('FLO');

    const lastStitchColors = parsed.pieces[0].rounds[2].stitches.slice(-2).map((s) => s.colorName);
    expect(lastStitchColors).toEqual(['Rosa Coral', 'Rosa Coral']);

    const heightRound2 = parsed.pieces[0].rounds[1].heightFactor;
    expect(heightRound2).toBeGreaterThan(1.0);
  });

  it('registra parentIndices exactos para aum, aum3, dism inv, aum pma, bobble/piña y hebras mixtas', () => {
    const input = `TOPO
1v: am de 8pb (8)
2v: 1pb, 1aum, 1aum3, 1dism inv, 1aum pma, 1bobble, 1piña (11)`;

    const parsed = parseCrochetPattern(input, DEFAULT_YARN_PALETTE);
    expect(parsed.hasErrors).toBe(false);

    const stitches = parsed.pieces[0].rounds[1].stitches;
    expect(stitches).toHaveLength(11);
    // 1pb -> parent [0]
    expect(stitches[0].parentIndices).toEqual([0]);
    // 1aum -> parents [1], [1]
    expect(stitches[1].parentIndices).toEqual([1]);
    expect(stitches[2].parentIndices).toEqual([1]);
    expect(stitches[1].shaping).toBe('inc');
    // 1aum3 -> parents [2], [2], [2]
    expect(stitches[3].parentIndices).toEqual([2]);
    expect(stitches[4].parentIndices).toEqual([2]);
    expect(stitches[5].parentIndices).toEqual([2]);
    // 1dism inv -> parents [3, 4]
    expect(stitches[6].parentIndices).toEqual([3, 4]);
    expect(stitches[6].shaping).toBe('dec');
    // 1aum pma -> parents [5], [5] con bodyType pma
    expect(stitches[7].parentIndices).toEqual([5]);
    expect(stitches[8].parentIndices).toEqual([5]);
    expect(stitches[7].bodyType).toBe('pma');
    // 1bobble -> parent [6], 1piña -> parent [7]
    expect(stitches[9].bodyType).toBe('bobble');
    expect(stitches[9].parentIndices).toEqual([6]);
    expect(stitches[10].bodyType).toBe('bobble');
    expect(stitches[10].parentIndices).toEqual([7]);

    // Mixto BLO/FLO dentro de la misma vuelta
    const mixed = parseCrochetPattern(
      `MIX\n1v: am de 12pb (12)\n2v: 6pb BLO, 6pb FLO (12)`,
      DEFAULT_YARN_PALETTE
    );
    expect(mixed.hasErrors).toBe(false);
    expect(mixed.pieces[0].rounds[1].stitches.slice(0, 6).every((s) => s.loopMode === 'BLO')).toBe(
      true
    );
    expect(mixed.pieces[0].rounds[1].stitches.slice(6).every((s) => s.loopMode === 'FLO')).toBe(
      true
    );
  });
});
