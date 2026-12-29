import type {
  CloseStyle,
  HairStrandsSpec,
  LoopMode,
  ParsedRound,
  PieceConnection,
  PieceOrientation,
  PieceShapeMode,
  SculptingTie,
  StartStyle,
  StitchType,
  StitchUnit,
  StuffingLevel,
  YarnColor,
} from '../types/amigurumi';
import { FALLBACK_COLORS, normalizeText, parseCrochetPattern } from './crochetParser';

function colorLabelForHex(hex: string): string {
  const target = hex.trim().toLowerCase();
  for (const [key, entry] of Object.entries(FALLBACK_COLORS)) {
    if (entry.hex.toLowerCase() === target) {
      return key;
    }
  }
  return hex.trim();
}

export interface VisualTokenItem {
  type: StitchType;
  count: number;
}

export interface VisualToken {
  id: string;
  type: StitchType;
  count: number;
  repeat: number;
  groupItems?: VisualTokenItem[];
}

export interface VisualRound {
  id: string;
  startRound: number;
  endRound: number;
  colorName: string;
  colorHex: string;
  loopMode: LoopMode;
  tokens: VisualToken[];
  status: 'valid' | 'error';
  producedCount: number;
  expectedBase: number | null;
  messages: string[];
  declaredCount: number | null;
  isShortRow?: boolean;
  rawExpr?: string;
  endColorName?: string;
}

export interface VisualPiece {
  id: string;
  name: string;
  quantity: number;
  ribsCount: number;
  shapeMode: PieceShapeMode;
  orientation: PieceOrientation;
  stuffingLevel?: StuffingLevel;
  closeStyle?: CloseStyle;
  startStyle?: StartStyle;
  sculptingTies?: SculptingTie[];
  eyeRowRange?: [number, number] | null;
  eyeStitchSeparation?: number | null;
  noseRowRange?: [number, number] | null;
  noseColorHex?: string | null;
  noseWidthStitches?: number | null;
  eyebrowColorHex?: string | null;
  eyebrowRowRange?: [number, number] | null;
  eyebrowWidthStitches?: number | null;
  mouthColorHex?: string | null;
  mouthRowRange?: [number, number] | null;
  mouthWidthStitches?: number | null;
  legJoinBridgeChains?: number;
  hairStrands?: HairStrandsSpec | null;
  connection: PieceConnection | null;
  baseColorName: string;
  baseColorHex: string;
  rounds: VisualRound[];
}

let tokenSeq = 1;
export function nextVisualId(prefix = 'tok'): string {
  tokenSeq += 1;
  return `${prefix}-${tokenSeq}`;
}

export interface StitchCatalogEntry {
  code: StitchType;
  label: string;
  category: 'basico' | 'forma' | 'altura' | 'textura' | 'borde';
  math: string;
  description: string;
  example: string;
  aliases: string[];
}

