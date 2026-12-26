import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Minus,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { LoopMode, StitchType, YarnColor } from '../types/amigurumi';
import {
  STITCH_DISPLAY_NAMES,
  buildSmartDecreaseExpr,
  buildSmartIncreaseExpr,
  calcTokensProduced,
  exprToVisualTokens,
  formatTokenChip,
  nextVisualId,
  parseToVisualModel,
  serializeVisualModel,
  type VisualPiece,
  type VisualRound,
  type VisualToken,
} from '../parser/patternSerializer';
import { normalizeText } from '../parser/crochetParser';

interface VisualPatternBuilderProps {
  patternText: string;
  palette: YarnColor[];
  onPatternTextChange: (next: string) => void;
}

const CORE_STITCHES: StitchType[] = [
  'pb',
  'aum',
  'dism',
  'pma',
  'pa',
  'dpa',
  'pd',
  'cad',
  'am',
];

const ADVANCED_STITCHES: StitchType[] = [
  'tpa',
  'aum3',
  'dism3',
  'bobble',
  'puff',
  'fp',
  'bp',
  'cangrejo',
  'picot',
  'abanico',
  'saltar',
];

const PIECE_TEMPLATES: Array<{ label: string; name: string; quantity: number; ribs: number; colorHint: string; defaultRounds: string[] }> = [
  { label: 'CABEZA', name: 'CABEZA', quantity: 1, ribs: 0, colorHint: 'amarillo', defaultRounds: ['am de 6pb', '6aum'] },
  { label: 'CUERPO', name: 'CUERPO', quantity: 1, ribs: 0, colorHint: 'naranja', defaultRounds: ['am de 6pb', '6aum'] },
  { label: 'PATAS ×2', name: 'PATAS', quantity: 2, ribs: 0, colorHint: 'café', defaultRounds: ['am de 6pb', '6pb'] },
  { label: 'TALLO', name: 'TALLO', quantity: 1, ribs: 0, colorHint: 'verde', defaultRounds: ['am de 6pb', '6pb'] },
  { label: 'PIEZA', name: 'PIEZA', quantity: 1, ribs: 0, colorHint: '', defaultRounds: ['am de 6pb'] },
];

function renumberRounds(rounds: VisualRound[]): VisualRound[] {
  let cursor = 1;
  return rounds.map((round) => {
    const span = Math.max(1, round.endRound - round.startRound + 1);
    const startRound = cursor;
    const endRound = cursor + span - 1;
    cursor = endRound + 1;
    return {
      ...round,
      startRound,
      endRound,
    };
  });
}

function getPreviousRoundProduced(piece: VisualPiece, roundIndex: number): number | null {
  if (roundIndex <= 0) return null;
  const prev = piece.rounds[roundIndex - 1];
  const produced = calcTokensProduced(prev.tokens);
  return produced > 0 ? produced : prev.producedCount > 0 ? prev.producedCount : null;
}

