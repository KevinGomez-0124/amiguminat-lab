import { describe, expect, it } from 'vitest';
import { DEFAULT_GIRAFFE_PATTERN, DEFAULT_YARN_PALETTE } from '../../data/defaultPattern';
import { parseCrochetPattern } from '../../parser/crochetParser';
import {
  buildWhatsAppSummary,
  calculateCostBreakdown,
  DEFAULT_COST_CONFIG,
  estimateHeightCm,
  HOOK_PRESETS,
  YARN_FIBERS,
} from '../costEngine';

describe('costEngine', () => {
  const giraffe = parseCrochetPattern(DEFAULT_GIRAFFE_PATTERN, DEFAULT_YARN_PALETTE);

  it('calcula gramos con +10% de merma y ovillos de 100 g según el grosor', () => {
    const fine = calculateCostBreakdown(giraffe, { ...DEFAULT_COST_CONFIG, hookPreset: '2.5mm' });
    const medium = calculateCostBreakdown(giraffe, { ...DEFAULT_COST_CONFIG, hookPreset: '3.0mm' });
    const chenille = calculateCostBreakdown(giraffe, { ...DEFAULT_COST_CONFIG, hookPreset: '4.0mm' });

    const expectedMedium = 1890 * HOOK_PRESETS['3.0mm'].gramsPerStitch * 1.1;
    expect(medium.totalGramsWithWaste).toBeCloseTo(expectedMedium, 4);
    expect(medium.totalSkeinsToBuy).toBe(3); // Amarillo <100g, Café <100g, Blanco <100g

    expect(fine.totalGramsWithWaste).toBeLessThan(medium.totalGramsWithWaste);
    expect(chenille.totalGramsWithWaste).toBeGreaterThan(medium.totalGramsWithWaste);
  });

  it('redondea Precio Piso, Sugerido (+30%) y Urgente (+20%) a múltiplos de $1.000 COP', () => {
    const res = calculateCostBreakdown(giraffe, DEFAULT_COST_CONFIG);

    expect(res.floorPrice % 1000).toBe(0);
    expect(res.suggestedPrice % 1000).toBe(0);
    expect(res.urgentPrice % 1000).toBe(0);
    expect(res.suggestedPrice).toBeGreaterThan(res.floorPrice);
    expect(res.urgentPrice).toBeGreaterThan(res.suggestedPrice);
    expect(res.netProfitPerHour).toBeGreaterThan(0);
  });

  it('aplica los factores de nivel de patrón (×1.0, ×1.20, ×1.35)', () => {
    const l1 = calculateCostBreakdown(giraffe, { ...DEFAULT_COST_CONFIG, patternLevel: 1 });
    const l2 = calculateCostBreakdown(giraffe, { ...DEFAULT_COST_CONFIG, patternLevel: 2 });
    const l3 = calculateCostBreakdown(giraffe, { ...DEFAULT_COST_CONFIG, patternLevel: 3 });

    expect(l2.laborCost).toBeCloseTo(l1.laborCost * 1.2, 2);
    expect(l3.laborCost).toBeCloseTo(l1.laborCost * 1.35, 2);
    expect(l3.suggestedPrice).toBeGreaterThan(l2.suggestedPrice);
    expect(l2.suggestedPrice).toBeGreaterThan(l1.suggestedPrice);
  });

  it('genera un resumen claro listo para copiar a WhatsApp', () => {
    const breakdown = calculateCostBreakdown(giraffe, DEFAULT_COST_CONFIG);
    const text = buildWhatsAppSummary(giraffe, breakdown, DEFAULT_COST_CONFIG);

    expect(text).toContain('AMIGUMINAT LAB');
    expect(text).toContain('1.890 pts');
    expect(text).toContain('Amarillo');
    expect(text).toContain('Café');
    expect(text).toContain('Blanco');
    expect(text).toContain('Precio Piso');
    expect(text).toContain('Precio Sugerido');
    expect(text).toContain('Precio Urgente');
  });

  it('aplica multiplicadores de fibra (chenille, macramé, acrílico) y estima altura en cm', () => {
    const algodon = calculateCostBreakdown(giraffe, { ...DEFAULT_COST_CONFIG, yarnFiber: 'algodon' });
    const acrilico = calculateCostBreakdown(giraffe, { ...DEFAULT_COST_CONFIG, yarnFiber: 'acrilico' });
    const macrame = calculateCostBreakdown(giraffe, { ...DEFAULT_COST_CONFIG, yarnFiber: 'macrame' });
    const chenille = calculateCostBreakdown(giraffe, { ...DEFAULT_COST_CONFIG, yarnFiber: 'chenille' });

    expect(DEFAULT_COST_CONFIG.yarnFiber).toBe('algodon');
    expect(acrilico.totalGramsWithWaste).toBeCloseTo(
      algodon.totalGramsWithWaste * YARN_FIBERS.acrilico.gramsMultiplier,
      3
    );
    expect(macrame.totalGramsWithWaste).toBeCloseTo(
      algodon.totalGramsWithWaste * YARN_FIBERS.macrame.gramsMultiplier,
      3
    );
    expect(chenille.totalGramsWithWaste).toBeCloseTo(
      algodon.totalGramsWithWaste * YARN_FIBERS.chenille.gramsMultiplier,
      3
    );

    const hAlg = estimateHeightCm(10, 'algodon', '3.0mm');
    const hMac = estimateHeightCm(10, 'macrame', '3.0mm');
    const hChe = estimateHeightCm(10, 'chenille', '3.0mm');
    expect(hChe).toBeGreaterThan(hMac);
    expect(hMac).toBeGreaterThan(hAlg);
  });
});
