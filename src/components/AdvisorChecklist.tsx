import { fmt, fmtCompact, pct, type Inputs, type StackResult } from '../lib/calc';
import MissingChoices from './MissingChoices';

export default function AdvisorChecklist({ inputs, result }: { inputs: Inputs; result: StackResult }) {
  const nextAction = result.missing.length > 0
    ? `Choose: ${result.missing[0]}`
    : result.depletedYear
      ? `Review the shortfall around year ${result.depletedYear}: lower spending, change the mix, or let the invested amount grow longer.`
      : 'Review this plan with your attorney and certified public accountant before acting.';
  const allocation = `${pct(result.weights.a, 0)} bonds · ${pct(result.weights.b, 0)} insurance · ${pct(result.weights.c, 0)} stocks`;
  return (
    <section id="advisor-checklist" className="hairline-card scroll-mt-24 p-5" aria-labelledby="advisor-checklist-title">
      <h2 id="advisor-checklist-title" className="font-display text-xl font-semibold">Advisor checklist</h2>
      <p className="mt-1 text-sm text-muted-foreground">A concise review of your choices and the next action. It is not legal, tax, or investment advice.</p>
      <dl className="mt-4 space-y-3 text-sm">
        <div className="grid gap-1 sm:grid-cols-[10rem_1fr]"><dt className="font-medium">Required choices</dt><dd>{result.missing.length === 0 ? 'All required choices are selected.' : `Incomplete: ${result.missing.join(', ')}`}</dd></div>
        <div className="grid gap-1 sm:grid-cols-[10rem_1fr]"><dt className="font-medium">Investment mix</dt><dd>{result.weights.a + result.weights.b + result.weights.c > 0 ? allocation : 'Not selected'}</dd></div>
        <div className="grid gap-1 sm:grid-cols-[10rem_1fr]"><dt className="font-medium">Estimated cash</dt><dd>{result.capacity > 0 ? <span className="font-num">{fmt(result.capacity)}/yr · {fmtCompact(result.capacity / 12)}/mo</span> : 'Not complete'}</dd></div>
        <div className="grid gap-1 sm:grid-cols-[10rem_1fr]"><dt className="font-medium">Fees</dt><dd>{inputs.adminFeeMode === 'unset' ? 'Annual cost not selected' : inputs.adminFeeMode === 'none' ? 'Deliberately $0' : `${fmt(inputs.annualAdmin)}/yr`}{inputs.ppliEnabled === false ? ' · no life insurance' : inputs.ppliFeeMode === 'unset' ? ' · insurance charge not selected' : inputs.ppliFeeMode === 'none' ? ' · insurance deliberately $0' : ' · insurance charge selected'}</dd></div>
        <div className="grid gap-1 sm:grid-cols-[10rem_1fr]"><dt className="font-medium">Next action</dt><dd>{nextAction}</dd></div>
      </dl>
      <div className="mt-4"><MissingChoices result={result} /></div>
    </section>
  );
}
