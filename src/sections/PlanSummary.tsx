import {
  fmt, pct, drawForYear, computeStack, PPLI_QP_MIN, HORIZON,
  type Inputs, type Assumptions, type StackResult,
} from '../lib/calc';
import { stateByCode } from '../lib/taxdata';
import { GUIDE_STEPS, STRATEGIES } from '../lib/content';
import type { PlanSet } from '../lib/plans';
import type { ScenarioSlot } from './CalculatorView';
import AdvisorChecklist from '../components/AdvisorChecklist';
import '../print.css';

interface Props {
  inputs: Inputs;
  asm: Assumptions;
  result: StackResult;
  scenarios: (ScenarioSlot | null)[];
  /** Optional plan set from the quiz flow — when passed, its strategy mix and rationale are printed. */
  set?: PlanSet | null;
}

const FILING_LABEL: Record<Inputs['filing'], string> = {
  single: 'Single',
  mfj: 'Married filing jointly',
  '': 'Filing status not selected',
};

function residencyLabel(inp: Inputs): string {
  const st = stateByCode(inp.state);
  const tg = stateByCode(inp.target);
  switch (inp.residency) {
    case 'stay': return `Staying in ${st.name}`;
    case 'second': return `Second home in ${tg.name}`;
    case 'move': return `Moving to ${tg.name}`;
    case 'pr': return 'Puerto Rico (Act 60)';
    default: return 'No special residency plan';
  }
}

const strategyName = (id: string): string => STRATEGIES.find((s) => s.id === id)?.name ?? id;

/** A labelled row in a two-column summary table. */
function Row({ label, value, strong, sub }: { label: string; value: string; strong?: boolean; sub?: boolean }) {
  return (
    <tr className={sub ? 'text-muted-foreground' : ''}>
      <td className={`py-1.5 pr-4 ${strong ? 'font-semibold' : ''}`}>{label}</td>
      <td className={`py-1.5 text-right whitespace-nowrap font-num ${strong ? 'font-semibold' : ''}`}>{value}</td>
    </tr>
  );
}