export const STITCH_CATALOG: StitchCatalogEntry[] = [
  { code: 'am', label: 'Anillo mágico', category: 'basico', math: '0→N', description: 'Inicio circular cerrado', example: 'am de 6pb', aliases: ['mr', 'anillo'] },
  { code: 'pb', label: 'Punto bajo', category: 'basico', math: '1→1', description: 'Punto base compacto (X/V)', example: '12pb', aliases: ['sc', 'mp', 'punto bajo'] },
  { code: 'pma', label: 'Medio punto alto', category: 'altura', math: '1→1', description: 'Media vareta (×1.48 alto)', example: '6pma', aliases: ['mpa', 'hdc', 'mv', 'media vareta'] },
  { code: 'pa', label: 'Punto alto', category: 'altura', math: '1→1', description: 'Vareta clásica (×1.98 alto)', example: '6pa', aliases: ['dc', 'vareta', 'punto alto'] },
  { code: 'dpa', label: 'Punto alto doble', category: 'altura', math: '1→1', description: 'Vareta doble (×2.55 alto)', example: '4dpa', aliases: ['pad', 'vd', 'tr', 'vareta doble'] },
  { code: 'tpa', label: 'Punto alto triple', category: 'altura', math: '1→1', description: 'Vareta triple (×3.10 alto)', example: '2tpa', aliases: ['pat', 'vt', 'dtr', 'vareta triple'] },
  { code: 'pd', label: 'Punto deslizado', category: 'basico', math: '1→1', description: 'Punto enano / cierre (×0.42)', example: '6pd', aliases: ['pe', 'pr', 'sl st', 'slst'] },
  { code: 'cad', label: 'Cadeneta', category: 'basico', math: '0→1', description: 'Cadena al aire / puente', example: '6cad', aliases: ['ch', 'cadena'] },
  { code: 'aum', label: 'Aumento', category: 'forma', math: '1→2', description: '2 puntos en la misma base', example: '6aum', aliases: ['inc', 'aumento'] },
  { code: 'aum3', label: 'Aumento triple', category: 'forma', math: '1→3', description: '3 puntos en 1 base (w)', example: '1aum3', aliases: ['w', 'aumt', 'inc3'] },
  { code: 'dism', label: 'Disminución', category: 'forma', math: '2→1', description: 'Cierra 2 pts juntos (inv)', example: '6dism', aliases: ['dis', 'dim', 'dec', 'dism inv'] },
  { code: 'dism3', label: 'Disminución triple', category: 'forma', math: '3→1', description: 'Cierra 3 pts juntos (m)', example: '1dism3', aliases: ['m', 'dis3', 'dec3'] },
  { code: 'bobble', label: 'Bobble / Piña', category: 'textura', math: '1→1', description: 'Bulto 3D saliente (×2.6 lana)', example: '1bobble', aliases: ['pbo', 'piña', 'popcorn', 'palomita'] },
  { code: 'puff', label: 'Punto puff', category: 'textura', math: '1→1', description: 'Relieve mullido (garbanzo)', example: '1puff', aliases: ['garbanzo'] },
  { code: 'fp', label: 'Relieve delante', category: 'textura', math: '1→1', description: 'Costilla exterior (FP)', example: '6fp', aliases: ['fpdc', 'fpsc', 'pbr', 'relieve delante'] },
  { code: 'bp', label: 'Relieve atrás', category: 'textura', math: '1→1', description: 'Surco interior (BP)', example: '6bp', aliases: ['bpdc', 'bpsc', 'pbra', 'relieve atras'] },
  { code: 'cangrejo', label: 'Punto cangrejo', category: 'borde', math: '1→1', description: 'Borde cordón reverso', example: '12cangrejo', aliases: ['pbi', 'pc', 'punto cangrejo'] },
  { code: 'picot', label: 'Punto picot', category: 'borde', math: '0→1', description: 'Puntita ornamental en corona', example: '1picot', aliases: ['picot', 'ptpicot'] },
  { code: 'abanico', label: 'Abanico / Concha', category: 'textura', math: '1→5', description: '5 pa en 1 punto base', example: '1abanico', aliases: ['concha', 'shell'] },
  { code: 'saltar', label: 'Saltar punto', category: 'forma', math: '1→0', description: 'Omite base (para calados/ojales)', example: '1saltar', aliases: ['sal', 'sk', 'skip'] },
];

export const STITCH_DISPLAY_NAMES: Record<StitchType, string> = Object.fromEntries(
  STITCH_CATALOG.map((entry) => [entry.code, entry.label])
) as Record<StitchType, string>;

function stitchProducedMultiplier(type: StitchType): number {
  if (type === 'aum') return 2;
  if (type === 'aum3') return 3;
  if (type === 'abanico') return 5;
  if (type === 'saltar') return 0;
  return 1;
}

export function calcTokenProduced(token: VisualToken): number {
  if (token.groupItems && token.groupItems.length > 0) {
    const inner = token.groupItems.reduce(
      (sum, item) => sum + item.count * stitchProducedMultiplier(item.type),
      0
    );
    return inner * token.repeat;
  }
  if (token.type === 'am') {
    return token.count * token.repeat;
  }
  return token.count * stitchProducedMultiplier(token.type) * token.repeat;
}

export function calcTokensProduced(tokens: VisualToken[]): number {
  return tokens.reduce((sum, token) => sum + calcTokenProduced(token), 0);
}

function formatSingleItem(type: StitchType, count: number): string {
  if (type === 'am') {
    return `am de ${count}pb`;
  }
  return `${count}${type}`;
}

