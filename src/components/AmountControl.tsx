import { useMemo } from 'react';
import { Slider } from '@/components/ui/slider';
import { fmtCompact } from '../lib/calc';
import type { ControlMode } from '../lib/options';

type Purpose = 'prize' | 'spend' | 'purchase' | 'event' | 'legacy';

interface Chip { label: string; value: number }
interface Props {
  label: string;
  value: number;
  onChange: (value: number) => void;
  totalMoney: number;
  mode: ControlMode;
  purpose?: Purpose;
  chips?: Chip[];
  hint?: string;
  rate?: number;
}

const DEFAULT_CHIPS: Chip[] = [
  { label: '$1M', value: 1_000_000 },
  { label: '$10M', value: 10_000_000 },
  { label: '$50M', value: 50_000_000 },
  { label: '$100M', value: 100_000_000 },
  { label: '$500M', value: 500_000_000 },
  { label: '$1B', value: 1_000_000_000 },
];
const LOG_ANCHORS = [1_000, 10_000, 100_000, 1_000_000, 10_000_000, 100_000_000, 1_000_000_000];

function PurposeText({ purpose }: { purpose: Purpose }) {
  const text = {
    prize: 'What: the starting lottery cash. Why: it determines tax and the after-tax amount. Impact: changing it updates tax, invested amount, and every projection.',
    spend: 'What: cash you want to take each year. Why: it affects how long the money can last. Impact: a higher withdrawal means more cash now but less compounding and possibly an earlier shortfall.',
    purchase: 'What: cash reserved for a purchase. Why: it changes what remains invested. Impact: reserving now reduces the invested amount immediately; a later withdrawal changes only that year.',
    event: 'What: a one-time withdrawal. Why: it explains an unusual spending year. Impact: it changes that year’s withdrawal and may reduce every later balance.',
    legacy: 'What: the amount you want left at the end. Why: it balances spending now against money left behind. Impact: a lower target allows a larger yearly withdrawal; a higher target usually requires a smaller one.',
  } as const;
  return <p className="text-[12.5px] leading-relaxed text-muted-foreground">{text[purpose]}</p>;
}

export default function AmountControl({ label, value, onChange, totalMoney, mode, purpose = 'spend', chips = DEFAULT_CHIPS, hint, rate = 0.04 }: Props) {
  const max = Math.max(1, Math.round(totalMoney), Math.round(value));
  const step = Math.max(1, Math.round(max / 1000));
  const logMax = useMemo(() => Math.log10(max + 1), [max]);
  const requiredCore = value > 0 && rate > 0 ? value / rate : 0;

  const numericInput = (
    <input
      aria-label={label}
      type="number"
      inputMode="decimal"
      min={0}
      step={1000}
      value={value || ''}
      onChange={(e) => onChange(Math.max(0, +e.target.value || 0))}
      className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm font-num"
    />
  );
  const chipButtons = chips.length > 0 && (
    <div className="flex flex-wrap gap-1.5">
      {chips.map((chip) => <button key={chip.label} type="button" onClick={() => onChange(chip.value)} className={`rounded-full border px-2.5 py-1 text-[12px] cursor-pointer ${value === chip.value ? 'border-primary bg-accent font-medium' : 'border-input text-muted-foreground'}`}>{chip.label}</button>)}
    </div>
  );

  return (
    <div className="space-y-2" data-testid={`amount-${purpose}`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[14px] font-medium">{label}</span>
        {value > 0 && <span className="font-num text-sm text-muted-foreground">{fmtCompact(value)}</span>}
      </div>
      {mode === 'direct' || mode === 'presets' || mode === 'reverse' ? numericInput : null}
      {mode === 'hybrid' && (
        <>
          {numericInput}
          <Slider value={[Math.min(value, max)]} min={0} max={max} step={step} onValueChange={([v]) => onChange(Math.round(v))} aria-label={`${label} slider`} />
          <p className="text-[12px] text-muted-foreground">Maximum: {fmtCompact(max)}. Typing a larger amount expands it automatically.</p>
        </>
      )}
      {mode === 'log' && (
        <>
          {numericInput}
          <Slider value={[Math.log10(Math.min(value, max) + 1)]} min={0} max={logMax} step={0.01} onValueChange={([v]) => onChange(Math.round(Math.pow(10, v) - 1))} aria-label={`${label} magnitude slider`} />
          <div className="flex flex-wrap gap-1.5">
            {LOG_ANCHORS.filter((anchor) => anchor <= max).map((anchor) => <button key={anchor} type="button" onClick={() => onChange(anchor)} className="rounded-full border border-input px-2 py-0.5 text-[11px] text-muted-foreground cursor-pointer">{fmtCompact(anchor)}</button>)}
          </div>
          <p className="text-[12px] text-muted-foreground">Magnitude scale from $1K to {fmtCompact(max)}. Type any exact amount to expand it.</p>
        </>
      )}
      {mode === 'presets' && (
        <div className="flex flex-wrap gap-1.5">
          {[{ label: 'Flat', value: 500_000 }, { label: 'Front-loaded', value: 1_000_000 }, { label: 'Later-heavy', value: 250_000 }, { label: 'One big year', value: 2_500_000 }].map((preset) => (
            <button key={preset.label} type="button" onClick={() => onChange(preset.value)} className="rounded-full border border-input px-2.5 py-1 text-[12px] text-muted-foreground cursor-pointer">{preset.label}</button>
          ))}
        </div>
      )}
      {mode === 'reverse' && value > 0 && (
        <p className="rounded-md bg-secondary px-3 py-2 text-[13px] leading-relaxed">
          At the current modeled rate of {(rate * 100).toFixed(1)}%, this yearly amount would require about <strong>{fmtCompact(requiredCore)}</strong> invested. This is a planning estimate, not a guarantee.
        </p>
      )}
      {mode !== 'log' && chipButtons}
      {hint && <p className="text-[12.5px] leading-snug text-muted-foreground">{hint}</p>}
      <PurposeText purpose={purpose} />
    </div>
  );
}
