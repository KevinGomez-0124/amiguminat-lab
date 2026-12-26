import type {
  LoopMode,
  ParsedRound,
  PieceConnection,
  PieceShapeMode,
  StitchType,
  StitchUnit,
  YarnColor,
} from '../types/amigurumi';
import { normalizeText, parseCrochetPattern } from './crochetParser';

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
}

export interface VisualPiece {
  id: string;
  name: string;
  quantity: number;
  ribsCount: number;
  shapeMode: PieceShapeMode;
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

export const STITCH_DISPLAY_NAMES: Record<StitchType, string> = {
  am: 'Anillo mágico',
  pb: 'Punto bajo',
  aum: 'Aumento',
  aum3: 'Aum triple',
  dism: 'Disminución',
  dism3: 'Dism triple',
  pma: 'Medio alto',
  pa: 'Punto alto',
  pd: 'Deslizado',
  cad: 'Cadena',
  bobble: 'Bobble',
};

function stitchProducedMultiplier(type: StitchType): number {
  if (type === 'aum') return 2;
  if (type === 'aum3') return 3;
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

      groupedRounds.push({
        id: `${piece.id}-vr${round.roundNumber}-l${round.sourceLine}`,
        startRound: round.roundNumber,
        endRound: round.roundNumber,
        colorName: round.colorName,
        colorHex: round.colorHex,
        loopMode: detectRoundLoopMode(round),
        tokens,
        status: round.status,
        producedCount: round.producedCount,
        expectedBase: round.expectedBase,
        messages: [...round.messages],
        declaredCount: round.declaredCount,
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
      connection: piece.connection ? { ...piece.connection } : null,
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
