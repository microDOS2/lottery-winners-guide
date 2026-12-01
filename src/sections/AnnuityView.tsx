import { useMemo, useState } from 'react';
import { STATES } from '../lib/taxdata';
import { computeAnnuity, fmtCompact, pct } from '../lib/calc';
import type { Filing } from '../lib/taxdata';
import { AnnuityChart } from '../components/viz';
import Lazy3D from '../components/Lazy3D';
import { SectionTitle, Stat, Field, Tip, Chips } from '../components/widgets';

interface AnnuityForm {
  advertised: number;
  cash?: number;
  cashRatio: number;
  years: number;
  escalator: number;
  state: string;
  filing: Filing;
  investReturn: number;
}

export default function AnnuityView({ defaultState, filing, onNext, onUseCash }: { defaultState: string; filing: Filing;
  defaultAmount?: number; onNext?: (cash: number) => void; onUseCash?: (cash: number) => void }) {
  const [more, setMore] = useState(false);
  const [a, setA] = useState<AnnuityForm>({
    advertised: 0,
    cash: undefined,
    cashRatio: 0,
    years: 0,
    escalator: 0,
    state: defaultState,
    filing,
    investReturn: 0,
  });
  const r = useMemo(() => computeAnnuity(a), [a]);
  const lumpWins = r.winner === 'lump';
  const [view3D, setView3D] = useState(true);
  const hasCash = (a.cash ?? 0) > 0 || (a.advertised > 0 && a.cashRatio > 0);
  const hasAnnuity = a.advertised > 0;
  const cashModelComplete = Boolean(a.filing && a.state && a.investReturn > 0);
  const annuityModelComplete = cashModelComplete && a.years > 0;
  const canCompare = hasCash && hasAnnuity && annuityModelComplete && ((a.cash ?? 0) > 0 || a.cashRatio > 0);
  const missingModel = [
    !a.state ? 'claim state' : null,
    !a.filing ? 'filing status' : null,
    a.investReturn <= 0 ? 'annual earnings rate' : null,
    hasAnnuity && a.years <= 0 ? 'number of payments' : null,
    hasAnnuity && !hasCash ? 'cash-option percentage or direct cash amount' : null,
  ].filter(Boolean) as string[];

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <SectionTitle
        num="04"
        title={<>Annuity or <span className="sig-italic">lump sum</span></>}
        blurb="This is a comparison only. The cash amount is what you use. Add the annuity total if you want to see it next to 30 years of checks."
      />

      <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <div className="hairline-card h-fit space-y-4 p-5 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto">
          <Field label="Cash amount, before tax" tip="The check you could take now, before tax. Not the advertised jackpot." more="trade" help="The cash option on the lottery site. The check you could take now, before tax. Not the advertised jackpot.">
            <input type="number" className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm font-num" value={a.cash || ''} min={0} step={100000}
              onChange={(e) => setA({ ...a, cash: e.target.value === '' ? undefined : Math.max(0, +e.target.value) })} />
          </Field>
          <Field label="Annuity total" tip="Every annuity check added together. Leave blank if you only want the cash math." more="trade" help="All the checks added together. Usually 30 payments, each 5% larger than the last. Leave blank if you only want the cash math.">
            <input type="number" className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm font-num" value={a.advertised || ''} min={0} step={1000000}
              onChange={(e) => setA({ ...a, advertised: +e.target.value || 0 })} />
            <Chips chips={[{label:'$10M',value:10000000},{label:'$100M',value:100000000},{label:'$500M',value:500000000},{label:'$1B',value:1000000000}]} value={a.advertised} onChange={(v)=>setA({ ...a, advertised: v })} hint="The advertised jackpot, not the cash option. Powerball cash is usually ~45–50% of this." />
          </Field>
          <Field label="State where you'd claim" tip="The state that taxes the prize. A California lottery prize bought in California is not taxed by the state." more="move">
            <select className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm" value={a.state} onChange={(e) => setA({ ...a, state: e.target.value })}>
              {STATES.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
            </select>
          </Field>
          <Tip text="Opens the jackpot percentage and the earnings guess. You can ignore both if you typed the cash amount." more="trade">
          <button type="button" onClick={() => setMore((v) => !v)} className="text-left text-sm font-medium text-primary hover:underline cursor-pointer">
            {more ? 'Hide extra inputs' : 'More inputs'}
          </button>
          </Tip>
          {more && (
            <>
              <div>
                <label className="mb-1 block text-[14px] font-medium">Cash as a percent of the jackpot</label>
                <input type="number" min={0} max={100} step={1} value={Math.round(a.cashRatio * 100)} onChange={(e) => { const v = Math.min(100, Math.max(0, +e.target.value || 0)); setA({ ...a, cashRatio: v / 100, cash: Math.round(a.advertised * (v / 100)) }); }} className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm font-num" />
                <p className="mt-1 text-[15px] text-muted-foreground">0 to 100 because this is a share of the jackpot. 100 means the whole jackpot. There is no other stop. A cash option is often about 45 to 50. Typing the cash amount yourself replaces this.</p>
              </div>
              <div>
                <label className="mb-1 block text-[14px] font-medium">What the money earns, percent a year</label>
                <input type="number" min={0} step={0.25} value={+(a.investReturn * 100).toFixed(2) || ''} onChange={(e) => setA({ ...a, investReturn: Math.max(0, +e.target.value || 0) / 100 })} className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm font-num" />
                <p className="mt-1 text-[15px] text-muted-foreground">Enter your own modeling assumption. No return is selected for you.</p>
              </div>
              <div>
                <label className="mb-1 block text-[14px] font-medium">Number of annuity payments</label>
                <input type="number" min={0} step={1} value={a.years || ''} onChange={(e) => setA({ ...a, years: Math.max(0, Math.round(+e.target.value || 0)) })} className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm font-num" />
                <p className="mt-1 text-[15px] text-muted-foreground">For example, 30 payments. Leave blank until you choose the term.</p>
              </div>
              <div>
                <label className="mb-1 block text-[14px] font-medium">Annual payment increase, percent</label>
                <input type="number" min={0} step={0.25} value={+(a.escalator * 100).toFixed(2) || ''} onChange={(e) => setA({ ...a, escalator: Math.max(0, +e.target.value || 0) / 100 })} className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm font-num" />
                <p className="mt-1 text-[15px] text-muted-foreground">Use 0 for level payments. Enter the contract’s actual increase if you have it.</p>
              </div>
            </>
          )}
        </div>

        <div className="min-w-0 space-y-6">
          <div className={`rounded-lg border p-5 ${canCompare ? (lumpWins ? 'border-success/40 bg-[hsl(var(--success-tint))]' : 'border-gold/50 bg-[hsl(var(--gold-tint))]') : 'border-border'}`}>
            <div className="font-mono text-[12.5px] uppercase tracking-wider text-muted-foreground">{canCompare ? "The model's verdict" : hasCash ? 'Cash only' : 'Start here'}</div>
            <div className="font-display mt-1 text-2xl font-semibold">
              {!hasCash && 'Type the cash amount.'}
              {hasCash && !hasAnnuity && (cashModelComplete ? <>You keep <span className="sig-italic">{fmtCompact(r.lumpNet)}</span> after tax.</> : 'Tax not estimated')}
              {canCompare && (lumpWins ? 'Lump sum, by the math' : 'Annuity, by the math')}
              {canCompare && <> — <span className="sig-italic">{fmtCompact(r.diff)}</span> apart</>}
              {hasAnnuity && !canCompare && 'Comparison not complete'}
            </div>
            {missingModel.length > 0 && <p className="mt-2 rounded-md bg-accent px-3 py-2 text-[13px] text-accent-foreground">Select or enter: {missingModel.join(', ')}. No tax or investment assumption is made for you.</p>}
            <p className="mt-2 max-w-[70ch] text-[14px] leading-relaxed text-muted-foreground">
              {!hasCash && 'This is the cash option, before tax. It is not the advertised jackpot.'}
              {hasCash && !hasAnnuity && 'Add the annuity total if you want this compared with 30 years of checks. You do not need a percentage.'}
              {canCompare && lumpWins && 'Invested, the cash you take now ends up larger than the checks — and you keep control of the money.'}
              {canCompare && !lumpWins && 'The rising checks end up larger than the cash at this earnings guess. The cash still gives you control.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Lump: cash option" tip="The check you could take now, before tax. Not the advertised jackpot." more="trade" value={cashModelComplete ? fmtCompact(r.lumpGross) : 'Not estimated'} sub={cashModelComplete ? `${fmtCompact(r.lumpTaxes)} total tax` : 'select claim state and filing status'} />
            <Stat label="Lump: net invested" tip="What is left after tax if you take the cash. This is what would go into the plan." more="trade" value={cashModelComplete ? fmtCompact(r.lumpNet) : 'Not estimated'} sub={cashModelComplete ? 'day one, into the plan' : 'required choices are missing'} tone="good" />
            <Stat label="Annuity: first check" tip="The first of the 30 annual checks. Each one is larger than the last." more="trade" value={hasAnnuity && annuityModelComplete ? fmtCompact(r.firstPayment) : 'Not estimated'} sub={hasAnnuity && annuityModelComplete ? `rising ${pct(a.escalator, 0)}/yr for ${a.years} yrs` : 'enter payments and earnings rate'} />
            <Stat label="Annuity: total tax" tip="Tax on every annuity check added up, in today’s brackets. Later checks can be taxed more." more="assumptions" value={hasAnnuity && annuityModelComplete ? fmtCompact(r.annuityTaxes) : 'Not estimated'} sub={hasAnnuity && annuityModelComplete ? `on ${fmtCompact(r.totalPayments)} paid · 2026 brackets` : 'required choices are missing'} />
          </div>

          <div className="hairline-card p-5">
            <h3 className="font-display text-lg font-semibold">Value if you invest it all, year by year</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {canCompare ? <>Both paths reinvest everything at {pct(a.investReturn)}. Final: lump {fmtCompact(r.lumpEnd)} vs annuity {fmtCompact(r.annuityEnd)}. Each annuity check uses 2026 federal brackets. State tax is the top marginal rate on the payment above the federal standard deduction. In a graduated-bracket state that overstates tax on smaller checks.</> : 'Complete the required choices to see the year-by-year comparison.'}
            </p>
            <div className="mb-2 flex justify-end">
              <button onClick={() => setView3D(!view3D)} className="rounded-full bg-secondary px-3 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground cursor-pointer">
                {view3D ? '2D' : '3D'}
              </button>
            </div>
            {view3D ? (
              <Lazy3D scenarios={[
                { letter: 'Lump sum', color: '#E5604A', values: [r.lumpEnd] },
                { letter: 'Annuity', color: '#7B6556', values: [r.annuityEnd] },
              ]} />
            ) : (
              <AnnuityChart yearly={r.yearly} />
            )}
          {(!hasCash && !hasAnnuity) && (
            <p className="mt-3 text-sm text-muted-foreground">Type the cash amount. Add the annuity total only if you want the comparison.</p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {onUseCash && hasCash && (
              <Tip text="Copies this cash amount into the calculator as the prize, before tax, and opens the calculator." more="trade">
              <button type="button" onClick={() => onUseCash(a.cash ?? r.lumpGross)} className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground cursor-pointer">
                Use this cash in the calculator
              </button>
              </Tip>
            )}
            {onNext && (
              <Tip text="Opens the questions. It does not change the numbers you just typed.">
              <button type="button" onClick={() => onNext(r.lumpGross)} className="rounded-md border border-input px-4 py-2 text-sm font-semibold cursor-pointer">
                Back to Goals & Fit
              </button>
              </Tip>
            )}
          </div>
          </div>

          <div className="hairline-card p-5">
            <h4 className="font-display font-semibold">If someone offers to buy your annuity payments</h4>
            <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
              Structured-settlement buyers will offer cash now for your future checks — at a discount. It is only worth considering if you need liquidity urgently, the discount is small, and you trust the payer's credit. Usually the better move is keeping the checks and using the trust plan for tax-free income instead.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="hairline-card p-5">
              <h4 className="font-display font-semibold stat-good">Lump sum — the case for</h4>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[14px] text-muted-foreground">
                <li>Funds the entire four-entity plan immediately — private placement life insurance (PPLI), municipal bonds, stocks, and the limited liability company (LLC)</li>
                <li>One tax event on the lump sum; future taxes depend on the investments and structure</li>
                <li>Step-up in basis at death. The annuity's remaining payments continue to your estate — the real issue is estate-tax liquidity on their present value, not losing the payments.</li>
                <li>Protection against a state changing the rules later</li>
              </ul>
            </div>
            <div className="hairline-card p-5">
              <h4 className="font-display font-semibold stat-warm">Annuity — the case for</h4>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[14px] text-muted-foreground">
                <li>30 years of rising checks limits how much you can overspend</li>
                <li>The full advertised amount actually gets paid — no cash-option reduction</li>
                <li>Each year's tax bill is smaller and partially offset by lower brackets</li>
                <li>Mistakes in year one don't touch years two through thirty</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
