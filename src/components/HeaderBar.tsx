import { useState } from 'react';
import { AlertTriangle, BookOpen, CheckCircle2, RotateCcw, X } from 'lucide-react';
import type { ParsedPattern } from '../types/amigurumi';
import { PATTERN_PRESETS, type PatternPresetId } from '../data/defaultPattern';

interface HeaderBarProps {
  pattern: ParsedPattern;
  activePreset: PatternPresetId;
  onSelectPreset: (presetId: PatternPresetId) => void;
  onResetGiraffe: () => void;
}

const PRESET_LIST: PatternPresetId[] = [
  'jirafa',
  'pinguino',
  'pulpo',
  'calabaza',
  'bolita',
  'curva',
];

export function HeaderBar({
  pattern,
  activePreset,
  onSelectPreset,
  onResetGiraffe,
}: HeaderBarProps) {
  const [showGuide, setShowGuide] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-pastel bg-cream/95 px-3 backdrop-blur-sm sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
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
          <div className="flex min-w-0 items-baseline gap-2">
            <h1 className="truncate font-display text-lg font-bold tracking-tight text-charcoal sm:text-xl">
              Amiguminat Lab
            </h1>
            <span className="hidden text-xs font-semibold text-charcoal/55 xl:inline">
              Taller 3D &amp; Costeo
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <div className="hidden items-center gap-1.5 rounded-xl border border-pastel bg-pastel-soft/75 px-2 py-1 sm:flex">
            <label htmlFor="preset-selector" className="text-[11px] font-extrabold text-charcoal/60">
              Ejemplo:
            </label>
            <select
              id="preset-selector"
              value={activePreset}
              onChange={(e) => onSelectPreset(e.target.value as PatternPresetId)}
              className="bg-transparent text-xs font-bold text-charcoal outline-none"
            >
              {PRESET_LIST.map((id) => (
                <option key={id} value={id}>
                  {PATTERN_PRESETS[id].label}
                </option>
              ))}
            </select>
          </div>

          <div
            id="pattern-status-badge"
            className={`hidden items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold lg:inline-flex ${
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
            className="inline-flex items-center gap-1.5 rounded-xl border border-pastel bg-pastel-soft px-2.5 py-1.5 text-xs font-bold text-charcoal transition hover:border-coral hover:bg-pastel"
          >
            <BookOpen className="h-3.5 w-3.5 text-coral-dark" />
            <span className="hidden md:inline">Guía de sintaxis</span>
            <span className="md:hidden">Guía</span>
          </button>

          <button
            id="reset-giraffe-btn"
            type="button"
            onClick={onResetGiraffe}
            className="inline-flex items-center gap-1.5 rounded-xl bg-coral px-2.5 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-coral-dark active:scale-[0.98]"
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
                  Así entiende Amiguminat Lab tus patrones y topología 3D real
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
                  Secciones, roles y gajos
                </h3>
                <pre className="rounded-xl bg-pastel-soft p-3 font-mono text-xs leading-relaxed text-charcoal">
{`🟠 CUERPO DE LA CALABAZA
Gajos: 6           # Esculpe 6 u 8 gajos (calabazas)
TALLO              # Se ubica arriba del cuerpo/calabaza
HOJA               # Se apoya junto al tallo
PATAS (×2)         # También acepta x2 o BRAZOS x2`}
                </pre>
              </section>

              <section>
                <h3 className="mb-1.5 font-display text-sm font-semibold text-coral-dark">
                  Vueltas en formato corto o lenguaje natural
                </h3>
                <pre className="rounded-xl bg-pastel-soft p-3 font-mono text-xs leading-relaxed text-charcoal">
{`1v: am de 6pb (6)
1️⃣ Ronda 1: MR → 6 pb dentro (6)
2️⃣ Ronda 2: aum × 6 (12)
5️⃣ Rondas 5–9: pb en cada punto (24)
8️⃣ Rellena con fibra antes de cerrar
9️⃣ Cierra con dis × 6 y remata`}
                </pre>
              </section>

              <section>
                <h3 className="mb-1.5 font-display text-sm font-semibold text-coral-dark">
                  Autocompletado inteligente (tipo IDE)
                </h3>
                <div className="rounded-xl bg-pastel-soft p-3 text-xs leading-relaxed text-charcoal">
                  Escribe en el editor de código y usa{' '}
                  <kbd className="rounded border border-pastel bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold">
                    Ctrl+Space
                  </kbd>{' '}
                  para abrir sugerencias contextuales (siguiente vuelta, puntos restantes, colores,{' '}
                  <code className="font-mono">Forma:</code> y <code className="font-mono">Conectar:</code>).
                  Navega con{' '}
                  <kbd className="rounded border border-pastel bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold">
                    ↑↓
                  </kbd>{' '}
                  y acepta con{' '}
                  <kbd className="rounded border border-pastel bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold">
                    Tab
                  </kbd>{' '}
                  (o clic).
                </div>
              </section>

              <section>
                <h3 className="mb-1.5 font-display text-sm font-semibold text-coral-dark">
                  Puntos y técnicas soportadas
                </h3>
                <div className="grid grid-cols-2 gap-1.5 text-xs">
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">am / MR</strong> — Anillo mágico
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">pb / sc</strong> — Punto bajo (X / V)
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">aum / inc</strong> — Aumento (1→2)
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">aum3 / w</strong> — Aumento triple (1→3)
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">dism / dis / dim / dec</strong> — Disminución (2→1)
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">dism3 / m</strong> — Disminución triple (3→1)
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">pma / mv</strong> — Medio punto alto
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">pa / vareta</strong> — Punto alto
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">dpa / tpa</strong> — Alto doble / triple
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">pd / sl st / cad</strong> — Deslizado / Cadena
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">bobble / pbo / piña</strong> — Palomita / bulto 3D
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">puff / garbanzo</strong> — Puff suave 3D
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">fp / bp</strong> — Relieve delantero / trasero
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">cangrejo</strong> — Borde en punto cangrejo
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">picot / ptpicot</strong> — Piquito decorativo (0→1)
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">abanico / concha</strong> — 5 pa en 1 pt (1→5)
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">saltar / sk</strong> — Saltar punto (1→0)
                  </div>
                  <div className="rounded-lg bg-pastel-soft px-2.5 py-1.5">
                    <strong className="font-mono">BLO / FLO / ambas</strong> — Hebras y quiebre
                  </div>
                </div>
                <p className="mt-1.5 text-[11px] text-charcoal/70">
                  También acepta rondas como <code className="rounded bg-pastel-soft px-1 font-mono">carr 4:</code>,
                  filas giradas (<code className="rounded bg-pastel-soft px-1 font-mono">1 cad, gire</code>) y aumentos
                  mixtos en el mismo punto como <code className="rounded bg-pastel-soft px-1 font-mono">[1pb, 1pbo]</code>.
                </p>
              </section>

              <section>
                <h3 className="mb-1.5 font-display text-sm font-semibold text-coral-dark">
                  Conexiones, orientación y forma 3D (Ensamble)
                </h3>
                <pre className="rounded-xl bg-pastel-soft p-3 font-mono text-xs leading-relaxed text-charcoal">
{`Sentido: horizontal     # abajo-arriba | arriba-abajo | horizontal
Forma: borde-aplanado   # normal | borde-aplanado | plana | filas | hoja | corona-floral | peluca | gafas | oval | parche | bufanda
Ojos: 10v-11v           # fija ubicación de ojos de seguridad
Nariz: 3v-4v, negro     # añade nariz de seguridad en esa vuelta
Conectar: CUERPO, arriba, incrustado, prof 78%
Conectar: CUERPO, frente-abajo, sentado, prof 20%
Conectar: CABEZA, lado-izq, cosido, altura 50%`}
                </pre>
                <p className="mt-1.5 text-[11px] text-charcoal/70">
                  Cambia el <strong>Tipo de hilo / fibra</strong> (Algodón, Chenille, Macramé, Acrílico) en el panel derecho
                  para actualizar la textura 3D, el grosor de aguja recomendado, la altura estimada y el costeo.
                </p>
              </section>

              <section>
                <h3 className="mb-1.5 font-display text-sm font-semibold text-coral-dark">
                  Cambios de color (tapestry) y hebra parcial
                </h3>
                <pre className="rounded-xl bg-pastel-soft p-3 font-mono text-xs leading-relaxed text-charcoal">
{`Color: negro
Cambio de color (amarillo)
5v: 6pb BLO, 6pb FLO (12)
6v: 16pb, Cambio de color (blanco), 16pb, Cambio de color (negro), 16pb (48)`}
                </pre>
              </section>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