export function VisualPatternBuilder({
  patternText,
  palette,
  onPatternTextChange,
}: VisualPatternBuilderProps) {
  const pieces = useMemo(() => parseToVisualModel(patternText, palette), [patternText, palette]);

  const [expandedPieceId, setExpandedPieceId] = useState<string | null>(null);
  const [selectedRoundKey, setSelectedRoundKey] = useState<string | null>(null);
  const [showPieceMenu, setShowPieceMenu] = useState(false);

  // Stitch composer state
  const [stitchType, setStitchType] = useState<StitchType>('pb');
  const [stitchCount, setStitchCount] = useState(6);
  const [stitchRepeat, setStitchRepeat] = useState(1);
  const [showAdvancedStitches, setShowAdvancedStitches] = useState(false);

  // Keep a valid expanded piece & active round when switching presets or editing code
  useEffect(() => {
    if (pieces.length === 0) {
      setExpandedPieceId(null);
      setSelectedRoundKey(null);
      return;
    }
    const pieceExists = expandedPieceId && pieces.some((p) => p.id === expandedPieceId);
    const activePiece = pieceExists
      ? pieces.find((p) => p.id === expandedPieceId)!
      : pieces[0];
    if (!pieceExists) {
      setExpandedPieceId(activePiece.id);
    }

    const activeRoundExists =
      selectedRoundKey &&
      pieces.some((p) => p.rounds.some((r) => `${p.id}:r${r.startRound}` === selectedRoundKey));
    if (!activeRoundExists && activePiece.rounds.length > 0) {
      const lastRound = activePiece.rounds[activePiece.rounds.length - 1];
      setSelectedRoundKey(`${activePiece.id}:r${lastRound.startRound}`);
    }
  }, [pieces, expandedPieceId, selectedRoundKey]);

  const commit = (nextPieces: VisualPiece[]) => {
    onPatternTextChange(serializeVisualModel(nextPieces));
  };

  const updatePiece = (pieceIdx: number, updater: (piece: VisualPiece) => VisualPiece) => {
    const next = pieces.map((p, idx) => (idx === pieceIdx ? updater(p) : p));
    commit(next);
  };

  const updateRound = (
    pieceIdx: number,
    roundIdx: number,
    updater: (round: VisualRound, prevProduced: number | null) => VisualRound
  ) => {
    updatePiece(pieceIdx, (piece) => {
      const prevProduced = getPreviousRoundProduced(piece, roundIdx);
      const nextRounds = piece.rounds.map((r, idx) =>
        idx === roundIdx ? updater(r, prevProduced) : r
      );
      return { ...piece, rounds: nextRounds };
    });
  };

  const handlePieceBaseColorChange = (pieceIdx: number, colorName: string) => {
    const targetColor = palette.find((c) => c.name === colorName);
    if (!targetColor) return;
    updatePiece(pieceIdx, (piece) => {
      const oldNorm = normalizeText(piece.baseColorName);
      const updatedRounds = piece.rounds.map((r) =>
        normalizeText(r.colorName) === oldNorm
          ? { ...r, colorName: targetColor.name, colorHex: targetColor.hex }
          : r
      );
      return {
        ...piece,
        baseColorName: targetColor.name,
        baseColorHex: targetColor.hex,
        rounds: updatedRounds,
      };
    });
  };

  const handleAddRound = (pieceIdx: number) => {
    const targetPiece = pieces[pieceIdx];
    if (!targetPiece) return;
    const lastRound = targetPiece.rounds[targetPiece.rounds.length - 1];
    const startRound = lastRound ? lastRound.endRound + 1 : 1;
    const prevProduced = lastRound ? calcTokensProduced(lastRound.tokens) : null;
    const initialTokens: VisualToken[] =
      startRound === 1
        ? [{ id: nextVisualId('tok'), type: 'am', count: 6, repeat: 1 }]
        : [
            {
              id: nextVisualId('tok'),
              type: 'pb',
              count: prevProduced && prevProduced > 0 ? prevProduced : 6,
              repeat: 1,
            },
          ];

    const newRound: VisualRound = {
      id: nextVisualId('vr'),
      startRound,
      endRound: startRound,
      colorName: lastRound?.colorName ?? targetPiece.baseColorName,
      colorHex: lastRound?.colorHex ?? targetPiece.baseColorHex,
      loopMode: 'BOTH',
      tokens: initialTokens,
      status: 'valid',
      producedCount: calcTokensProduced(initialTokens),
      expectedBase: prevProduced,
      messages: [],
      declaredCount: calcTokensProduced(initialTokens),
    };

    const nextPieces = pieces.map((p, idx) =>
      idx === pieceIdx ? { ...p, rounds: [...p.rounds, newRound] } : p
    );
    setExpandedPieceId(targetPiece.id);
    setSelectedRoundKey(`${targetPiece.id}:r${newRound.startRound}`);
    commit(nextPieces);
  };

  const handleDeleteRound = (pieceIdx: number, roundIdx: number) => {
    updatePiece(pieceIdx, (piece) => {
      const filtered = piece.rounds.filter((_, idx) => idx !== roundIdx);
      return { ...piece, rounds: renumberRounds(filtered) };
    });
  };

  const handleRangeDelta = (pieceIdx: number, roundIdx: number, delta: number) => {
    updatePiece(pieceIdx, (piece) => {
      const updated = piece.rounds.map((r, idx) => {
        if (idx !== roundIdx) return r;
        const currentSpan = Math.max(1, r.endRound - r.startRound + 1);
        const nextSpan = Math.min(40, Math.max(1, currentSpan + delta));
        return { ...r, endRound: r.startRound + nextSpan - 1 };
      });
      return { ...piece, rounds: renumberRounds(updated) };
    });
  };

  const handleAddStitchToRound = (pieceIdx: number, roundIdx: number) => {
    const safeCount = Math.max(1, Math.min(120, Math.round(stitchCount) || 1));
    const safeRepeat =
      stitchType === 'am' ? 1 : Math.max(1, Math.min(30, Math.round(stitchRepeat) || 1));
    const newTok: VisualToken = {
      id: nextVisualId('tok'),
      type: stitchType,
      count: safeCount,
      repeat: safeRepeat,
    };

    updateRound(pieceIdx, roundIdx, (round) => ({
      ...round,
      tokens: [...round.tokens, newTok],
    }));
  };

  const handleRemoveToken = (pieceIdx: number, roundIdx: number, tokenId: string) => {
    updateRound(pieceIdx, roundIdx, (round) => ({
      ...round,
      tokens: round.tokens.filter((t) => t.id !== tokenId),
    }));
  };

  const handleApplyShortcut = (pieceIdx: number, roundIdx: number, expr: string) => {
    const tokens = exprToVisualTokens(expr, palette);
    if (tokens.length === 0) return;
    updateRound(pieceIdx, roundIdx, (round) => ({
      ...round,
      tokens,
    }));
  };

  const handleDeletePiece = (pieceIdx: number) => {
    const next = pieces.filter((_, idx) => idx !== pieceIdx);
    commit(next);
  };

  const handleAddPieceTemplate = (tpl: (typeof PIECE_TEMPLATES)[number]) => {
    const foundColor =
      palette.find((c) => tpl.colorHint && normalizeText(c.name).includes(normalizeText(tpl.colorHint))) ??
      palette[0] ?? { id: 'amarillo', name: 'Amarillo', hex: '#F5C842' };

    const newPieceId = nextVisualId('piece');
    const rounds: VisualRound[] = tpl.defaultRounds.map((expr, idx) => {
      const tokens = exprToVisualTokens(expr, palette);
      return {
        id: nextVisualId('vr'),
        startRound: idx + 1,
        endRound: idx + 1,
        colorName: foundColor.name,
        colorHex: foundColor.hex,
        loopMode: 'BOTH',
        tokens,
        status: 'valid',
        producedCount: calcTokensProduced(tokens),
        expectedBase: null,
        messages: [],
        declaredCount: calcTokensProduced(tokens),
      };
    });

    const newPiece: VisualPiece = {
      id: newPieceId,
      name: tpl.name,
      quantity: tpl.quantity,
      ribsCount: tpl.ribs,
      shapeMode: 'normal',
      orientation: 'abajo-arriba',
      connection: null,
      baseColorName: foundColor.name,
      baseColorHex: foundColor.hex,
      rounds,
    };

    setShowPieceMenu(false);
    setExpandedPieceId(newPieceId);
    if (rounds[0]) {
      setSelectedRoundKey(`${newPieceId}:${rounds[0].id}`);
    }
    commit([...pieces, newPiece]);
  };

  const fallbackColorName = palette[0]?.name ?? 'Amarillo';

  return (
    <div className="soft-scroll flex flex-1 flex-col gap-2.5 overflow-y-auto bg-[#FFFBF9] p-2.5">
      {pieces.length === 0 ? (
        <div className="rounded-xl border border-dashed border-coral/50 bg-pastel-soft/50 p-4 text-center">
          <p className="font-display text-sm font-bold text-charcoal">
            Aún no hay piezas en tu patrón
          </p>
          <p className="mt-1 text-xs text-charcoal/65">
            Agrega una pieza visual o pega texto en la pestaña <strong>Código</strong>.
          </p>
        </div>
      ) : (
        pieces.map((piece, pieceIdx) => {
          const isExpanded = expandedPieceId === piece.id;
          const pieceHasError = piece.rounds.some((r) => r.status === 'error');
          const pieceStitches = piece.rounds.reduce((sum, r) => {
            const span = Math.max(1, r.endRound - r.startRound + 1);
            return sum + r.producedCount * span;
          }, 0);

          return (
            <div
              key={piece.id}
              className={`rounded-xl border bg-cream shadow-xs transition ${
                pieceHasError ? 'border-red-200' : 'border-pastel'
              }`}
            >
              {/* Accordion header */}
              <div className="flex items-center gap-1.5 px-2.5 py-2">
                <button
                  type="button"
                  onClick={() => setExpandedPieceId(isExpanded ? null : piece.id)}
                  className="shrink-0 rounded p-0.5 text-charcoal/60 transition hover:bg-pastel-soft hover:text-charcoal"
                  aria-label={isExpanded ? `Contraer ${piece.name}` : `Expandir ${piece.name}`}
                >
                  {isExpanded ? (
                    <ChevronDown className="h-4 w-4" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )}
                </button>

                <span
                  className="h-3 w-3 shrink-0 rounded-full border border-black/10"
                  style={{ backgroundColor: piece.baseColorHex }}
                  title={piece.baseColorName}
                />

                <input
                  type="text"
                  value={piece.name}
                  onChange={(e) =>
                    updatePiece(pieceIdx, (p) => ({
                      ...p,
                      name: e.target.value,
                    }))
                  }
                  onClick={() => setExpandedPieceId(piece.id)}
                  aria-label={`Nombre de pieza ${pieceIdx + 1}`}
                  className="min-w-0 flex-1 rounded bg-transparent px-1 py-0.5 font-display text-xs font-bold text-charcoal outline-none focus:bg-white focus:ring-1 focus:ring-coral"
                />

                <span
                  className={`shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                    pieceHasError
                      ? 'bg-red-100 text-red-700'
                      : 'bg-pastel-soft text-charcoal/70'
                  }`}
                >
                  {pieceStitches} pts
                </span>

                <button
                  type="button"
                  onClick={() => handleDeletePiece(pieceIdx)}
                  className="shrink-0 rounded p-1 text-charcoal/35 transition hover:bg-red-50 hover:text-red-600"
                  aria-label={`Eliminar pieza ${piece.name}`}
                  title="Eliminar pieza"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Piece properties + rounds */}
              {isExpanded && (
                <div className="space-y-2 border-t border-pastel/80 px-2.5 pb-2.5 pt-2">
                  {/* Piece controls row */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <label className="inline-flex items-center gap-1 rounded-lg border border-pastel bg-pastel-soft/50 px-1.5 py-0.5 font-semibold text-charcoal/80">
                      <span>Cant.</span>
                      <select
                        value={piece.quantity}
                        onChange={(e) =>
                          updatePiece(pieceIdx, (p) => ({
                            ...p,
                            quantity: Number(e.target.value),
                          }))
                        }
                        aria-label={`Cantidad de ${piece.name}`}
                        className="bg-transparent font-bold text-charcoal outline-none"
                      >
                        {[1, 2, 3, 4, 6, 8].map((q) => (
                          <option key={q} value={q}>
                            ×{q}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="inline-flex items-center gap-1 rounded-lg border border-pastel bg-pastel-soft/50 px-1.5 py-0.5 font-semibold text-charcoal/80">
                      <span>Hilo</span>
                      <select
                        value={
                          palette.some(
                            (c) => normalizeText(c.name) === normalizeText(piece.baseColorName)
                          )
                            ? palette.find(
                                (c) => normalizeText(c.name) === normalizeText(piece.baseColorName)
                              )!.name
                            : fallbackColorName
                        }
                        onChange={(e) => handlePieceBaseColorChange(pieceIdx, e.target.value)}
                        aria-label={`Color base de ${piece.name}`}
                        className="bg-transparent font-bold text-charcoal outline-none"
                      >
                        {palette.map((c) => (
                          <option key={c.id} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="inline-flex items-center gap-1 rounded-lg border border-pastel bg-pastel-soft/50 px-1.5 py-0.5 font-semibold text-charcoal/80">
                      <span>Gajos</span>
                      <select
                        value={piece.ribsCount >= 4 ? (piece.ribsCount >= 8 ? 8 : 6) : 0}
                        onChange={(e) =>
                          updatePiece(pieceIdx, (p) => ({
                            ...p,
                            ribsCount: Number(e.target.value),
                          }))
                        }
                        aria-label={`Gajos de ${piece.name}`}
                        className="bg-transparent font-bold text-charcoal outline-none"
                      >
                        <option value={0}>0</option>
                        <option value={6}>6 gajos</option>
                        <option value={8}>8 gajos</option>
                      </select>
                    </label>
                  </div>

                  {/* Round list */}
                  <div className="space-y-1.5">
                    {piece.rounds.map((round, roundIdx) => {
                      const roundKey = `${piece.id}:r${round.startRound}`;
                      const isRoundSelected = selectedRoundKey === roundKey;
                      const isErr = round.status === 'error';
                      const label =
                        round.endRound > round.startRound
                          ? `${round.startRound}v-${round.endRound}v`
                          : `${round.startRound}v`;
                      const span = Math.max(1, round.endRound - round.startRound + 1);
                      const prevCount = getPreviousRoundProduced(piece, roundIdx);

                      return (
                        <div
                          key={round.id}
                          className={`rounded-lg border transition ${
                            isErr
                              ? 'border-red-200 bg-red-50/70'
                              : isRoundSelected
                                ? 'border-coral bg-pastel-soft/75 shadow-xs'
                                : 'border-pastel bg-white/80 hover:border-coral/50'
                          }`}
                        >
                          {/* Round summary row */}
                          <div className="flex flex-wrap items-center gap-1.5 px-2 py-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedRoundKey(isRoundSelected ? null : roundKey)
                              }
                              className="inline-flex min-w-[46px] items-center gap-1 font-mono text-[11px] font-extrabold text-charcoal"
                              title="Editar vuelta"
                            >
                              {isErr ? (
                                <AlertCircle className="h-3 w-3 shrink-0 text-red-600" />
                              ) : (
                                <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600" />
                              )}
                              <span>{label}</span>
                            </button>

                            {/* Range controls */}
                            <div className="inline-flex items-center rounded border border-pastel bg-cream">
                              <button
                                type="button"
                                onClick={() => handleRangeDelta(pieceIdx, roundIdx, -1)}
                                disabled={span <= 1}
                                className="px-1 py-0.5 text-charcoal/60 transition hover:bg-pastel-soft disabled:opacity-30"
                                title="Reducir rango"
                                aria-label={`Reducir rango de ${label}`}
                              >
                                <Minus className="h-2.5 w-2.5" />
                              </button>
                              <span className="px-1 font-mono text-[10px] font-bold text-charcoal/70">
                                {span}v
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRangeDelta(pieceIdx, roundIdx, 1)}
                                className="px-1 py-0.5 text-charcoal/60 transition hover:bg-pastel-soft"
                                title="Repetir esta vuelta en rango"
                                aria-label={`Ampliar rango de ${label}`}
                              >
                                <Plus className="h-2.5 w-2.5" />
                              </button>
                            </div>

                            {/* Color dot / dropdown */}
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/10"
                              style={{ backgroundColor: round.colorHex }}
                            />

                            {/* Chips */}
                            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
                              {round.tokens.length === 0 ? (
                                <button
                                  type="button"
                                  onClick={() => setSelectedRoundKey(roundKey)}
                                  className="text-[10px] italic text-charcoal/45"
                                >
                                  Sin puntos — pulsa para agregar
                                </button>
                              ) : (
                                round.tokens.map((tok) => (
                                  <span
                                    key={tok.id}
                                    className="inline-flex items-center gap-1 rounded-md border border-pastel bg-cream px-1.5 py-0.5 font-mono text-[10px] font-bold text-charcoal"
                                  >
                                    {formatTokenChip(tok)}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleRemoveToken(pieceIdx, roundIdx, tok.id)
                                      }
                                      className="text-charcoal/40 transition hover:text-red-600"
                                      aria-label={`Quitar ${formatTokenChip(tok)}`}
                                    >
                                      <X className="h-2.5 w-2.5" />
                                    </button>
                                  </span>
                                ))
                              )}
                            </div>

                            <span
                              className={`shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                isErr
                                  ? 'bg-red-200/80 text-red-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {round.producedCount} pts
                            </span>

                            <button
                              type="button"
                              onClick={() => handleDeleteRound(pieceIdx, roundIdx)}
                              className="shrink-0 rounded p-0.5 text-charcoal/35 transition hover:bg-red-100 hover:text-red-600"
                              aria-label={`Eliminar vuelta ${label}`}
                              title="Eliminar vuelta"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>

                          {isErr && round.messages.length > 0 && (
                            <p className="border-t border-red-200/70 px-2 py-1 text-[10px] font-semibold text-red-700">
                              {round.messages[0]}
                            </p>
                          )}

                          {/* Active round interactive editor */}
                          {isRoundSelected && (
                            <div className="space-y-2 border-t border-coral/25 bg-cream/90 px-2 py-2">
                              {/* Color + Loop mode row */}
                              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                <label className="inline-flex items-center gap-1 rounded border border-pastel bg-white px-1.5 py-0.5 font-semibold text-charcoal/75">
                                  <span>Color</span>
                                  <select
                                    value={
                                      palette.some(
                                        (c) =>
                                          normalizeText(c.name) === normalizeText(round.colorName)
                                      )
                                        ? palette.find(
                                            (c) =>
                                              normalizeText(c.name) ===
                                              normalizeText(round.colorName)
                                          )!.name
                                        : fallbackColorName
                                    }
                                    onChange={(e) => {
                                      const col = palette.find((c) => c.name === e.target.value);
                                      if (!col) return;
                                      updateRound(pieceIdx, roundIdx, (r) => ({
                                        ...r,
                                        colorName: col.name,
                                        colorHex: col.hex,
                                      }));
                                    }}
                                    className="bg-transparent font-bold text-charcoal outline-none"
                                    aria-label={`Color de vuelta ${label}`}
                                  >
                                    {palette.map((c) => (
                                      <option key={c.id} value={c.name}>
                                        {c.name}
                                      </option>
                                    ))}
                                  </select>
                                </label>

                                <label className="inline-flex items-center gap-1 rounded border border-pastel bg-white px-1.5 py-0.5 font-semibold text-charcoal/75">
                                  <span>Hebra</span>
                                  <select
                                    value={round.loopMode}
                                    onChange={(e) =>
                                      updateRound(pieceIdx, roundIdx, (r) => ({
                                        ...r,
                                        loopMode: e.target.value as LoopMode,
                                      }))
                                    }
                                    className="bg-transparent font-bold text-charcoal outline-none"
                                    aria-label={`Modo de hebra de vuelta ${label}`}
                                  >
                                    <option value="BOTH">Ambas</option>
                                    <option value="BLO">BLO</option>
                                    <option value="FLO">FLO</option>
                                  </select>
                                </label>
                              </div>

                              {/* 1-click smart shortcuts */}
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="inline-flex items-center gap-0.5 pr-0.5 text-[10px] font-bold text-coral-dark">
                                  <Sparkles className="h-2.5 w-2.5" />
                                  Rápido:
                                </span>
                                {(roundIdx === 0 || round.tokens.length === 0) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleApplyShortcut(pieceIdx, roundIdx, 'am de 6pb')
                                    }
                                    className="rounded-md border border-coral/30 bg-pastel-soft px-1.5 py-0.5 text-[10px] font-bold text-coral-dark transition hover:bg-coral hover:text-white"
                                  >
                                    Anillo 6pb
                                  </button>
                                )}
                                {prevCount !== null && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleApplyShortcut(pieceIdx, roundIdx, `${prevCount}pb`)
                                      }
                                      className="rounded-md border border-pastel bg-white px-1.5 py-0.5 text-[10px] font-bold text-charcoal transition hover:border-coral hover:bg-pastel-soft"
                                    >
                                      Recta ({prevCount}pb)
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleApplyShortcut(
                                          pieceIdx,
                                          roundIdx,
                                          buildSmartIncreaseExpr(prevCount)
                                        )
                                      }
                                      className="rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 transition hover:bg-emerald-100"
                                      title={`Reemplaza por: ${buildSmartIncreaseExpr(prevCount)}`}
                                    >
                                      +6 aum
                                    </button>
                                    {prevCount >= 2 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleApplyShortcut(
                                            pieceIdx,
                                            roundIdx,
                                            buildSmartDecreaseExpr(prevCount)
                                          )
                                        }
                                        className="rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 transition hover:bg-amber-100"
                                        title={`Reemplaza por: ${buildSmartDecreaseExpr(prevCount)}`}
                                      >
                                        -6 dism
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>

                              {/* Stitch palette buttons */}
                              <div className="flex flex-wrap gap-1">
                                {(showAdvancedStitches
                                  ? [...CORE_STITCHES, ...ADVANCED_STITCHES]
                                  : CORE_STITCHES
                                ).map((st) => (
                                  <button
                                    key={st}
                                    type="button"
                                    onClick={() => {
                                      setStitchType(st);
                                      if (st === 'am') {
                                        setStitchCount(6);
                                        setStitchRepeat(1);
                                      }
                                    }}
                                    title={STITCH_DISPLAY_NAMES[st]}
                                    className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold transition ${
                                      stitchType === st
                                        ? 'border-coral bg-coral text-white shadow-xs'
                                        : 'border-pastel bg-white text-charcoal/80 hover:border-coral/60 hover:bg-pastel-soft'
                                    }`}
                                  >
                                    {st}
                                  </button>
                                ))}
                                <button
                                  type="button"
                                  onClick={() => setShowAdvancedStitches((v) => !v)}
                                  className="rounded-md border border-dashed border-coral/50 bg-pastel-soft/60 px-1.5 py-0.5 text-[10px] font-bold text-coral-dark transition hover:bg-pastel-soft"
                                >
                                  {showAdvancedStitches ? '− Menos' : '+ Más puntos'}
                                </button>
                              </div>

                              {/* Quantity + repeat + add button */}
                              <div className="flex items-center gap-1.5">
                                <label className="inline-flex items-center gap-1 rounded border border-pastel bg-white px-1.5 py-0.5 text-[10px] font-semibold text-charcoal/75">
                                  <span>Cant.</span>
                                  <input
                                    type="number"
                                    min={1}
                                    max={120}
                                    value={stitchCount}
                                    onChange={(e) => setStitchCount(Number(e.target.value))}
                                    className="w-10 bg-transparent font-mono text-[11px] font-bold text-charcoal outline-none"
                                    aria-label="Cantidad de puntos"
                                  />
                                </label>

                                {stitchType !== 'am' && (
                                  <label className="inline-flex items-center gap-1 rounded border border-pastel bg-white px-1.5 py-0.5 text-[10px] font-semibold text-charcoal/75">
                                    <span>×</span>
                                    <select
                                      value={stitchRepeat}
                                      onChange={(e) => setStitchRepeat(Number(e.target.value))}
                                      className="bg-transparent font-mono text-[11px] font-bold text-charcoal outline-none"
                                      aria-label="Repeticiones"
                                    >
                                      {[1, 2, 3, 4, 6, 8, 12].map((rep) => (
                                        <option key={rep} value={rep}>
                                          {rep}
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                )}

                                <button
                                  id="visual-add-stitch-btn"
                                  type="button"
                                  onClick={() => handleAddStitchToRound(pieceIdx, roundIdx)}
                                  className="ml-auto inline-flex items-center gap-1 rounded-lg bg-coral px-2 py-1 text-[11px] font-bold text-white shadow-xs transition hover:bg-coral-dark"
                                >
                                  <Plus className="h-3 w-3" />
                                  Agregar punto
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Add round button (unique id on the expanded piece) */}
                  <button
                    id="visual-add-round-btn"
                    type="button"
                    onClick={() => handleAddRound(pieceIdx)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-coral/55 bg-pastel-soft/50 py-1.5 text-[11px] font-extrabold text-coral-dark transition hover:border-coral hover:bg-pastel-soft"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Agregar vuelta a {piece.name}
                  </button>
                </div>
              )}
            </div>
          );
        })
      )}

      {/* Add piece control with quick templates */}
      <div className="relative pt-1">
        <button
          id="visual-add-piece-btn"
          type="button"
          onClick={() => setShowPieceMenu((v) => !v)}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-pastel bg-cream py-2 text-xs font-extrabold text-charcoal transition hover:border-coral hover:bg-pastel-soft"
        >
          <Plus className="h-3.5 w-3.5 text-coral-dark" />
          Agregar pieza
        </button>

        {showPieceMenu && (
          <div className="mt-1.5 flex flex-wrap gap-1.5 rounded-xl border border-pastel bg-cream p-2 shadow-sm">
            {PIECE_TEMPLATES.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => handleAddPieceTemplate(tpl)}
                className="rounded-lg border border-pastel bg-pastel-soft/75 px-2 py-1 text-[11px] font-bold text-charcoal transition hover:border-coral hover:bg-coral hover:text-white"
              >
                + {tpl.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
