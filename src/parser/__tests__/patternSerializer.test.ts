import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GIRAFFE_PATTERN,
  DEFAULT_YARN_PALETTE,
  PUMPKIN_KEYCHAIN_PATTERN,
} from '../../data/defaultPattern';
import { parseCrochetPattern } from '../crochetParser';
import {
  buildSmartDecreaseExpr,
  buildSmartIncreaseExpr,
  parseToVisualModel,
  serializeVisualModel,
} from '../patternSerializer';

describe('patternSerializer (sincronización Visual ↔ Código)', () => {
  it('hace round-trip sin errores para la jirafita preservando multiplicadores y total de puntos', () => {
    const originalParsed = parseCrochetPattern(DEFAULT_GIRAFFE_PATTERN, DEFAULT_YARN_PALETTE);
    const visual = parseToVisualModel(DEFAULT_GIRAFFE_PATTERN, DEFAULT_YARN_PALETTE);
    const serialized = serializeVisualModel(visual);
    const reparsed = parseCrochetPattern(serialized, DEFAULT_YARN_PALETTE);

    expect(reparsed.hasErrors).toBe(false);
    expect(reparsed.errorRoundsCount).toBe(0);
    expect(reparsed.pieces).toHaveLength(originalParsed.pieces.length);
    expect(reparsed.totalStitches).toBe(originalParsed.totalStitches);
    expect(serialized).toContain('PATAS (×2)');
    expect(serialized).toContain('7v-9v: 36pb (36)');
    expect(serialized).toContain('Forma: oval');
    expect(serialized).toContain('Conectar: CUERPO, arriba, incrustado');
  });

  it('hace round-trip sin errores para la calabaza preservando rangos y gajos', () => {
    const originalParsed = parseCrochetPattern(PUMPKIN_KEYCHAIN_PATTERN, DEFAULT_YARN_PALETTE);
    const visual = parseToVisualModel(PUMPKIN_KEYCHAIN_PATTERN, DEFAULT_YARN_PALETTE);
    const serialized = serializeVisualModel(visual);
    const reparsed = parseCrochetPattern(serialized, DEFAULT_YARN_PALETTE);

    expect(reparsed.hasErrors).toBe(false);
    expect(reparsed.errorRoundsCount).toBe(0);
    expect(reparsed.totalStitches).toBe(originalParsed.totalStitches);
    expect(reparsed.pieces[0].ribsCount).toBe(6);
    expect(serialized).toContain('Gajos: 6');
    expect(serialized).toContain('5v-9v: 24pb (24)');
  });

  it('genera atajos inteligentes de aumentos (+6) y disminuciones (-6)', () => {
    expect(buildSmartIncreaseExpr(6)).toBe('6aum');
    expect(buildSmartIncreaseExpr(12)).toBe('(1pb, 1aum)×6');
    expect(buildSmartIncreaseExpr(18)).toBe('(2pb, 1aum)×6');
    expect(buildSmartIncreaseExpr(24)).toBe('(3pb, 1aum)×6');

    expect(buildSmartDecreaseExpr(24)).toBe('(2pb, 1dism)×6');
    expect(buildSmartDecreaseExpr(18)).toBe('(1pb, 1dism)×6');
    expect(buildSmartDecreaseExpr(12)).toBe('6dism');
  });

  it('preserva cambios de color inline (tapestry) en round-trip Visual ↔ Código', () => {
    const tapestry = `CABEZA
Color: negro
1v: am de 12pb (12)
2v: 4pb, Cambio de color (blanco), 4pb, Cambio de color (negro), 4pb (12)`;
    const visual = parseToVisualModel(tapestry, DEFAULT_YARN_PALETTE);
    const serialized = serializeVisualModel(visual);
    const reparsed = parseCrochetPattern(serialized, DEFAULT_YARN_PALETTE);

    expect(reparsed.hasErrors).toBe(false);
    const colors = reparsed.pieces[0].rounds[1].stitches.map((s) => s.colorName);
    expect(colors.slice(0, 4).every((c) => c === 'Negro')).toBe(true);
    expect(colors.slice(4, 8).every((c) => c === 'Blanco')).toBe(true);
    expect(colors.slice(8, 12).every((c) => c === 'Negro')).toBe(true);
  });
});
