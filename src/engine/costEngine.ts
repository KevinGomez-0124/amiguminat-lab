import type {
  ColorConsumption,
  CostBreakdown,
  CostConfig,
  HookPresetId,
  ParsedPattern,
  PatternLevel,
  YarnFiberId,
} from '../types/amigurumi';
import { normalizeText } from '../parser/crochetParser';

export interface HookPreset {
  id: HookPresetId;
  label: string;
  gramsPerStitch: number;
  description: string;
}

export interface YarnFiberSpec {
  id: YarnFiberId;
  label: string;
  description: string;
  recommendedHook: HookPresetId;
  cmPerUnit: number;
  gramsMultiplier: number;
  sheen: number;
  sheenRoughness: number;
  normalScale: number;
  stitchPuffScale: number;
}

export const YARN_FIBERS: Record<YarnFiberId, YarnFiberSpec> = {
  algodon: {
    id: 'algodon',
    label: 'Algodón',
    description: 'Mate y definido (Amigurumi / Sinfonía)',
    recommendedHook: '3.0mm',
    cmPerUnit: 0.92,
    gramsMultiplier: 1.0,
    sheen: 0.12,
    sheenRoughness: 0.88,
    normalScale: 1.24,
    stitchPuffScale: 1.0,
  },
  chenille: {
    id: 'chenille',
    label: 'Chenille',
    description: 'Terciopelo esponjoso (+70% tamaño)',
    recommendedHook: '4.0mm',
    cmPerUnit: 1.58,
    gramsMultiplier: 1.12,
    sheen: 0.42,
    sheenRoughness: 0.56,
    normalScale: 1.48,
    stitchPuffScale: 1.48,
  },
  macrame: {
    id: 'macrame',
    label: 'Macramé',
    description: 'Cordón trenzado firme y rígido',
    recommendedHook: '4.0mm',
    cmPerUnit: 1.22,
    gramsMultiplier: 1.08,
    sheen: 0.05,
    sheenRoughness: 0.95,
    normalScale: 1.52,
    stitchPuffScale: 1.15,
  },
  acrilico: {
    id: 'acrilico',
    label: 'Acrílico',
    description: 'Lana suave liviana con pelusa sutil',
    recommendedHook: '3.0mm',
    cmPerUnit: 1.05,
    gramsMultiplier: 1.04,
    sheen: 0.24,
    sheenRoughness: 0.78,
    normalScale: 1.16,
    stitchPuffScale: 1.12,
  },
};

export const HOOK_PRESETS: Record<HookPresetId, HookPreset> = {
  '2.5mm': {
    id: '2.5mm',
    label: '2.5 mm fino',
    gramsPerStitch: 0.014,
    description: 'Algodón delgado / llaveros',
  },
  '3.0mm': {
    id: '3.0mm',
    label: '3.0 mm medio',
    gramsPerStitch: 0.018,
    description: 'Estándar AMIGUMINAT',
  },
  '4.0mm': {
    id: '4.0mm',
    label: '4.0 mm grueso',
    gramsPerStitch: 0.032,
    description: 'Hilo grueso / felpa',
  },
};

export const PATTERN_LEVELS: Record<PatternLevel, { level: PatternLevel; label: string; factor: number }> = {
  1: { level: 1, label: 'Nivel 1', factor: 1.0 },
  2: { level: 2, label: 'Nivel 2', factor: 1.2 },
  3: { level: 3, label: 'Nivel 3', factor: 1.35 },
};

export const DEFAULT_COST_CONFIG: CostConfig = {
  yarnFiber: 'algodon',
  hookPreset: '3.0mm',
  skeinPriceCOP: 12500,
  hourlyRateCOP: 10000,
  stitchesPerHour: 950,
  assemblyMinutesPerPiece: 8,
  patternLevel: 1,
  packagingCOP: 5000,
  extrasCOP: 4000,
  marginPercent: 30,
  wastePercent: 10,
};

export function estimateHeightCm(
  sceneHeightUnits: number,
  fiberId: YarnFiberId = 'algodon',
  hookPreset: HookPresetId = '3.0mm'
): number {
  if (!Number.isFinite(sceneHeightUnits) || sceneHeightUnits <= 0) return 0;
  const fiber = YARN_FIBERS[fiberId] ?? YARN_FIBERS.algodon;
  const hookScale =
    fiberId === 'algodon' || fiberId === 'acrilico'
      ? hookPreset === '2.5mm'
        ? 0.84
        : hookPreset === '4.0mm'
          ? 1.28
          : 1.0
      : hookPreset === '2.5mm'
        ? 0.88
        : hookPreset === '4.0mm'
          ? 1.08
          : 1.0;
  return Math.max(0, sceneHeightUnits * fiber.cmPerUnit * hookScale);
}