export function formatTokenChip(token: VisualToken): string {
  if (token.groupItems && token.groupItems.length > 0) {
    const inner = token.groupItems.map((it) => formatSingleItem(it.type, it.count)).join(', ');
    return token.repeat > 1 ? `(${inner})×${token.repeat}` : inner;
  }
  const base = formatSingleItem(token.type, token.count);
  if (token.repeat > 1 && token.type !== 'am') {
    if (token.count === 1) {
      return `${token.repeat}${token.type}`;
    }
    return `(${base})×${token.repeat}`;
  }
  return base;
}

export function tokensToExpression(tokens: VisualToken[], loopMode: LoopMode = 'BOTH'): string {
  if (tokens.length === 0) return '';
  const body = tokens.map((tok) => formatTokenChip(tok)).join(', ');
  if (loopMode === 'BLO' || loopMode === 'FLO') {
    return `${loopMode} ${body}`;
  }
  return body;
}

function compressStitchesToSteps(stitches: StitchUnit[]): StitchType[] {
  const steps: StitchType[] = [];
  let i = 0;
  while (i < stitches.length) {
    const unit = stitches[i];
    if (unit.type === 'aum') {
      steps.push('aum');
      i += 2;
    } else if (unit.type === 'aum3') {
      steps.push('aum3');
      i += 3;
    } else if (unit.type === 'abanico') {
      steps.push('abanico');
      i += 5;
    } else {
      steps.push(unit.type);
      i += 1;
    }
  }
  return steps;
}

function runLengthEncode(steps: StitchType[]): VisualTokenItem[] {
  const runs: VisualTokenItem[] = [];
  for (const step of steps) {
    const prev = runs[runs.length - 1];
    if (prev && prev.type === step) {
      prev.count += 1;
    } else {
      runs.push({ type: step, count: 1 });
    }
  }
  return runs;
}

function runsToVisualTokens(runs: VisualTokenItem[], isMagicRing: boolean): VisualToken[] {
  if (runs.length === 0) return [];

  if (isMagicRing) {
    const total = runs.reduce((acc, r) => acc + r.count, 0);
    return [
      {
        id: nextVisualId('tok'),
        type: 'am',
        count: total,
        repeat: 1,
      },
    ];
  }

  // Detect pure repeating pattern across the full run list (e.g., (2pb, 1aum)×6)
  if (runs.length >= 4) {
    for (let cycleLen = 2; cycleLen <= Math.floor(runs.length / 2); cycleLen += 1) {
      if (runs.length % cycleLen !== 0) continue;
      const repeats = runs.length / cycleLen;
      let matches = true;
      for (let i = cycleLen; i < runs.length; i += 1) {
        const a = runs[i];
        const b = runs[i % cycleLen];
        if (a.type !== b.type || a.count !== b.count) {
          matches = false;
          break;
        }
      }
      if (matches && repeats >= 2) {
        const groupItems = runs.slice(0, cycleLen).map((it) => ({ ...it }));
        return [
          {
            id: nextVisualId('grp'),
            type: groupItems[0].type,
            count: groupItems[0].count,
            repeat: repeats,
            groupItems,
          },
        ];
      }
    }
  }

  return runs.map((run) => ({
    id: nextVisualId('tok'),
    type: run.type,
    count: run.count,
    repeat: 1,
  }));
}

function detectRoundLoopMode(round: ParsedRound): LoopMode {
  if (round.loopMode === 'BLO' || round.loopMode === 'FLO') {
    return round.loopMode;
  }
  if (round.stitches.length === 0) return 'BOTH';
  if (round.stitches.every((s) => s.loopMode === 'BLO')) return 'BLO';
  if (round.stitches.every((s) => s.loopMode === 'FLO')) return 'FLO';
  return 'BOTH';
}

export function buildSmartIncreaseExpr(prevCount: number): string {
  const n = Math.max(1, Math.round(prevCount));
  if (n >= 6 && n % 6 === 0) {
    const pbBefore = n / 6 - 1;
    return pbBefore === 0 ? '6aum' : `(${pbBefore}pb, 1aum)×6`;
  }
  if (n >= 3 && n % 3 === 0) {
    const pbBefore = n / 3 - 1;
    return pbBefore === 0 ? '3aum' : `(${pbBefore}pb, 1aum)×3`;
  }
  if (n >= 2 && n % 2 === 0) {
    const pbBefore = n / 2 - 1;
    return pbBefore === 0 ? '2aum' : `(${pbBefore}pb, 1aum)×2`;
  }
  return `${n}aum`;
}

