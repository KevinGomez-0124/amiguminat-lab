import { useState } from 'react';
import { AlertTriangle, BookOpen, CheckCircle2, RotateCcw, X } from 'lucide-react';
import type { ParsedPattern } from '../types/amigurumi';

interface HeaderBarProps {
  pattern: ParsedPattern;
  onResetGiraffe: () => void;
}

export function HeaderBar({ pattern, onResetGiraffe }: HeaderBarProps) {
  const [showGuide, setShowGuide] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-pastel bg-cream/95 px-4 backdrop-blur-sm">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-coral shadow-sm">
            <svg viewBox="0 0 40 40" className="h-6 w-6" aria-hidden="true">
              <circle cx="20" cy="20" r="15" fill="#FFFDFB" opacity="0.24" />
              <path
                d="M8 15c8-4 16-4 24 0M6 21c9-4 19-3 28 2M11 28c6-3 12-2 18 1"
                fill="none"
                stroke="#FFFDFB"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
              <circle cx="29" cy="11" r="3.4" fill="#FFD23F" />
            </svg>
          </div>
          <div className="flex min-w-0 items-baseline gap-2.5">
            <h1 className="truncate font-display text-xl font-bold tracking-tight text-charcoal">
              Amiguminat Lab
            </h1>
            <span className="hidden text-xs font-semibold text-charcoal/55 sm:inline">
              Taller 3D &amp; Costeo
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div
            id="pattern-status-badge"
            className={`hidden items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold md:inline-flex ${
              pattern.hasErrors
                ? 'border border-red-200 bg-red-50 text-red-700'
                : 'border border-emerald-200 bg-emerald-50 text-emerald-700'
            }`}
          >
            {pattern.hasErrors ? (
              <>
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>
                  {pattern.errorRoundsCount}{' '}
                  {pattern.errorRoundsCount === 1 ? 'error de conteo' : 'errores de conteo'}
                </span>
              </>
            ) : (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{pattern.validRoundsCount} vueltas válidas</span>
              </>
            )}
          </div>

          <button
            id="open-syntax-guide"
            type="button"
            onClick={() => setShowGuide(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-pastel bg-pastel-soft px-3 py-1.5 text-xs font-bold text-charcoal transition hover:border-coral hover:bg-pastel"
          >
            <BookOpen className="h-3.5 w-3.5 text-coral-dark" />
            <span className="hidden sm:inline">Guía de sintaxis</span>
            <span className="sm:hidden">Guía</span>
          </button>

          <button
            id="reset-giraffe-btn"
            type="button"
            onClick={onResetGiraffe}
            className="inline-flex items-center gap-1.5 rounded-xl bg-coral px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-coral-dark active:scale-[0.98]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Restaurar Jirafita</span>
            <span className="sm:hidden">Jirafita</span>
          </button>
        </div>
      </header>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/40 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="syntax-guide-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="soft-scroll max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-pastel bg-cream p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between border-b border-pastel pb-3">
              <div>
                <h2 id="syntax-guide-title" className="font-display text-lg font-bold text-charcoal">
                  Guía de sintaxis en español
                </h2>
                <p className="text-xs text-charcoal/65">
                  Así entiende Amiguminat Lab tus patrones de crochet
                </p>
              </div>
              <button
                id="close-syntax-guide"
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1.5 text-charcoal/60 transition hover:bg-pastel hover:text-charcoal"
                aria-label="Cerrar guía"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 text-sm text-charcoal/90">
              <section>
                <h3 className="mb-1.5 font-display text-sm font-semibold text-coral-dark">
                  Secciones y multiplicadores
                </h3>
                <pre className="rounded-xl bg-pastel-soft p-3 font-mono text-xs leading-relaxed text-charcoal">
{`CABEZA
CUERPO
PATAS (×2)      # También acepta x2 o BRAZOS x2
OREJAS (×2)`}
                </pre>
              </section>

              <section>
                <h3 className="mb-1.5 font-display text-sm font-semibold text-coral-dark">
                  Vueltas, rangos y conteo esperado
                </h3>
                <pre className="rounded-xl bg-pastel-soft p-3 font-mono text-xs leading-relaxed text-charcoal">
{`1v: am de 6pb (6)
2v: 6aum (12)
6v-8v: 22pb
19v: (6pb, 1dism)×6, 4pb (46)`}
                </pre>
              </section>

              <section>
                <h3 className="mb-1.5 font-display text-sm font-semibold text-coral-dark">
                  Puntos soportados
                </h3>
                <div className="grid grid-cols-2 gap-1.5 text-xs">
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">am</strong> — Anillo mágico
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">pb</strong> — Punto bajo
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">aum</strong> — Aumento (consume 1, deja 2)
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">dism</strong> — Disminución (consume 2, deja 1)
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">pma</strong> — Punto medio alto
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">pa</strong> — Punto alto
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">pd</strong> — Punto deslizado
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">cad</strong> — Cadena
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">BLO</strong> — Hebra trasera
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">FLO</strong> — Hebra delantera
                  </div>
                </div>
              </section>

              <section>
                <h3 className="mb-1.5 font-display text-sm font-semibold text-coral-dark">
                  Cambios de color
                </h3>
                <pre className="rounded-xl bg-pastel-soft p-3 font-mono text-xs leading-relaxed text-charcoal">
{`Color: café
Cambio de color (amarillo)
5v: 6pb, Cambio de color (blanco), 6pb (12)`}
                </pre>
              </section>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
