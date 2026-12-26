import { type FormEvent, type KeyboardEvent, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Blocks,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  GitBranch,
  Palette,
  Plus,
  ScrollText,
  Sparkles,
  X,
} from 'lucide-react';
import type { ParsedPattern, RenderMode, YarnColor } from '../types/amigurumi';
import { VisualPatternBuilder } from './VisualPatternBuilder';
import { AssemblyConnectionsPanel } from './AssemblyConnectionsPanel';
import {
  getPatternAutocomplete,
  type AutocompleteItem,
} from '../parser/patternAutocomplete';

interface PatternEditorPanelProps {
  patternText: string;
  onPatternTextChange: (next: string) => void;
  parsed: ParsedPattern;
  palette: YarnColor[];
  onUpdateColorHex: (id: string, hex: string) => void;
  onAddColor: (name: string, hex: string) => void;
  onRemoveColor: (id: string) => void;
  renderMode: RenderMode;
  onRenderModeChange: (mode: RenderMode) => void;
}

export function PatternEditorPanel({
  patternText,
  onPatternTextChange,
  parsed,
  palette,
  onUpdateColorHex,
  onAddColor,
  onRemoveColor,
  renderMode,
  onRenderModeChange,
}: PatternEditorPanelProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const [editorMode, setEditorMode] = useState<'code' | 'visual' | 'assembly'>('code');
  const [newColorName, setNewColorName] = useState('');
  const [newColorHex, setNewColorHex] = useState('#42B3A6');
  const [showAddColor, setShowAddColor] = useState(false);
  const [validatorOpen, setValidatorOpen] = useState(true);

  // IDE Autocomplete state
  const [cursorPos, setCursorPos] = useState(0);
  const [editorFocused, setEditorFocused] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [userNavigated, setUserNavigated] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [forceOpen, setForceOpen] = useState(false);

  const lines = patternText.split(/\r?\n/);

  const autocomplete = useMemo(
    () => getPatternAutocomplete(patternText, cursorPos, palette),
    [patternText, cursorPos, palette]
  );

  const showAutocomplete =
    editorMode === 'code' &&
    !dismissed &&
    (editorFocused || forceOpen) &&
    autocomplete.items.length > 0;

  const safeSelectedIdx = Math.min(selectedIdx, Math.max(0, autocomplete.items.length - 1));

  const syncCursor = (el?: HTMLTextAreaElement | null) => {
    const target = el ?? textareaRef.current;
    if (!target) return;
    setCursorPos(target.selectionStart ?? 0);
  };

  const applySuggestion = (item: AutocompleteItem) => {
    const before = patternText.slice(0, autocomplete.replaceStart);
    const after = patternText.slice(autocomplete.replaceEnd);
    const nextText = `${before}${item.insertText}${after}`;
    const nextCursor = autocomplete.replaceStart + item.insertText.length;

    onPatternTextChange(nextText);
    setCursorPos(nextCursor);
    setSelectedIdx(0);
    setUserNavigated(false);
    setDismissed(false);
    setForceOpen(false);

    window.requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const handleEditorKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.code === 'Space') {
      e.preventDefault();
      setDismissed(false);
      setForceOpen(true);
      setSelectedIdx(0);
      setUserNavigated(false);
      syncCursor(e.currentTarget);
      return;
    }

    if (!showAutocomplete) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      setDismissed(true);
      setForceOpen(false);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((prev) => (prev + 1) % autocomplete.items.length);
      setUserNavigated(true);
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((prev) => (prev - 1 + autocomplete.items.length) % autocomplete.items.length);
      setUserNavigated(true);
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const item = autocomplete.items[safeSelectedIdx];
      if (item) applySuggestion(item);
      return;
    }

    if (e.key === 'Enter' && userNavigated) {
      e.preventDefault();
      const item = autocomplete.items[safeSelectedIdx];
      if (item) applySuggestion(item);
    }
  };

  const handleScroll = () => {
    if (textareaRef.current && gutterRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  const focusLine = (lineNumber: number) => {
    if (editorMode !== 'code') {
      setEditorMode('code');
      window.requestAnimationFrame(() => focusLine(lineNumber));
      return;
    }
    const el = textareaRef.current;
    if (!el) return;
    const allLines = patternText.split(/\r?\n/);
    let offset = 0;
    for (let i = 0; i < Math.min(lineNumber - 1, allLines.length); i += 1) {
      offset += allLines[i].length + 1;
    }
    const lineLen = allLines[lineNumber - 1]?.length ?? 0;
    el.focus();
    el.setSelectionRange(offset, offset + lineLen);
    setCursorPos(offset);
    const targetScrollTop = Math.max(0, (lineNumber - 4) * 22);
    el.scrollTop = targetScrollTop;
    if (gutterRef.current) {
      gutterRef.current.scrollTop = targetScrollTop;
    }
  };

  const handleCreateColor = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newColorName.trim();
    if (!trimmed) return;
    onAddColor(trimmed, newColorHex);
    setNewColorName('');
    setShowAddColor(false);
  };

  return (
    <section
      aria-label="Editor de patrones en español"
      className="flex min-h-[540px] flex-col overflow-hidden border-b border-pastel bg-cream lg:min-h-0 lg:border-r lg:border-b-0"
    >
      {/* Panel header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-pastel bg-pastel-soft/70 px-3 py-2">
        <div className="flex items-center gap-1.5">
          <ScrollText className="h-4 w-4 text-coral-dark" />
          <h2 className="font-display text-sm font-bold text-charcoal">
            Editor
          </h2>
          <span className="hidden text-[11px] font-bold text-charcoal/50 xl:inline">
            {parsed.pieces.length} pzs · {parsed.totalRoundsUnique} v
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Modo de edición del patrón"
          className="inline-flex items-center rounded-xl border border-pastel bg-cream p-0.5 shadow-xs"
        >
          <button
            id="editor-mode-visual"
            type="button"
            role="tab"
            aria-selected={editorMode === 'visual'}
            onClick={() => setEditorMode('visual')}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-extrabold transition ${
              editorMode === 'visual'
                ? 'bg-coral text-white shadow-xs'
                : 'text-charcoal/65 hover:bg-pastel-soft hover:text-charcoal'
            }`}
          >
            <Blocks className="h-3 w-3" />
            Visual
          </button>
          <button
            id="editor-mode-assembly"
            type="button"
            role="tab"
            aria-selected={editorMode === 'assembly'}
            onClick={() => setEditorMode('assembly')}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-extrabold transition ${
              editorMode === 'assembly'
                ? 'bg-coral text-white shadow-xs'
                : 'text-charcoal/65 hover:bg-pastel-soft hover:text-charcoal'
            }`}
          >
            <GitBranch className="h-3 w-3" />
            Ensamble
          </button>
          <button
            id="editor-mode-code"
            type="button"
            role="tab"
            aria-selected={editorMode === 'code'}
            onClick={() => setEditorMode('code')}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-extrabold transition ${
              editorMode === 'code'
                ? 'bg-coral text-white shadow-xs'
                : 'text-charcoal/65 hover:bg-pastel-soft hover:text-charcoal'
            }`}
          >
            <Code2 className="h-3 w-3" />
            Código
          </button>
        </div>
      </div>

      {/* Editable yarn palette */}
      <div className="border-b border-pastel bg-cream px-3 py-2">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-charcoal/60">
            <Palette className="h-3 w-3 text-coral-dark" />
            Paleta de hilos
          </span>
          <button
            id="toggle-add-color"
            type="button"
            onClick={() => setShowAddColor((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg bg-pastel-soft px-2 py-0.5 text-[11px] font-bold text-coral-dark transition hover:bg-pastel"
          >
            <Plus className="h-3 w-3" />
            Color
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {palette.map((color) => (
            <div
              key={color.id}
              className="group inline-flex items-center gap-1.5 rounded-full border border-pastel bg-pastel-soft/70 py-0.5 pl-1 pr-2 text-xs font-semibold text-charcoal"
            >
              <label
                className="relative h-4 w-4 shrink-0 cursor-pointer overflow-hidden rounded-full border border-charcoal/15 shadow-xs"
                style={{ backgroundColor: color.hex }}
                title={`Cambiar tono de ${color.name}`}
              >
                <input
                  type="color"
                  value={color.hex}
                  onChange={(e) => onUpdateColorHex(color.id, e.target.value)}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  aria-label={`Color ${color.name}`}
                />
              </label>
              <span className="max-w-[90px] truncate text-[11px]">{color.name}</span>
              {palette.length > 1 && (
                <button
                  type="button"
                  onClick={() => onRemoveColor(color.id)}
                  className="text-charcoal/35 transition hover:text-red-600"
                  aria-label={`Eliminar color ${color.name}`}
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          ))}
        </div>

        {showAddColor && (
          <form onSubmit={handleCreateColor} className="mt-2 flex items-center gap-1.5">
            <input
              id="new-color-hex"
              type="color"
              value={newColorHex}
              onChange={(e) => setNewColorHex(e.target.value)}
              className="h-7 w-7 shrink-0 cursor-pointer rounded border border-pastel bg-white p-0.5"
              aria-label="Seleccionar nuevo color"
            />
            <input
              id="new-color-name"
              type="text"
              value={newColorName}
              onChange={(e) => setNewColorName(e.target.value)}
              placeholder="Ej. Turquesa"
              className="min-w-0 flex-1 rounded-lg border border-pastel bg-white px-2 py-1 text-xs outline-none focus:border-coral"
            />
            <button
              id="confirm-add-color"
              type="submit"
              className="rounded-lg bg-coral px-2.5 py-1 text-xs font-bold text-white hover:bg-coral-dark"
            >
              Agregar
            </button>
          </form>
        )}
      </div>

      {/* Editor body: Visual builder, Assembly connections, or synchronized code editor */}
      {editorMode === 'visual' ? (
        <div className="flex min-h-[260px] flex-1 overflow-hidden border-b border-pastel">
          <VisualPatternBuilder
            patternText={patternText}
            palette={palette}
            onPatternTextChange={onPatternTextChange}
          />
        </div>
      ) : editorMode === 'assembly' ? (
        <div className="flex min-h-[260px] flex-1 overflow-hidden border-b border-pastel">
          <AssemblyConnectionsPanel
            parsed={parsed}
            patternText={patternText}
            palette={palette}
            onPatternTextChange={onPatternTextChange}
            renderMode={renderMode}
            onRenderModeChange={onRenderModeChange}
          />
        </div>
      ) : (
        <div className="relative flex min-h-[240px] flex-1 overflow-hidden border-b border-pastel bg-[#FFFBF9]">
          <div
            ref={gutterRef}
            aria-hidden="true"
            className="w-12 shrink-0 select-none overflow-hidden border-r border-pastel/80 bg-pastel-soft/55 py-2.5 font-mono text-[11px] text-charcoal/45"
          >
            {lines.map((_, idx) => {
              const lineNum = idx + 1;
              const info = parsed.lines[idx];
              const isValid = info?.status === 'valid';
              const isError = info?.status === 'error';
              return (
                <div
                  key={lineNum}
                  className={`pattern-code-line flex items-center justify-end gap-1 pr-1.5 ${
                    isError
                      ? 'bg-red-100/80 font-bold text-red-700'
                      : isValid
                        ? 'text-emerald-700'
                        : ''
                  }`}
                >
                  <span>{lineNum}</span>
                  {isValid && (
                    <span className="inline-block text-[10px] font-bold text-emerald-600">✓</span>
                  )}
                  {isError && (
                    <span className="inline-block text-[10px] font-bold text-red-600">!</span>
                  )}
                  {!isValid && !isError && <span className="inline-block w-2" />}
                </div>
              );
            })}
          </div>

          <textarea
            ref={textareaRef}
            id="pattern-editor"
            value={patternText}
            onChange={(e) => {
              onPatternTextChange(e.target.value);
              setCursorPos(e.target.selectionStart ?? 0);
              setDismissed(false);
              setSelectedIdx(0);
              setUserNavigated(false);
            }}
            onClick={(e) => {
              setCursorPos(e.currentTarget.selectionStart ?? 0);
              setDismissed(false);
            }}
            onKeyUp={(e) => {
              if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
                setCursorPos(e.currentTarget.selectionStart ?? 0);
                setDismissed(false);
              }
            }}
            onFocus={() => setEditorFocused(true)}
            onBlur={() => {
              // Brief delay lets click on suggestion fire before closing
              window.setTimeout(() => setEditorFocused(false), 140);
            }}
            onKeyDown={handleEditorKeyDown}
            onScroll={handleScroll}
            spellCheck={false}
            wrap="off"
            aria-label="Código del patrón de crochet en español"
            className="pattern-textarea soft-scroll h-full w-full resize-none overflow-auto bg-transparent px-3 py-2.5 font-mono text-[12px] text-charcoal outline-none placeholder:text-charcoal/35"
            placeholder="Escribe tu patrón aquí... Ej: CUERPO&#10;1v: am de 6pb (6)"
          />
        </div>
      )}

      {/* Docked IDE-style autocomplete suggestions panel */}
      {showAutocomplete && (
        <div
          id="autocomplete-panel"
          role="listbox"
          aria-label="Sugerencias de crochet"
          className="border-b border-pastel bg-[#FFF6F2] px-2.5 py-1.5"
        >
          <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
            <span className="inline-flex min-w-0 items-center gap-1 truncate font-extrabold text-coral-dark">
              <Sparkles className="h-3 w-3 shrink-0" />
              <span className="truncate">{autocomplete.contextLabel}</span>
            </span>
            <span className="shrink-0 font-mono text-[9px] font-bold text-charcoal/50">
              Tab aceptar · ↑↓ · Esc
            </span>
          </div>
          <div className="soft-scroll max-h-36 space-y-0.5 overflow-y-auto">
            {autocomplete.items.map((item, idx) => {
              const isSelected = idx === safeSelectedIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applySuggestion(item);
                  }}
                  onMouseEnter={() => setSelectedIdx(idx)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-[11px] transition ${
                    isSelected
                      ? 'bg-coral text-white shadow-2xs'
                      : 'text-charcoal hover:bg-pastel-soft'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    {item.colorHex && (
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                        style={{ backgroundColor: item.colorHex }}
                      />
                    )}
                    <code className="shrink-0 font-mono text-[11px] font-extrabold">
                      {item.label}
                    </code>
                    <span
                      className={`truncate text-[10px] ${
                        isSelected ? 'text-white/90' : 'text-charcoal/60'
                      }`}
                    >
                      {item.detail}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                      isSelected
                        ? 'bg-white/25 text-white'
                        : 'bg-pastel-soft text-charcoal/70'
                    }`}
                  >
                    {item.badge}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Round-by-round validator */}
      <div className="flex flex-col bg-cream">
        <button
          id="toggle-validator"
          type="button"
          onClick={() => setValidatorOpen((v) => !v)}
          className="flex items-center justify-between border-b border-pastel/70 bg-pastel-soft/55 px-3.5 py-2 text-left transition hover:bg-pastel-soft"
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-charcoal">
            {parsed.hasErrors ? (
              <AlertCircle className="h-3.5 w-3.5 text-red-600" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            )}
            Validador vuelta por vuelta
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                parsed.hasErrors ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              {parsed.validRoundsCount} OK
              {parsed.errorRoundsCount > 0 ? ` · ${parsed.errorRoundsCount} ERR` : ''}
            </span>
            {validatorOpen ? (
              <ChevronDown className="h-3.5 w-3.5 text-charcoal/55" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5 text-charcoal/55" />
            )}
          </span>
        </button>

        {validatorOpen && (
          <div
            id="validator-list"
            className="soft-scroll max-h-52 space-y-2.5 overflow-y-auto px-3 py-2.5 lg:max-h-56"
          >
            {parsed.pieces.length === 0 ? (
              <p className="text-xs text-charcoal/55">
                Aún no hay piezas detectadas. Escribe un encabezado como{' '}
                <code className="rounded bg-pastel-soft px-1">CABEZA</code> y tus vueltas.
              </p>
            ) : (
              parsed.pieces.map((piece) => (
                <div key={piece.id} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-extrabold text-charcoal/80">
                    <span>{piece.displayName}</span>
                    <span
                      className={`font-bold ${
                        piece.hasErrors ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {piece.totalStitchesPerUnit} pts/u
                    </span>
                  </div>
                  <div className="space-y-1">
                    {piece.rounds.map((round) => {
                      const isErr = round.status === 'error';
                      return (
                        <button
                          key={round.id}
                          type="button"
                          onClick={() => focusLine(round.sourceLine)}
                          className={`flex w-full flex-col gap-0.5 rounded-lg border px-2 py-1 text-left text-[11px] transition ${
                            isErr
                              ? 'border-red-200 bg-red-50 text-red-800 hover:bg-red-100/70'
                              : 'border-emerald-100 bg-emerald-50/60 text-emerald-900 hover:bg-emerald-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-bold">
                              <span
                                className="h-2 w-2 rounded-full border border-black/10"
                                style={{ backgroundColor: round.colorHex }}
                              />
                              {round.label}
                              <span className="font-normal opacity-65">L{round.sourceLine}</span>
                            </span>
                            <span
                              className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                isErr
                                  ? 'bg-red-200/70 text-red-800'
                                  : 'bg-emerald-200/60 text-emerald-800'
                              }`}
                            >
                              {round.producedCount} pts
                              {round.declaredCount !== null
                                ? ` / (${round.declaredCount})`
                                : round.expectedBase !== null && !round.isMagicRing
                                  ? ` ← ${round.consumedCount}/${round.expectedBase}`
                                  : ''}
                            </span>
                          </div>
                          {isErr && round.messages.length > 0 && (
                            <p className="text-[10px] font-semibold text-red-700">
                              {round.messages[0]}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </section>
  );
}
