import { useState } from 'react';
import { Calculator, Check, Copy, Sparkles, Clock, ShoppingBag, SlidersHorizontal } from 'lucide-react';
import type {
  CostBreakdown,
  CostConfig,
  HookPresetId,
  ParsedPattern,
  PatternLevel,
  YarnFiberId,
} from '../types/amigurumi';
import {
  buildWhatsAppSummary,
  formatCOP,
  formatHours,
  HOOK_PRESETS,
  PATTERN_LEVELS,
  YARN_FIBERS,
} from '../engine/costEngine';

interface CostEnginePanelProps {
  pattern: ParsedPattern;
  config: CostConfig;
  breakdown: CostBreakdown;
  estimatedHeightCm: number;
  onConfigChange: <K extends keyof CostConfig>(key: K, value: CostConfig[K]) => void;
}

const FIBER_LIST: YarnFiberId[] = ['algodon', 'chenille', 'macrame', 'acrilico'];
const HOOK_LIST: HookPresetId[] = ['2.5mm', '3.0mm', '4.0mm'];
const LEVEL_LIST: PatternLevel[] = [1, 2, 3];

export function CostEnginePanel({
  pattern,
  config,
  breakdown,
  estimatedHeightCm,
  onConfigChange,
}: CostEnginePanelProps) {
  const [copied, setCopied] = useState(false);

  const handleCopyWhatsApp = async () => {
    const summary = buildWhatsAppSummary(pattern, breakdown, config, estimatedHeightCm);
    try {
      await navigator.clipboard.writeText(summary);
    } catch {
      const temp = document.createElement('textarea');
      temp.value = summary;
      temp.style.position = 'fixed';
      temp.style.opacity = '0';
      document.body.appendChild(temp);
      temp.select();
      document.execCommand('copy');
      document.body.removeChild(temp);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2600);
  };

  const activePreset = HOOK_PRESETS[config.hookPreset];
  const activeFiber = YARN_FIBERS[config.yarnFiber ?? 'algodon'] ?? YARN_FIBERS.algodon;

  return (
    <aside
      aria-label="Motor de consumo de lana y costeo AMIGUMINAT"
      className="flex flex-col overflow-hidden border-t border-pastel bg-cream lg:border-t-0 lg:border-l"
    >
      {/* Panel header */}
      <div className="flex items-center justify-between border-b border-pastel bg-pastel-soft/70 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Calculator className="h-4 w-4 text-coral-dark" />
          <h2 className="font-display text-sm font-bold text-charcoal">
            Consumo &amp; Costeo AMIGUMINAT
          </h2>
        </div>
        <span className="rounded-full bg-spark/45 px-2 py-0.5 text-[10px] font-extrabold text-charcoal">
          COP vivo
        </span>
      </div>

      {/* Scrollable body */}
      <div className="soft-scroll flex-1 space-y-3.5 overflow-y-auto p-3.5">
        {/* Yarn Fiber selector */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wide text-charcoal/60">
              Tipo de hilo / fibra
            </span>
            <span className="truncate pl-2 text-[10px] font-bold text-coral-dark">
              {activeFiber.description}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {FIBER_LIST.map((fiberId) => {
              const fiber = YARN_FIBERS[fiberId];
              const active = (config.yarnFiber ?? 'algodon') === fiberId;
              return (
                <button
                  key={fiberId}
                  id={`fiber-${fiberId}`}
                  type="button"
                  onClick={() => onConfigChange('yarnFiber', fiberId)}
                  className={`rounded-xl border px-1.5 py-1.5 text-center text-[11px] leading-tight transition ${
                    active
                      ? 'border-coral bg-coral text-white font-extrabold shadow-xs'
                      : 'border-pastel bg-pastel-soft/50 font-semibold text-charcoal/75 hover:border-coral/50'
                  }`}
                  title={fiber.description}
                >
                  {fiber.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Hook / Yarn thickness selector */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wide text-charcoal/60">
              Grosor / aguja
            </span>
            <span className="text-[10px] font-bold text-coral-dark">
              {(activePreset.gramsPerStitch * activeFiber.gramsMultiplier).toFixed(3)} g/pt · +
              {config.wastePercent}% merma
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {HOOK_LIST.map((presetId) => {
              const preset = HOOK_PRESETS[presetId];
              const active = config.hookPreset === presetId;
              return (
                <button
                  key={presetId}
                  id={`hook-${presetId}`}
                  type="button"
                  onClick={() => onConfigChange('hookPreset', presetId)}
                  className={`rounded-xl border px-2 py-1.5 text-center transition ${
                    active
                      ? 'border-coral bg-pastel font-extrabold text-charcoal shadow-xs'
                      : 'border-pastel bg-pastel-soft/50 font-semibold text-charcoal/70 hover:border-coral/50'
                  }`}
                >
                  <div className="text-[11px] leading-tight">{preset.label}</div>
                  <div className="mt-0.5 font-mono text-[10px] opacity-75">
                    {(preset.gramsPerStitch * activeFiber.gramsMultiplier).toFixed(3)} g
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick stats */}
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-2">
          <div className="rounded-xl border border-pastel bg-pastel-soft/60 px-2.5 py-1.5 text-center">
            <div className="text-[10px] font-bold uppercase text-charcoal/55">Puntos</div>
            <div id="metric-total-stitches" className="font-display text-sm font-bold text-charcoal">
              {breakdown.totalStitches.toLocaleString('es-CO')}
            </div>
          </div>
          <div className="rounded-xl border border-pastel bg-pastel-soft/60 px-2.5 py-1.5 text-center">
            <div className="text-[10px] font-bold uppercase text-charcoal/55">
              Lana (+{config.wastePercent}%)
            </div>
            <div id="metric-total-grams" className="font-display text-sm font-bold text-charcoal">
              {breakdown.totalGramsWithWaste.toFixed(1)} g
            </div>
          </div>
          <div className="rounded-xl border border-pastel bg-pastel-soft/60 px-2.5 py-1.5 text-center">
            <div className="text-[10px] font-bold uppercase text-charcoal/55">Altura est.</div>
            <div id="metric-height-cm" className="font-display text-sm font-bold text-coral-dark">
              {estimatedHeightCm > 0 ? `~${estimatedHeightCm.toFixed(1)} cm` : '—'}
            </div>
          </div>
          <div className="rounded-xl border border-pastel bg-pastel-soft/60 px-2.5 py-1.5 text-center">
            <div className="inline-flex items-center gap-0.5 text-[10px] font-bold uppercase text-charcoal/55">
              <Clock className="h-2.5 w-2.5" />
              Tiempo
            </div>
            <div id="metric-total-time" className="font-display text-sm font-bold text-charcoal">
              {formatHours(breakdown.totalHours)}
            </div>
          </div>
        </div>

        {/* AMIGUMINAT Prices */}
        <div className="space-y-2">
          <div className="rounded-2xl border border-coral/50 bg-gradient-to-br from-pastel via-pastel-soft to-spark/25 p-3 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wide text-coral-dark">
                <Sparkles className="h-3.5 w-3.5 text-spark-dark" />
                Precio Sugerido (+{config.marginPercent}%)
              </span>
              <span className="rounded-full bg-spark px-2 py-0.5 text-[10px] font-extrabold text-charcoal">
                Múltiplos $1.000
              </span>
            </div>
            <div
              id="price-suggested"
              className="mt-1 font-display text-2xl font-bold tracking-tight text-charcoal"
            >
              {formatCOP(breakdown.suggestedPrice)}
            </div>
            <div className="mt-1 flex items-center justify-between text-[11px] font-semibold text-charcoal/75">
              <span>Ganancia neta / hora</span>
              <strong id="metric-profit-hour" className="font-extrabold text-emerald-700">
                {formatCOP(breakdown.netProfitPerHour)}/h
              </strong>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-pastel bg-cream px-3 py-2">
              <div className="text-[10px] font-extrabold uppercase text-charcoal/55">
                Precio Piso
              </div>
              <div id="price-floor" className="font-display text-base font-bold text-charcoal">
                {formatCOP(breakdown.floorPrice)}
              </div>
              <div className="text-[10px] text-charcoal/55">Costo + mano de obra</div>
            </div>
            <div className="rounded-xl border border-pastel bg-cream px-3 py-2">
              <div className="text-[10px] font-extrabold uppercase text-charcoal/55">
                Precio Urgente (+20%)
              </div>
              <div id="price-urgent" className="font-display text-base font-bold text-coral-dark">
                {formatCOP(breakdown.urgentPrice)}
              </div>
              <div className="text-[10px] text-charcoal/55">Entrega prioritaria</div>
            </div>
          </div>
        </div>

        {/* Breakdown by yarn color */}
        <div className="rounded-2xl border border-pastel bg-pastel-soft/45 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-charcoal/70">
              <ShoppingBag className="h-3.5 w-3.5 text-coral-dark" />
              Desglose por color
            </span>
            <span className="text-[10px] font-bold text-charcoal/60">
              {breakdown.totalSkeinsToBuy} ovillo{breakdown.totalSkeinsToBuy === 1 ? '' : 's'} de 100 g
            </span>
          </div>

          <div id="color-breakdown-list" className="space-y-1.5">
            {breakdown.colors.length === 0 ? (
              <p className="text-xs text-charcoal/55">Agrega vueltas para calcular la lana.</p>
            ) : (
              breakdown.colors.map((c) => (
                <div
                  key={c.colorName}
                  className="flex items-center justify-between gap-2 rounded-xl bg-cream px-2.5 py-1.5 text-xs shadow-2xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-4 w-4 shrink-0 rounded-full border border-charcoal/15"
                      style={{ backgroundColor: c.colorHex }}
                    />
                    <div className="min-w-0">
                      <div className="truncate font-bold text-charcoal">{c.colorName}</div>
                      <div className="text-[10px] text-charcoal/55">
                        {c.stitches.toLocaleString('es-CO')} pts
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-xs font-bold text-charcoal">
                      {c.gramsWithWaste.toFixed(1)} g
                    </div>
                    <div className="text-[10px] font-semibold text-coral-dark">
                      {c.skeinsToBuy} ovillo{c.skeinsToBuy === 1 ? '' : 's'}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Editable AMIGUMINAT parameters */}
        <div className="rounded-2xl border border-pastel bg-cream p-3">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-charcoal/70">
            <SlidersHorizontal className="h-3.5 w-3.5 text-coral-dark" />
            Parámetros AMIGUMINAT
          </div>

          {/* Pattern level selector */}
          <div className="mb-2.5 grid grid-cols-3 gap-1.5">
            {LEVEL_LIST.map((lvl) => {
              const info = PATTERN_LEVELS[lvl];
              const active = config.patternLevel === lvl;
              return (
                <button
                  key={lvl}
                  id={`level-${lvl}`}
                  type="button"
                  onClick={() => onConfigChange('patternLevel', lvl)}
                  className={`rounded-lg border px-1.5 py-1 text-[11px] transition ${
                    active
                      ? 'border-spark-dark bg-spark/40 font-extrabold text-charcoal'
                      : 'border-pastel bg-pastel-soft/50 font-semibold text-charcoal/70 hover:bg-pastel-soft'
                  }`}
                >
                  {info.label} ×{info.factor.toFixed(2).replace(/\.00$/, '.0')}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <NumberField
              id="param-skein-price"
              label="Ovillo 100 g (COP)"
              value={config.skeinPriceCOP}
              step={500}
              onChange={(v) => onConfigChange('skeinPriceCOP', v)}
            />
            <NumberField
              id="param-hourly-rate"
              label="Tarifa hora (COP/h)"
              value={config.hourlyRateCOP}
              step={500}
              onChange={(v) => onConfigChange('hourlyRateCOP', v)}
            />
            <NumberField
              id="param-speed"
              label="Velocidad (pts/h)"
              value={config.stitchesPerHour}
              step={50}
              min={50}
              onChange={(v) => onConfigChange('stitchesPerHour', v)}
            />
            <NumberField
              id="param-assembly"
              label="Armado (min/pieza)"
              value={config.assemblyMinutesPerPiece}
              step={1}
              onChange={(v) => onConfigChange('assemblyMinutesPerPiece', v)}
            />
            <NumberField
              id="param-packaging"
              label="Empaque (COP)"
              value={config.packagingCOP}
              step={500}
              onChange={(v) => onConfigChange('packagingCOP', v)}
            />
            <NumberField
              id="param-extras"
              label="Insumos extra (COP)"
              value={config.extrasCOP}
              step={500}
              onChange={(v) => onConfigChange('extrasCOP', v)}
            />
            <NumberField
              id="param-margin"
              label="Margen (%)"
              value={config.marginPercent}
              step={5}
              onChange={(v) => onConfigChange('marginPercent', v)}
            />
            <NumberField
              id="param-waste"
              label="Merma lana (%)"
              value={config.wastePercent}
              step={1}
              onChange={(v) => onConfigChange('wastePercent', v)}
            />
          </div>
        </div>
      </div>

      {/* Footer CTA: WhatsApp export */}
      <div className="border-t border-pastel bg-pastel-soft/50 p-3">
        <button
          id="copy-whatsapp-btn"
          type="button"
          onClick={handleCopyWhatsApp}
          className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-extrabold shadow-sm transition active:scale-[0.98] ${
            copied
              ? 'bg-emerald-600 text-white'
              : 'bg-coral text-white hover:bg-coral-dark'
          }`}
        >
          {copied ? (
            <>
              <Check className="h-4 w-4" />
              <span>¡Copiado para WhatsApp!</span>
            </>
          ) : (
            <>
              <Copy className="h-4 w-4" />
              <span>Copiar resumen para WhatsApp</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
}

interface NumberFieldProps {
  id: string;
  label: string;
  value: number;
  step?: number;
  min?: number;
  onChange: (value: number) => void;
}

function NumberField({ id, label, value, step = 1, min = 0, onChange }: NumberFieldProps) {
  return (
    <label htmlFor={id} className="block">
      <span className="mb-0.5 block text-[10px] font-bold text-charcoal/65">{label}</span>
      <input
        id={id}
        type="number"
        min={min}
        step={step}
        value={value}
        onChange={(e) => {
          const next = Number(e.target.value);
          onChange(Number.isFinite(next) ? Math.max(min, next) : min);
        }}
        className="w-full rounded-lg border border-pastel bg-pastel-soft/45 px-2 py-1 font-mono text-xs font-bold text-charcoal outline-none transition focus:border-coral focus:bg-white"
      />
    </label>
  );
}
