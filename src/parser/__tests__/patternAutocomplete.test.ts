import { describe, expect, it } from 'vitest';
import { DEFAULT_YARN_PALETTE } from '../../data/defaultPattern';
import { getPatternAutocomplete } from '../patternAutocomplete';

describe('getPatternAutocomplete', () => {
  it('sugiere la siguiente vuelta (+6 aum, recta, rango, -6 dism) tras una vuelta existente', () => {
    const text = `CABEZA
Color: amarillo
1v: am de 6pb (6)
2v: 6aum (12)
`;
    const res = getPatternAutocomplete(text, text.length, DEFAULT_YARN_PALETTE);
    expect(res.mode).toBe('round-start');
    expect(res.activePieceName).toBe('CABEZA');
    expect(res.prevProduced).toBe(12);
    expect(res.items.some((i) => i.insertText.includes('3v:') && i.insertText.includes('(18)'))).toBe(
      true
    );
    expect(res.items.some((i) => i.insertText.includes('3v: 12pb (12)'))).toBe(true);
    expect(res.items.some((i) => i.insertText.includes('3v-5v: 12pb (12)'))).toBe(true);
  });

  it('calcula y sugiere completar los puntos base restantes dentro de una vuelta en curso', () => {
    const text = `CUERPO
1v: am de 12pb (12)
2v: 4pb, `;
    const res = getPatternAutocomplete(text, text.length, DEFAULT_YARN_PALETTE);
    expect(res.mode).toBe('in-round');
    expect(res.prevProduced).toBe(12);
    expect(res.remainingBase).toBe(8);
    expect(res.items.some((i) => i.insertText.startsWith('8pb'))).toBe(true);
  });

  it('sugiere colores de la paleta tras "Color:" y "Cambio de color ("', () => {
    const colorLine = `CABEZA\nColor: `;
    const res1 = getPatternAutocomplete(colorLine, colorLine.length, DEFAULT_YARN_PALETTE);
    expect(res1.mode).toBe('color');
    expect(res1.items.some((i) => i.label.toLowerCase().includes('amarillo'))).toBe(true);
    expect(res1.items.some((i) => i.label.toLowerCase().includes('rosa coral'))).toBe(true);

    const inlineColor = `CABEZA\n1v: am de 6pb (6)\nCambio de color (`;
    const res2 = getPatternAutocomplete(inlineColor, inlineColor.length, DEFAULT_YARN_PALETTE);
    expect(res2.mode).toBe('color');
    expect(res2.items.some((i) => i.colorHex === '#724326')).toBe(true);
  });

  it('sugiere piezas padre, zonas y tipos de unión tras "Conectar:"', () => {
    const base = `CABEZA\n1v: am de 6pb (6)\n\nBRAZOS (×2)\nConectar: `;
    const resParent = getPatternAutocomplete(base, base.length, DEFAULT_YARN_PALETTE);
    expect(resParent.mode).toBe('connect');
    expect(resParent.items.some((i) => i.insertText.includes('CABEZA'))).toBe(true);

    const zoneCtx = `CABEZA\n1v: am de 6pb (6)\n\nBRAZOS (×2)\nConectar: CABEZA, `;
    const resZone = getPatternAutocomplete(zoneCtx, zoneCtx.length, DEFAULT_YARN_PALETTE);
    expect(resZone.mode).toBe('connect');
    expect(resZone.items.some((i) => i.label === 'lados')).toBe(true);
    expect(resZone.items.some((i) => i.label === 'abajo')).toBe(true);

    const joinCtx = `CABEZA\n1v: am de 6pb (6)\n\nBRAZOS (×2)\nConectar: CABEZA, lados, `;
    const resJoin = getPatternAutocomplete(joinCtx, joinCtx.length, DEFAULT_YARN_PALETTE);
    expect(resJoin.mode).toBe('connect');
    expect(resJoin.items.some((i) => i.label === 'incrustado')).toBe(true);
    expect(resJoin.items.some((i) => i.label === 'parche')).toBe(true);
  });

  it('filtra puntos del catálogo por prefijo dentro de la vuelta ("dp" → dpa) y reemplaza con offset exacto', () => {
    const text = `# Título\nCORONA\n1v: am de 12pb (12)\n2v: dp`;
    const res = getPatternAutocomplete(text, text.length, DEFAULT_YARN_PALETTE);
    expect(res.mode).toBe('in-round');
    const dpa = res.items.find((i) => i.label === 'dpa');
    expect(dpa).toBeDefined();
    const replaced = text.slice(0, res.replaceStart) + dpa!.insertText + text.slice(res.replaceEnd);
    expect(replaced).toBe(`# Título\nCORONA\n1v: am de 12pb (12)\n2v: dpa`);
  });

  it('reemplaza correctamente los puntos restantes sin truncar líneas anteriores', () => {
    const text = `# Pieza\nCUERPO\n1v: am de 12pb (12)\n2v: 4pb, `;
    const res = getPatternAutocomplete(text, text.length, DEFAULT_YARN_PALETTE);
    const fill = res.items.find((i) => i.insertText === '8pb');
    expect(fill).toBeDefined();
    const replaced = text.slice(0, res.replaceStart) + fill!.insertText + text.slice(res.replaceEnd);
    expect(replaced).toBe(`# Pieza\nCUERPO\n1v: am de 12pb (12)\n2v: 4pb, 8pb`);
  });

  it('sugiere opciones para Sentido, nuevos modos de Forma y directivas dir-sentido/ojos/nariz', () => {
    const orientLine = `CABEZA\nSentido: `;
    const resOrient = getPatternAutocomplete(orientLine, orientLine.length, DEFAULT_YARN_PALETTE);
    expect(resOrient.mode).toBe('orientation');
    expect(resOrient.items.some((i) => i.label === 'abajo-arriba')).toBe(true);
    expect(resOrient.items.some((i) => i.label === 'arriba-abajo')).toBe(true);
    expect(resOrient.items.some((i) => i.label === 'horizontal')).toBe(true);

    const shapeLine = `PIEZA\nForma: `;
    const resShape = getPatternAutocomplete(shapeLine, shapeLine.length, DEFAULT_YARN_PALETTE);
    const shapeLabels = resShape.items.map((i) => i.label);
    expect(shapeLabels).toContain('filas');
    expect(shapeLabels).toContain('hoja');
    expect(shapeLabels).toContain('corona-floral');
    expect(shapeLabels).toContain('peluca');
    expect(shapeLabels).toContain('gafas');

    const headerEnd = `CABEZA\n`;
    const resDir = getPatternAutocomplete(headerEnd, headerEnd.length, DEFAULT_YARN_PALETTE);
    const dirIds = resDir.items.map((i) => i.id);
    expect(dirIds).toContain('dir-sentido');
    expect(dirIds).toContain('dir-ojos');
    expect(dirIds).toContain('dir-nariz');
  });
});
