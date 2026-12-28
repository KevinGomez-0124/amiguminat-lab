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

  it('preserva Sentido, Ojos, Nariz y nuevas Forma (filas, corona-floral, peluca, gafas) en round-trip', () => {
    const src = `CABEZA
Color: piel
Sentido: horizontal
Ojos: 10v-11v
Nariz: 3v-4v, negro
1v: am de 6pb (6)
2v: 6pb (6)

OREJA
Color: café
Forma: filas
Sentido: arriba-abajo
1v: am de 6pb (6)

PETALOS (×12)
Color: amarillo
Forma: corona-floral
1v: 12pb (12)

PELUCA
Color: blanco
Forma: peluca
1v: am de 6pb (6)

GAFAS
Color: negro
Forma: gafas
1v: am de 6pb (6)`;
    const visual = parseToVisualModel(src, DEFAULT_YARN_PALETTE);
    const serialized = serializeVisualModel(visual);
    const reparsed = parseCrochetPattern(serialized, DEFAULT_YARN_PALETTE);

    expect(serialized).toContain('Sentido: horizontal');
    expect(serialized).toContain('Ojos: 10v-11v');
    expect(serialized).toContain('Nariz: 3v-4v');
    expect(serialized).toContain('Forma: filas');
    expect(serialized).toContain('Sentido: arriba-abajo');
    expect(serialized).toContain('Forma: corona-floral');
    expect(serialized).toContain('Forma: peluca');
    expect(serialized).toContain('Forma: gafas');

    expect(reparsed.pieces[0].orientation).toBe('horizontal');
    expect(reparsed.pieces[0].eyeRowRange).toEqual([10, 11]);
    expect(reparsed.pieces[0].noseRowRange).toEqual([3, 4]);
    expect(reparsed.pieces[1].shapeMode).toBe('filas');
    expect(reparsed.pieces[1].orientation).toBe('arriba-abajo');
    expect(reparsed.pieces[2].shapeMode).toBe('corona-floral');
    expect(reparsed.pieces[3].shapeMode).toBe('peluca');
    expect(reparsed.pieces[4].shapeMode).toBe('gafas');
  });

  it('preserva Cejas, Nariz por color y Boca en round-trip', () => {
    const src = `CABEZA
Color: amarillo miel
Ojos: 7v-8v
Cejas: negro
1v: am de 6pb (6)

HOCICO
Color: amarillo miel
Nariz: negro
Boca: rojo
1v: am de 6pb (6)`;
    const visual = parseToVisualModel(src, DEFAULT_YARN_PALETTE);
    const serialized = serializeVisualModel(visual);
    const reparsed = parseCrochetPattern(serialized, DEFAULT_YARN_PALETTE);

    expect(serialized).toContain('Cejas: negro');
    expect(serialized).toContain('Nariz: negro');
    expect(serialized).toContain('Boca: rojo');
    expect(reparsed.pieces[0].eyebrowColorHex).toBe('#1F1F22');
    expect(reparsed.pieces[1].noseColorHex).toBe('#1F1F22');
    expect(reparsed.pieces[1].mouthColorHex).toBe('#C41E24');
  });
});