export function buildSmartDecreaseExpr(prevCount: number): string {
  const n = Math.max(2, Math.round(prevCount));
  if (n >= 12 && n % 6 === 0) {
    const pbBefore = n / 6 - 2;
    return pbBefore === 0 ? '6dism' : `(${pbBefore}pb, 1dism)×6`;
  }
  if (n >= 6 && n % 3 === 0) {
    const pbBefore = n / 3 - 2;
    return pbBefore === 0 ? '3dism' : `(${pbBefore}pb, 1dism)×3`;
  }
  if (n >= 2 && n % 2 === 0) {
    return `${n / 2}dism`;
  }
  const pairs = Math.floor(n / 2);
  const rem = n - pairs * 2;
  return rem > 0 ? `${pairs}dism, ${rem}pb` : `${pairs}dism`;
}

export function exprToVisualTokens(expr: string, palette: YarnColor[]): VisualToken[] {
  const parsed = parseCrochetPattern(`PIEZA\n1v: ${expr}`, palette);
  const round = parsed.pieces[0]?.rounds[0];
  if (!round || round.stitches.length === 0) return [];
  const steps = compressStitchesToSteps(round.stitches);
  const runs = runLengthEncode(steps);
  return runsToVisualTokens(runs, round.isMagicRing);
}

export function parseToVisualModel(patternText: string, palette: YarnColor[]): VisualPiece[] {
  const parsed = parseCrochetPattern(patternText, palette);

  return parsed.pieces.map((piece) => {
    const groupedRounds: VisualRound[] = [];

    for (const round of piece.rounds) {
      const prev = groupedRounds[groupedRounds.length - 1];
      if (prev && prev.endRound + 1 === round.roundNumber && prev.id.endsWith(`-l${round.sourceLine}`)) {
        prev.endRound = round.roundNumber;
        if (round.status === 'error') {
          prev.status = 'error';
          for (const msg of round.messages) {
            if (!prev.messages.includes(msg)) {
              prev.messages.push(msg);
            }
          }
        }
        continue;
      }

      const steps = compressStitchesToSteps(round.stitches);
      const runs = runLengthEncode(steps);
      const tokens = runsToVisualTokens(runs, round.isMagicRing);

      const distinctColors = new Set(round.stitches.map((s) => s.colorHex));
      const isTapestry = distinctColors.size > 1;
      const rawColonIdx = round.rawText.indexOf(':');
      const extractedRawExpr =
        isTapestry || round.isShortRow
          ? (rawColonIdx >= 0 ? round.rawText.slice(rawColonIdx + 1) : round.rawText)
              .replace(/\s*\(\s*\d+\s*(?:pts?|puntos?)?\s*\)\s*$/i, '')
              .trim()
          : undefined;
      const startColorName = isTapestry ? round.stitches[0].colorName : round.colorName;
      const startColorHex = isTapestry ? round.stitches[0].colorHex : round.colorHex;
      const endColorName = isTapestry
        ? round.stitches[round.stitches.length - 1].colorName
        : undefined;

      groupedRounds.push({
        id: `${piece.id}-vr${round.roundNumber}-l${round.sourceLine}`,
        startRound: round.roundNumber,
        endRound: round.roundNumber,
        colorName: startColorName,
        colorHex: startColorHex,
        loopMode: detectRoundLoopMode(round),
        tokens,
        status: round.status,
        producedCount: round.producedCount,
        expectedBase: round.expectedBase,
        messages: [...round.messages],
        declaredCount: round.declaredCount,
        ...(round.isShortRow ? { isShortRow: true } : {}),
        rawExpr: extractedRawExpr,
        endColorName,
      });
    }

    const firstRound = groupedRounds[0];
    const defaultColor = palette[0] ?? { name: 'Amarillo', hex: '#F5C842' };

    return {
      id: piece.id,
      name: piece.name,
      quantity: piece.quantity,
      ribsCount: piece.ribsCount,
      shapeMode: piece.shapeMode ?? 'normal',
      orientation: piece.orientation ?? 'abajo-arriba',
      stuffingLevel: piece.stuffingLevel ?? 'auto',
      closeStyle: piece.closeStyle ?? 'auto',
      startStyle: piece.startStyle ?? 'auto',
      sculptingTies: piece.sculptingTies ? piece.sculptingTies.map((t) => ({ ...t })) : [],
      eyeRowRange: piece.eyeRowRange ? [...piece.eyeRowRange] as [number, number] : null,
      eyeStitchSeparation: piece.eyeStitchSeparation ?? null,
      noseRowRange: piece.noseRowRange ? [...piece.noseRowRange] as [number, number] : null,
      noseColorHex: piece.noseColorHex ?? null,
      noseWidthStitches: piece.noseWidthStitches ?? null,
      eyebrowColorHex: piece.eyebrowColorHex ?? null,
      eyebrowRowRange: piece.eyebrowRowRange ? [...piece.eyebrowRowRange] as [number, number] : null,
      eyebrowWidthStitches: piece.eyebrowWidthStitches ?? null,
      mouthColorHex: piece.mouthColorHex ?? null,
      mouthRowRange: piece.mouthRowRange ? [...piece.mouthRowRange] as [number, number] : null,
      mouthWidthStitches: piece.mouthWidthStitches ?? null,
      legJoinBridgeChains: piece.legJoinBridgeChains ?? 0,
      hairStrands: piece.hairStrands ? { ...piece.hairStrands } : null,
      connection: piece.connection
        ? {
            ...piece.connection,
            ...(piece.connection.attachRowRange
              ? { attachRowRange: [...piece.connection.attachRowRange] as [number, number] }
              : {}),
          }
        : null,
      baseColorName: firstRound?.colorName ?? defaultColor.name,
      baseColorHex: firstRound?.colorHex ?? defaultColor.hex,
      rounds: groupedRounds,
    };
  });
}

