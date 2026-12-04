import { useState, type ReactElement, type ReactNode } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Info } from 'lucide-react';
import { useExplain } from '../explainNav';

function MoreLink({ more }: { more?: string }) {
  const open = useExplain();
  if (!more) return null;
  return (
    <button type="button" onClick={() => open(more)} className="mt-2 block text-left text-[13px] font-medium text-primary underline cursor-pointer">
      Open Explanations
    </button>
  );
}

export function Tip({ text, more, children }: { text: string; more?: string; children: ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent className="max-w-[min(260px,calc(100vw-2rem))] text-left text-[13px] leading-relaxed" side="top">
        {text}
        <MoreLink more={more} />
      </TooltipContent>
    </Tooltip>
  );
}

export function Stat({
  label, value, sub, tone = 'default', tip, more,
}: { label: string; value: string; sub?: string; tone?: 'default' | 'good' | 'warm'; tip?: string; more?: string }) {
  const toneCls = tone === 'good' ? 'stat-good' : tone === 'warm' ? 'stat-warm' : '';
  return (
    <div className="hairline-card p-4 md:p-5 transition-transform duration-150 hover:-translate-y-0.5">
      <div className="flex items-start justify-between gap-2">
        <div className="font-mono text-[12.5px] uppercase tracking-wider text-muted-foreground">{label}</div>
        {tip && <Explainer text={tip} more={more} />}
      </div>
      <div className={`font-num mt-1.5 text-xl md:text-2xl font-semibold ${toneCls}`}>{value}</div>
      {sub && <div className="mt-1 text-sm text-muted-foreground leading-snug">{sub}</div>}
    </div>
  );
}

export function Explainer({ text, more, label = 'What does this mean?' }: { text: string; more?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          onClick={(event) => { event.preventDefault(); event.stopPropagation(); setOpen(true); }}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground/70 hover:text-primary transition-colors cursor-help"
        >
          <Info className="h-4 w-4" />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-[min(400px,calc(100vw-2rem))] whitespace-pre-line text-sm leading-relaxed" side="top">
        {text}
        <MoreLink more={more} />
      </TooltipContent>
    </Tooltip>
  );
}

export function Field({
  label, help, tip, more, children,
}: { label: string; help?: string; tip?: string; more?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center gap-1.5 text-[14px] font-medium text-foreground/90">
        {label}
        {tip && <Explainer text={tip} more={more} />}
      </span>
      {children}
      {help && <span className="mt-1 block text-[14px] leading-snug text-muted-foreground">{help}</span>}
    </label>
  );
}

export function Limit({ children }: { children: ReactNode }) {
  return (
    <p className="mt-2 rounded-md border border-gold/60 bg-[hsl(var(--gold-tint))] px-3 py-2 text-[15px] font-medium leading-snug text-[hsl(var(--espresso-soft))]">
      {children}
    </p>
  );
}

export function SectionTitle({ num, title, blurb }: { num: string; title: ReactNode; blurb?: string }) {
  return (
    <div className="mb-6">
      <div className="eyebrow mb-1"><span className="eyebrow-num">{num}</span></div>
      <h2 className="mt-3 text-2xl md:text-3xl font-semibold text-balance">{title}</h2>
      {blurb && <p className="mt-3 max-w-[68ch] text-[15px] text-muted-foreground">{blurb}</p>}
    </div>
  );
}


/** A number input that never makes the user guess: example placeholder, quick-pick amounts, and a why-line. */
export function GuidedNumber({
  label, value, onChange, placeholder, hint, chips, className = '',
}: {
  label: string;
  value?: number;
  onChange: (v: number | undefined) => void;
  placeholder?: string;
  hint?: string;
  chips?: Array<{ label: string; value: number }>;
  className?: string;
}) {
  return (
    <div className={className}>
      <span className="mb-1.5 block text-[14px] font-medium">{label}</span>
      <input
        type="number"
        min={0}
        step={1000}
        value={value ?? ''}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value === '' ? undefined : Math.max(0, +e.target.value))}
        className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm font-num"
      />
      {chips && chips.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={() => onChange(c.value)}
              className={`rounded-full border px-2.5 py-2 font-mono text-[12px] min-h-[36px] cursor-pointer ${
                value === c.value ? 'border-primary bg-accent text-accent-foreground' : 'border-input text-muted-foreground hover:border-primary/50'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}
      {hint && <p className="mt-1 text-[12.5px] leading-snug text-muted-foreground">{hint}</p>}
    </div>
  );
}


/** One-click preset amounts with an optional why-line, for fields that shouldn't require knowing customary numbers. */
export function Chips({ chips, value, onChange, hint }: {
  chips: Array<{ label: string; value: number }>;
  value?: number;
  onChange: (v: number) => void;
  hint?: string;
}) {
  return (
    <div>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {chips.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={() => onChange(c.value)}
            className={`rounded-full border px-2.5 py-2 font-mono text-[12px] min-h-[36px] cursor-pointer ${
              value === c.value ? 'border-primary bg-accent text-accent-foreground' : 'border-input text-muted-foreground hover:border-primary/50'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>
      {hint && <p className="mt-1 text-[12.5px] leading-snug text-muted-foreground">{hint}</p>}
    </div>
  );
}
