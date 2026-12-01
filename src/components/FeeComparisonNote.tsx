import { fmtCompact } from '../lib/calc';

export default function FeeComparisonNote({ actual, allowance, label }: { actual: number; allowance: number; label: string }) {
  if (actual <= 0 || allowance <= 0 || Math.abs(actual - allowance) < 0.01) return null;
  const difference = actual - allowance;
  const direction = difference > 0 ? 'higher' : 'lower';
  return (
    <p className="mt-3 rounded-md bg-secondary px-3 py-2 text-[13px] leading-relaxed text-muted-foreground">
      Your amount is <strong className="font-num">{fmtCompact(Math.abs(difference))} {direction}</strong> than the {label}. The projection uses your entered amount.
    </p>
  );
}