export function roundTo1000(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.round(amount / 1000) * 1000;
}

export function formatCOP(amount: number, withSuffix = true): string {
  const safe = Math.round(Number.isFinite(amount) ? amount : 0);
  const formatted = new Intl.NumberFormat('es-CO', {
    maximumFractionDigits: 0,
  }).format(safe);
  return withSuffix ? `$${formatted} COP` : `$${formatted}`;
}

export function formatHours(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return '0 min';
  const totalMinutes = Math.round(hours * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${m} min`;
}

export function calculateCostBreakdown(pattern: ParsedPattern, config: CostConfig): CostBreakdown {
  const preset = HOOK_PRESETS[config.hookPreset] ?? HOOK_PRESETS['3.0mm'];
  const fiber = YARN_FIBERS[config.yarnFiber ?? 'algodon'] ?? YARN_FIBERS.algodon;
  const levelInfo = PATTERN_LEVELS[config.patternLevel] ?? PATTERN_LEVELS[1];
  const wasteMultiplier = 1 + Math.max(0, config.wastePercent) / 100;
  const effectiveGramsPerStitch = preset.gramsPerStitch * fiber.gramsMultiplier;

  const colorMap = new Map<
    string,
    { colorName: string; colorHex: string; stitches: number; weightedStitches: number }
  >();

  for (const piece of pattern.pieces) {
    const qty = Math.max(1, piece.quantity);
    for (const round of piece.rounds) {
      if (round.stitches.length > 0) {
        for (const stitch of round.stitches) {
          const key = normalizeText(stitch.colorName);
          const entry = colorMap.get(key);
          if (entry) {
            entry.stitches += qty;
            entry.weightedStitches += stitch.yarnFactor * qty;
          } else {
            colorMap.set(key, {
              colorName: stitch.colorName,
              colorHex: stitch.colorHex,
              stitches: qty,
              weightedStitches: stitch.yarnFactor * qty,
            });
          }
        }
      } else if (round.producedCount > 0) {
        const key = normalizeText(round.colorName);
        const entry = colorMap.get(key);
        if (entry) {
          entry.stitches += round.producedCount * qty;
          entry.weightedStitches += round.yarnWeightedStitches * qty;
        } else {
          colorMap.set(key, {
            colorName: round.colorName,
            colorHex: round.colorHex,
            stitches: round.producedCount * qty,
            weightedStitches: round.yarnWeightedStitches * qty,
          });
        }
      }
    }
  }

  const colors: ColorConsumption[] = Array.from(colorMap.values())
    .map((entry) => {
      const baseGrams = entry.weightedStitches * effectiveGramsPerStitch;
      const gramsWithWaste = baseGrams * wasteMultiplier;
      const skeinsExact = gramsWithWaste / 100;
      const skeinsToBuy = gramsWithWaste > 0 ? Math.ceil(gramsWithWaste / 100) : 0;
      const proportionalYarnCost = skeinsExact * Math.max(0, config.skeinPriceCOP);
      return {
        colorName: entry.colorName,
        colorHex: entry.colorHex,
        stitches: entry.stitches,
        weightedStitches: entry.weightedStitches,
        baseGrams,
        gramsWithWaste,
        skeinsExact,
        skeinsToBuy,
        proportionalYarnCost,
      };
    })
    .sort((a, b) => b.stitches - a.stitches);

  const totalStitches = pattern.totalStitches;
  const totalBaseGrams = colors.reduce((acc, c) => acc + c.baseGrams, 0);
  const totalGramsWithWaste = colors.reduce((acc, c) => acc + c.gramsWithWaste, 0);
  const totalSkeinsToBuy = colors.reduce((acc, c) => acc + c.skeinsToBuy, 0);

  const crochetHours = totalStitches / Math.max(1, config.stitchesPerHour);
  const assemblyHours =
    (pattern.totalPhysicalPieces * Math.max(0, config.assemblyMinutesPerPiece)) / 60;
  const totalHours = totalStitches > 0 ? crochetHours + assemblyHours : 0;

  const yarnCost = (totalGramsWithWaste / 100) * Math.max(0, config.skeinPriceCOP);
  const laborCost = totalHours * Math.max(0, config.hourlyRateCOP) * levelInfo.factor;
  const materialsAndPackaging =
    yarnCost + Math.max(0, config.packagingCOP) + Math.max(0, config.extrasCOP);
  const rawFloor = totalStitches > 0 ? materialsAndPackaging + laborCost : 0;

  const floorPrice = totalStitches > 0 ? roundTo1000(rawFloor) : 0;
  const suggestedPrice =
    totalStitches > 0 ? roundTo1000(rawFloor * (1 + Math.max(0, config.marginPercent) / 100)) : 0;
  const urgentPrice = totalStitches > 0 ? roundTo1000(suggestedPrice * 1.2) : 0;
  const netProfitPerHour =
    totalHours > 0 ? Math.round((suggestedPrice - materialsAndPackaging) / totalHours) : 0;
  const pureMarginCOP = totalStitches > 0 ? Math.max(0, suggestedPrice - rawFloor) : 0;

  return {
    colors,
    totalStitches,
    totalBaseGrams,
    totalGramsWithWaste,
    totalSkeinsToBuy,
    crochetHours,
    assemblyHours,
    totalHours,
    yarnCost,
    laborCost,
    materialsAndPackaging,
    rawFloor,
    floorPrice,
    suggestedPrice,
    urgentPrice,
    netProfitPerHour,
    pureMarginCOP,
    levelFactor: levelInfo.factor,
  };
}

export function buildWhatsAppSummary(
  pattern: ParsedPattern,
  breakdown: CostBreakdown,
  config: CostConfig,
  estimatedHeightCm?: number
): string {
  const preset = HOOK_PRESETS[config.hookPreset] ?? HOOK_PRESETS['3.0mm'];
  const fiber = YARN_FIBERS[config.yarnFiber ?? 'algodon'] ?? YARN_FIBERS.algodon;
  const levelInfo = PATTERN_LEVELS[config.patternLevel] ?? PATTERN_LEVELS[1];

  const pieceLines = pattern.pieces.map(
    (p) =>
      `• ${p.displayName}: ${p.rounds.length} vueltas · ${p.totalStitchesAllUnits.toLocaleString('es-CO')} pts`
  );

  const colorLines = breakdown.colors.map(
    (c) =>
      `• ${c.colorName}: ${c.gramsWithWaste.toFixed(1)} g (${c.stitches.toLocaleString('es-CO')} pts) → ${c.skeinsToBuy} ovillo${c.skeinsToBuy === 1 ? '' : 's'} de 100 g`
  );

  const techLines = [
    `• Total puntos: ${breakdown.totalStitches.toLocaleString('es-CO')} pts`,
    `• Fibra: ${fiber.label} (${fiber.description})`,
    `• Aguja/grosor: ${preset.label} (${(preset.gramsPerStitch * fiber.gramsMultiplier).toFixed(3)} g/pt + ${config.wastePercent}% merma)`,
    `• Lana estimada total: ${breakdown.totalGramsWithWaste.toFixed(1)} g`,
  ];
  if (estimatedHeightCm && estimatedHeightCm > 0) {
    techLines.push(`• Altura aproximada: ~${estimatedHeightCm.toFixed(1)} cm`);
  }
  techLines.push(
    `• Tiempo estimado: ${formatHours(breakdown.totalHours)} (tejido ${formatHours(breakdown.crochetHours)} + armado ${formatHours(breakdown.assemblyHours)})`,
    `• Complejidad: ${levelInfo.label} (×${levelInfo.factor.toFixed(2)})`
  );

  return [
    `🧶 *AMIGUMINAT LAB — Resumen y Costeo*`,
    `Estado: ${pattern.hasErrors ? `⚠ ${pattern.errorRoundsCount} vuelta(s) por revisar` : `✅ Patrón válido (${pattern.validRoundsCount} vueltas)`}`,
    ``,
    `📐 *Piezas (${pattern.totalPhysicalPieces} unidades físicas):*`,
    ...pieceLines,
    ``,
    `🧵 *Datos técnicos:*`,
    ...techLines,
    ``,
    `🛒 *Lista de compras (ovillos de 100 g):*`,
    ...(colorLines.length > 0 ? colorLines : ['• Sin hilos detectados']),
    `• Total ovillos a comprar: ${breakdown.totalSkeinsToBuy}`,
    ``,
    `💰 *Precios AMIGUMINAT:*`,
    `• Precio Piso: ${formatCOP(breakdown.floorPrice)}`,
    `• *Precio Sugerido (+${config.marginPercent}%): ${formatCOP(breakdown.suggestedPrice)}*`,
    `• Precio Urgente (+20%): ${formatCOP(breakdown.urgentPrice)}`,
    `• Ganancia neta/hora: ${formatCOP(breakdown.netProfitPerHour)}/h`,
  ].join('\n');
}