export function formatConnectionDirective(conn: PieceConnection): string {
  const parts: string[] = [conn.parentName ? conn.parentName.trim() : 'raíz'];
  if (conn.parentName) {
    parts.push(conn.zone);
    parts.push(conn.joinType);
    if (conn.attachRowRange) {
      const [r1, r2] = conn.attachRowRange;
      parts.push(r1 === r2 ? `vuelta ${r1}v` : `vuelta ${r1}v-${r2}v`);
    }
    if (conn.azimuthOffsetStitches !== undefined && conn.azimuthOffsetStitches !== 0) {
      parts.push(`desp ${conn.azimuthOffsetStitches} pts`);
    }
    if (conn.heightRatio !== undefined) {
      parts.push(`altura ${Math.round(conn.heightRatio * 100)}%`);
    }
    if (conn.insertDepth !== undefined) {
      parts.push(`prof ${Math.round(conn.insertDepth * 100)}%`);
    }
    if (conn.angleDeg !== undefined && Math.round(conn.angleDeg) !== 0) {
      parts.push(`ángulo ${Math.round(conn.angleDeg)}°`);
    }
  }
  return `Conectar: ${parts.join(', ')}`;
}

export function serializeVisualModel(pieces: VisualPiece[]): string {
  const sections: string[] = [];

  for (const piece of pieces) {
    const lines: string[] = [];
    const header =
      piece.quantity > 1 ? `${piece.name.trim()} (×${piece.quantity})` : piece.name.trim();
    lines.push(header || 'PIEZA');

    const baseColor = piece.baseColorName.trim() || piece.rounds[0]?.colorName || 'Amarillo';
    lines.push(`Color: ${baseColor.toLowerCase()}`);

    if (piece.ribsCount >= 4) {
      lines.push(`Gajos: ${piece.ribsCount}`);
    }

    if (piece.shapeMode && piece.shapeMode !== 'normal') {
      lines.push(`Forma: ${piece.shapeMode}`);
    }

    if (piece.orientation && piece.orientation !== 'abajo-arriba') {
      lines.push(`Sentido: ${piece.orientation}`);
    }

    if (piece.startStyle && piece.startStyle !== 'auto') {
      lines.push(`Base: ${piece.startStyle}`);
    }

    if (piece.stuffingLevel && piece.stuffingLevel !== 'auto') {
      lines.push(`Relleno: ${piece.stuffingLevel}`);
    }

    if (piece.closeStyle && piece.closeStyle !== 'auto') {
      lines.push(`Cierre: ${piece.closeStyle}`);
    }

    if (piece.sculptingTies && piece.sculptingTies.length > 0) {
      for (const tie of piece.sculptingTies) {
        const pct = Math.round(tie.pullRatio * 100);
        if (tie.kind === 'eyes') {
          lines.push(`Tensar: ojos, ${tie.roundA}v, ${pct}%`);
        } else {
          lines.push(`Tensar: ${tie.roundA}v-${tie.roundB}v, ${pct}%`);
        }
      }
    }

    if (piece.legJoinBridgeChains && piece.legJoinBridgeChains > 0) {
      lines.push(`Unir piernas: ${piece.legJoinBridgeChains}cad`);
    }

    if (piece.hairStrands) {
      const { count, chainLength, curl } = piece.hairStrands;
      const curlPart = curl !== undefined && curl > 0 ? `, rizo ${Math.round(curl * 100)}%` : '';
      lines.push(`Mechones: ${count} de ${chainLength}cad${curlPart}`);
    }

    if (piece.eyeRowRange) {
      const [r1, r2] = piece.eyeRowRange;
      const rangeStr = r1 === r2 ? `${r1}v` : `${r1}v-${r2}v`;
      const sepPart =
        piece.eyeStitchSeparation != null ? `, ${piece.eyeStitchSeparation} pts` : '';
      lines.push(`Ojos: ${rangeStr}${sepPart}`);
    }

    if (piece.eyebrowColorHex || piece.eyebrowRowRange || piece.eyebrowWidthStitches != null) {
      const bParts: string[] = [];
      if (piece.eyebrowRowRange) {
        const [r1, r2] = piece.eyebrowRowRange;
        bParts.push(r1 === r2 ? `${r1}v` : `${r1}v-${r2}v`);
      }
      if (piece.eyebrowWidthStitches != null) {
        bParts.push(`${piece.eyebrowWidthStitches} pts`);
      }
      if (piece.eyebrowColorHex) {
        bParts.push(colorLabelForHex(piece.eyebrowColorHex));
      }
      lines.push(`Cejas: ${bParts.join(', ')}`);
    }

    if (piece.noseRowRange || piece.noseColorHex || piece.noseWidthStitches != null) {
      const nParts: string[] = [];
      if (piece.noseRowRange) {
        const [r1, r2] = piece.noseRowRange;
        nParts.push(r1 === r2 ? `${r1}v` : `${r1}v-${r2}v`);
      }
      if (piece.noseWidthStitches != null) {
        nParts.push(`${piece.noseWidthStitches} pts`);
      }
      if (piece.noseColorHex) {
        nParts.push(colorLabelForHex(piece.noseColorHex));
      }
      lines.push(`Nariz: ${nParts.join(', ')}`);
    }

    if (piece.mouthColorHex || piece.mouthRowRange || piece.mouthWidthStitches != null) {
      const mParts: string[] = [];
      if (piece.mouthRowRange) {
        const [r1, r2] = piece.mouthRowRange;
        mParts.push(r1 === r2 ? `${r1}v` : `${r1}v-${r2}v`);
      }
      if (piece.mouthWidthStitches != null) {
        mParts.push(`${piece.mouthWidthStitches} pts`);
      }
      if (piece.mouthColorHex) {
        mParts.push(colorLabelForHex(piece.mouthColorHex));
      }
      lines.push(`Boca: ${mParts.join(', ')}`);
    }

    if (piece.connection && piece.connection.explicit) {
      lines.push(formatConnectionDirective(piece.connection));
    }

    let activeColorNorm = normalizeText(baseColor);

    for (const round of piece.rounds) {
      const roundColor = round.colorName.trim() || baseColor;
      const roundColorNorm = normalizeText(roundColor);
      if (roundColorNorm !== activeColorNorm) {
        lines.push(`Cambio de color (${roundColor.toLowerCase()})`);
        activeColorNorm = roundColorNorm;
      }

      const label =
        round.endRound > round.startRound
          ? `${round.startRound}v-${round.endRound}v`
          : `${round.startRound}v`;

      if (round.rawExpr) {
        lines.push(`${label}: ${round.rawExpr} (${round.producedCount})`);
        activeColorNorm = normalizeText(round.endColorName ?? roundColor);
        continue;
      }

      const expr = tokensToExpression(round.tokens, round.loopMode);
      const produced = calcTokensProduced(round.tokens);

      if (!expr) {
        lines.push(`${label}: `);
      } else if (produced > 0) {
        lines.push(`${label}: ${expr} (${produced})`);
      } else {
        lines.push(`${label}: ${expr}`);
      }
    }

    sections.push(lines.join('\n'));
  }

  return sections.join('\n\n');
}
