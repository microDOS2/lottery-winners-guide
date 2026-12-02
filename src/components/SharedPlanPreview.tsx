import { computeStack, fmtCompact, type Assumptions, type Inputs } from '../lib/calc';

interface Props {
  inputs: Inputs;
  assumptions: Assumptions;
  onUse: () => void;
  onKeep: () => void;
}

export default function SharedPlanPreview({ inputs, assumptions, onUse, onKeep }: Props) {
  const result = computeStack(inputs, assumptions);
  const yearlyWithdrawal = result.plannedDrawY2 > 0 ? result.plannedDrawY2 : inputs.spend;
  const feeTotal = result.projection.reduce((sum, row) => sum + row.fees, 0);
  return (
    <section className="rounded-lg border border-primary/40 bg-accent p-5" aria-labelledby="shared-plan-preview-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="shared-plan-preview-title" className="font-display text-lg font-semibold">Shared plan preview</h3>
          <p className="mt-1 text-sm text-accent-foreground">Preview only. Nothing changes until you choose <strong>Use this shared plan</strong>. Your current plan is still here.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onUse} className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground cursor-pointer">Use this shared plan</button>
          <button type="button" onClick={onKeep} className="rounded-md border border-input bg-card px-4 py-2 text-sm font-medium cursor-pointer">Keep my current plan</button>
        </div>
      </div>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-5">
        <div><dt className="text-muted-foreground">Prize before tax</dt><dd className="font-num font-semibold">{fmtCompact(result.gross)}</dd></div>
        <div><dt className="text-muted-foreground">Yearly withdrawal</dt><dd className="font-num font-semibold">{fmtCompact(yearlyWithdrawal)}</dd></div>
        <div><dt className="text-muted-foreground">Estimated yearly cash</dt><dd className="font-num font-semibold">{fmtCompact(result.capacity)}</dd></div>
        <div><dt className="text-muted-foreground">Balance at year 30</dt><dd className="font-num font-semibold">{fmtCompact(result.stackEnd)}</dd></div>
        <div><dt className="text-muted-foreground">Fees over 30 years</dt><dd className="font-num font-semibold">{fmtCompact(feeTotal)}</dd></div>
      </dl>
      {result.missing.length > 0 && <p className="mt-3 text-[13px] text-accent-foreground">This shared plan also has incomplete choices: {result.missing.join(', ')}. Using it opens those choices for editing rather than treating them as complete.</p>}
    </section>
  );
}