export default function PlanSummary({ inputs: inp, asm, result: r, scenarios, set }: Props) {
  const st = stateByCode(inp.state);
  const today = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });

  const carved: Array<[string, number]> = [
    ['Debts paid off', r.debtPaid],
    ['Home set aside', r.housePaid],
    ['Business set aside', r.venturePaid],
    ['Rental property set aside', r.rentalPaid],
    ['Gifts set aside', r.giftPaid],
  ];

  const savedScenarios = scenarios
    .map((s, i) => ({ s, i }))
    .filter((x): x is { s: ScenarioSlot; i: number } => x.s !== null);
  const notedScenarios = savedScenarios.filter(({ s }) => Boolean(s.note?.trim()));
  const LETTERS = 'ABCDE';
  let customScenarioNames: Record<string, string> = {};
  try { customScenarioNames = JSON.parse(localStorage.getItem('lotteryStack.scenarioNames') ?? '{}'); } catch { /* use scenario slot names */ }
  const scenarioDisplayName = (s: ScenarioSlot, i: number) => {
    const letter = LETTERS[i];
    const defaultName = `Scenario ${letter}`;
    const customName = customScenarioNames[letter]?.trim() || s.name?.trim();
    return customName && customName !== defaultName ? `${defaultName} — ${customName}` : defaultName;
  };

  const mix = set?.mix ?? null;
  const chosenFallback = !mix && inp.chosen.length > 0 ? inp.chosen : null;
  const sleeveName = r.sleeveId ? strategyName(r.sleeveId) : null;

  const draw2 = drawForYear(inp, asm, 2);
  const drawEnd = drawForYear(inp, asm, HORIZON);
  const overrideYears = Object.keys(inp.drawOverrides).length;
  const insuranceMode = inp.ppliFeeMode ?? (inp.ppliFee > 0 ? 'fixed' : 'unset');
  const insuranceRate = inp.ppliFeeRate ?? 0;
  const insuranceDisclosure = r.ppli <= 0
    ? 'None (no insurance in the mix)'
    : insuranceMode === 'unset'
      ? 'Not selected — no insurance-charge scenario has been chosen'
      : insuranceMode === 'rate'
        ? `${pct(insuranceRate, 2)} of each year’s policy balance (about ${fmt(r.ppli * insuranceRate)} in year 1)`
        : insuranceMode === 'fixed'
          ? `${fmt(inp.ppliFee)} per year, adjusted for inflation`
          : 'Deliberately modeled at $0 (an active policy is not free)';
  const adminDisclosure = inp.adminFeeMode === 'unset'
    ? 'Not selected — no annual-cost scenario has been chosen'
    : inp.annualAdmin > 0
      ? `${fmt(inp.annualAdmin)} per year${inp.adminFeeMode === 'custom' ? ' (custom itemized estimate)' : inp.adminFeeMode && inp.adminFeeMode !== 'none' ? ` (${inp.adminFeeMode} planning scenario)` : ''}`
      : '$0 included deliberately — no annual administration costs modeled';

  const cashReady = r.missing.length === 0;
  const taxReady = Boolean(inp.basis && inp.filing && inp.state);
  const taxValue = (value: number) => taxReady ? fmt(value) : 'Not estimated';
  const planValue = (value: number | string) => cashReady ? value : 'Not complete';

  return (
    <div className="plan-summary mx-auto max-w-3xl px-4 py-8 text-foreground">
      {/* ---- Title block ---- */}
      <header className="ps-section border-b-2 border-foreground/70 pb-4">
        <h1 className="font-display text-3xl font-bold">Lottery Winners guide — Plan Summary</h1>
        <p className="mt-2 text-muted-foreground">
          Prepared {today} · {st.name} · {FILING_LABEL[inp.filing]} · {residencyLabel(inp)}
        </p>
        <p className="mt-1 text-muted-foreground">
          A printable summary of the plan you built, to hand to your attorney or certified public accountant (CPA).
        </p>
        {r.missing.length > 0 && <p className="mt-3 rounded-md bg-accent px-3 py-2 text-sm text-accent-foreground"><strong>Incomplete choices:</strong> {r.missing.join(', ')}. These items are not selected for you, so this is not a finished plan.</p>}
        <button
          type="button"
          onClick={() => window.print()}
          className="no-print mt-4 rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground hover:opacity-90 cursor-pointer"
        >
          Print this summary
        </button>
      </header>

      <AdvisorChecklist inputs={inp} result={r} />

      {/* ---- Prize waterfall ---- */}
      <section className="ps-section mt-8">
        <h2 className="font-display text-xl font-semibold">Where the prize goes</h2>
        <table className="ps-table mt-3 w-full text-base">
          <tbody>
            <Row label="Gross prize (before tax)" value={taxValue(r.gross)} />
            <Row label="Less: federal income tax" value={taxReady ? `−${fmt(r.fedTax)}` : 'Not estimated'} sub />
            <Row label={`Less: ${st.name} state tax`} value={taxReady ? `−${fmt(r.stateTax)}` : 'Not estimated'} sub />
            <Row label="Net after-tax cash" value={taxValue(r.net)} strong />
            {carved.filter(([, v]) => v > 0).map(([label, v]) => (
              <Row key={label} label={`Less: ${label.toLowerCase()}`} value={`−${fmt(v)}`} sub />
            ))}
            <Row label="Less: year-1 reserve (first-year spending + setup costs)" value={`−${fmt(r.yr1Reserve)}`} sub />
            <Row label="Invested amount" value={taxValue(r.core)} strong />
          </tbody>
        </table>
        {inp.basis === 'net' && (
          <p className="mt-2 text-muted-foreground">
            You typed an after-tax amount; the gross prize above is worked backward from it.
          </p>
        )}
      </section>

      {/* ---- Allocation ---- */}
      <section className="ps-section mt-8">
        <h2 className="font-display text-xl font-semibold">How the invested amount is allocated</h2>
        <table className="ps-table mt-3 w-full text-base">
          <thead>
            <tr className="text-left text-muted-foreground">
              <th className="py-1.5 pr-4 font-medium">Strategy</th>
              <th className="py-1.5 pr-4 text-right whitespace-nowrap font-medium">Amount</th>
              <th className="py-1.5 text-right whitespace-nowrap font-medium">Share of invested amount</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="py-1.5 pr-4">Bonds — municipal bonds (generally federally tax-free interest)</td>
              <td className="py-1.5 pr-4 text-right whitespace-nowrap font-num">{cashReady ? fmt(r.muni) : 'Not complete'}</td>
              <td className="py-1.5 text-right whitespace-nowrap font-num">{cashReady && r.core > 0 ? pct(r.muni / r.core) : 'Not complete'}</td>
            </tr>
            <tr>
              <td className="py-1.5 pr-4">Insurance — private placement life insurance (potential tax-deferred growth and tax-advantaged access when policy rules are met)</td>
              <td className="py-1.5 pr-4 text-right whitespace-nowrap font-num">{cashReady ? fmt(r.ppli) : 'Not complete'}</td>
              <td className="py-1.5 text-right whitespace-nowrap font-num">{cashReady && r.core > 0 ? pct(r.ppli / r.core) : 'Not complete'}</td>
            </tr>
            <tr>
              <td className="py-1.5 pr-4">Stocks — directly owned individual stocks (growth with tax-loss harvesting)</td>
              <td className="py-1.5 pr-4 text-right whitespace-nowrap font-num">{cashReady ? fmt(r.equity) : 'Not complete'}</td>
              <td className="py-1.5 text-right whitespace-nowrap font-num">{cashReady && r.core > 0 ? pct(r.equity / r.core) : 'Not complete'}</td>
            </tr>
            {r.sleeveAmount > 0 && sleeveName && (
              <tr>
                <td className="py-1.5 pr-4">Optional strategy — {sleeveName}</td>
                <td className="py-1.5 pr-4 text-right whitespace-nowrap font-num">{cashReady ? fmt(r.sleeveAmount) : 'Not complete'}</td>
                <td className="py-1.5 text-right whitespace-nowrap font-num">{cashReady && r.core > 0 ? pct(r.sleeveAmount / r.core) : 'Not complete'}</td>
              </tr>
            )}
          </tbody>
        </table>
        <p className="mt-3">
          Estimated yearly cash: <span className="font-num font-semibold">{cashReady ? `${fmt(r.capacity)} per year` : 'Not complete'}</span> — the estimated amount
          you can take out each year while keeping your original investment intact, under the current assumptions. It is not a required withdrawal or a guarantee.
        </p>
        {r.ppli > 0 && !r.qpOk && (
          <p className="mt-1 text-muted-foreground">
            Note: the insurance amount is below the {fmt(PPLI_QP_MIN)} minimum usually needed for this kind of policy.
          </p>
        )}
        {!r.sustainable && inp.spend > 0 && (
          <p className="mt-1 text-muted-foreground">
            Note: your yearly spending target of {fmt(inp.spend)} is above the {fmt(r.capacity)} estimated yearly cash, so the plan
            uses the original investment on these assumptions.
          </p>
        )}
      </section>

      {/* ---- Strategy mix ---- */}
      {(mix || chosenFallback) && (
        <section className="ps-section mt-8">
          <h2 className="font-display text-xl font-semibold">Strategy mix</h2>
          {mix ? (
            <>
              <p className="mt-2 text-muted-foreground">
                Selected: {mix.chosen.map(strategyName).join(' · ')}
              </p>
              <ul className="mt-3 list-disc space-y-2 pl-5">
                {mix.rationale.map((why, i) => <li key={i}>{why}</li>)}
              </ul>
            </>
          ) : (
            <ul className="mt-3 list-disc space-y-2 pl-5">
              {chosenFallback!.map((id) => {
                const strat = STRATEGIES.find((s) => s.id === id);
                return <li key={id}><span className="font-medium">{strategyName(id)}.</span> {strat?.oneLiner ?? ''}</li>;
              })}
            </ul>
          )}
        </section>
      )}

      {/* ---- Scenario comparison ---- */}
      {savedScenarios.length > 0 && (
        <section className="ps-section mt-8">
          <h2 className="font-display text-xl font-semibold">Saved scenarios compared</h2>
          <table className="ps-table mt-3 w-full text-base">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="py-1.5 pr-4 font-medium">Outcome</th>
                <th className="py-1.5 pr-4 text-right whitespace-nowrap font-medium">This plan</th>
                {savedScenarios.map(({ s, i }) => (
                  <th key={i} className="py-1.5 pr-4 text-right whitespace-nowrap font-medium">
                    {scenarioDisplayName(s, i)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="font-num">
              {([
                ['Net after-tax', (x: StackResult) => taxReady ? fmt(x.net) : 'Not estimated'],
                ['Invested amount', (x: StackResult) => planValue(fmt(x.core))],
                ['Yearly cash estimate', (x: StackResult) => planValue(fmt(x.capacity))],
                ['Balance at year 25', (x: StackResult) => planValue(fmt(x.projection[24]?.end ?? 0))],
                [`Balance at year ${HORIZON}`, (x: StackResult) => planValue(fmt(x.stackEnd))],
                ['Estimated advantage over taxable account', (x: StackResult) => planValue(fmt(x.advantage))],
              ] as const).map(([label, fn]) => (
                <tr key={label}>
                  <td className="py-1.5 pr-4 font-sans text-muted-foreground">{label}</td>
                  <td className="py-1.5 pr-4 text-right whitespace-nowrap">{fn(r)}</td>
                  {savedScenarios.map(({ s, i }) => {
                    const res = computeStack(s.inputs, asm);
                    return <td key={i} className="py-1.5 pr-4 text-right whitespace-nowrap">{fn(res)}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* ---- Scenario notes for the advisor handoff ---- */}
      {notedScenarios.length > 0 && (
        <section className="ps-section mt-8" aria-labelledby="scenario-notes-title">
          <h2 id="scenario-notes-title" className="font-display text-xl font-semibold">Scenario notes for your advisor</h2>
          <div className="mt-3 space-y-4">
            {notedScenarios.map(({ s, i }) => (
              <article key={i} className="rounded-md border border-border/60 p-4">
                <h3 className="font-medium">{scenarioDisplayName(s, i)}</h3>
                <p className="mt-1 whitespace-pre-wrap">{s.note}</p>
                <p className="mt-2 text-sm text-muted-foreground">Last edited: {s.updatedAt ? new Date(s.updatedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : 'Not dated'}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* ---- Withdrawal schedule ---- */}
      <section className="ps-section mt-8">
        <h2 className="font-display text-xl font-semibold">Withdrawal schedule</h2>
        <table className="ps-table mt-3 w-full text-base">
          <tbody>
            <Row
              label="Style"
              value={inp.flatDraw ? 'Flat — the same dollars every year' : `Inflation-linked — grows ${pct(asm.inflation)} a year`}
            />
            <Row label="Yearly amount (years 1–10)" value={fmt(inp.spend)} />
            {(inp.laterSpend || 0) > 0 && <Row label="Yearly amount (year 11 on)" value={fmt(inp.laterSpend)} />}
            <Row label="First planned withdrawal (year 2, after the year-1 reserve period)" value={fmt(draw2)} />
            {!inp.flatDraw && <Row label={`Withdrawal in year ${HORIZON} (after inflation growth)`} value={fmt(drawEnd)} />}
            {overrideYears > 0 && (
              <Row label="Custom overrides" value={`${overrideYears} year${overrideYears === 1 ? '' : 's'} set by hand`} />
            )}
            {Object.keys(inp.drawEvents ?? {}).length > 0 && (
              <Row label="Named withdrawal events" value={Object.entries(inp.drawEvents ?? {}).map(([year, label]) => `Y${year}: ${label}`).join(' · ')} />
            )}
          </tbody>
        </table>
        <p className="mt-2 text-muted-foreground">
          Year 1 is a reserve year: no withdrawals are taken from the investments, and bond interest is reinvested.
        </p>
      </section>

      {/* ---- Fee disclosure ---- */}
      <section className="ps-section mt-8">
        <h2 className="font-display text-xl font-semibold">Fee disclosure</h2>
        <table className="ps-table mt-3 w-full text-base">
          <tbody>
            <Row label="One-time legal and professional setup (year 1)" value={inp.setupCost > 0 ? fmt(inp.setupCost) : 'None typed'} />
            <Row
              label="Annual administration (trustee, certified public accountant (CPA), legal, and entities)"
              value={adminDisclosure}
            />
            <Row
              label="Insurance charge"
              value={insuranceDisclosure}
            />
          </tbody>
        </table>
        <p className="mt-2 text-muted-foreground">
          Fixed-dollar fees rise with the observed PCE inflation rate currently used in the model each year. Percentage-based insurance charges follow each year’s projected policy balance. All included fees are deducted from the investments and reduce what is left.
        </p>
      </section>

      {/* ---- First-year checklist ---- */}
      <section className="ps-section mt-8">
        <h2 className="font-display text-xl font-semibold">First-year checklist</h2>
        <ul className="ps-checklist mt-3 space-y-3">
          {GUIDE_STEPS.map((step, i) => (
            <li key={i} className="flex gap-3">
              <span className="ps-box mt-1 inline-block h-4 w-4 shrink-0 rounded-sm border-2 border-foreground/60" aria-hidden="true" />
              <div>
                <span className="font-medium">{step.title}</span>
                <span className="text-muted-foreground"> — {step.body}</span>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* ---- Assumptions ---- */}
      <section className="ps-section mt-8">
        <h2 className="font-display text-xl font-semibold">Assumptions used</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-muted-foreground">
          <li>Municipal bond yield: {pct(asm.muniYield)} (generally federally tax-free interest)</li>
          <li>Insurance growth: {pct(asm.ppliGrowth)} before charges; modeled policy yearly withdrawal: {pct(asm.ppliDraw)}</li>
          <li>Equity growth: {pct(asm.eqGrowth)}; modeled stock yearly withdrawal: {pct(asm.eqDraw)}; dividend yield: {pct(asm.divYield)}</li>
          <li>Long-term capital-gains rate plus net investment income tax (NIIT): {pct(asm.ltcgRate)}</li>
          <li>Observed PCE inflation: {pct(asm.inflation)} (spending target and typed fees grow at this observed rate)</li>
          <li>Federal brackets and the standard deduction are 2026 figures; the {st.name} top rate is {pct(st.rate)}.</li>
          <li>Projections run {HORIZON} years. They are model outputs, not forecasts.</li>
        </ul>
      </section>

      {/* ---- Not advice ---- */}
      <footer className="ps-section mt-8 border-t-2 border-foreground/70 pt-4 text-muted-foreground">
        <p>
          This summary is educational math, not legal, tax, or investment advice. It is a starting point for a
          conversation with a licensed attorney and certified public accountant (CPA) who can review your actual facts. Figures are estimates on the
          assumptions above and will differ from real-world results.
        </p>
        <p className="mt-2">Prepared {today} with the Lottery Winners guide planner.</p>
      </footer>
    </div>
  );
}
