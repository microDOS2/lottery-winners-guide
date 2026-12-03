import { useMemo, useState } from 'react';
import { computeStack, fmtCompact, HORIZON, type Assumptions, type Inputs } from '../lib/calc';
import { profileFromStartChoices, scoreAll } from '../lib/quiz';
import { SectionTitle } from '../components/widgets';
import { ScenarioLines } from '../components/CompareCharts';
import { useScenarioResults } from '../hooks/useScenarioResults';
import type { ScenarioEntry, ScenarioWithResult } from '../lib/scenarioTypes';
import { Crown, ArrowUpRight, Trash2 } from 'lucide-react';
import type { ScenarioSlot } from './CalculatorView';
import MissingChoices from '../components/MissingChoices';
import ScenarioNoteEditor from '../components/ScenarioNoteEditor';
import { encodeSharePayload } from '../lib/share';

interface Props {
  scenarios: (ScenarioSlot | null)[];
  asm: Assumptions;
  onUse: (i: number) => void;
  onDelete: (i: number) => void;
  onNoteChange: (i: number, note: string) => void;
}

const LETTERS = 'ABCDE';
const signed = (n: number) => n === 0 ? '—' : `${n > 0 ? '+' : '−'}${fmtCompact(Math.abs(n))}`;
const residencyLabel = (i: Inputs) => i.residency === 'pr' ? 'Puerto Rico' : i.residency === 'stay' ? 'Staying put' : i.residency === 'move' ? 'Moving state' : i.residency === 'second' ? 'Two homes' : 'No special plan';
const ppliFeeLabel = (i: Inputs) => i.ppliEnabled === false ? 'Off' : i.ppliFeeMode === 'rate' ? `${((i.ppliFeeRate ?? 0) * 100).toFixed(2)}%/yr` : i.ppliFeeMode === 'fixed' ? `${fmtCompact(i.ppliFee)}/yr` : 'Scenario not chosen';

const METRICS: Array<{ label: string; value: (r: ReturnType<typeof computeStack>) => number; lowerIsBetter?: boolean }> = [
  { label: 'After-tax pool', value: (r) => r.net },
  { label: 'Amount invested', value: (r) => r.core },
  { label: 'Yearly cash estimate', value: (r) => r.capacity },
  { label: 'Planned withdrawal, year 2', value: (r) => r.plannedDrawY2 },
  { label: 'Fees + tax cost over 30 years', value: (r) => r.projection.reduce((a, b) => a + b.fees, 0), lowerIsBetter: true },
  { label: 'Balance at year 10', value: (r) => r.projection[9]?.end ?? 0 },
  { label: 'Balance at year 30', value: (r) => r.stackEnd },
  { label: 'Edge over a taxable account', value: (r) => r.advantage },
  { label: 'Total withdrawn over 30 years', value: (r) => r.cumCash },
];

function inputDifferences(a: ScenarioWithResult, b: ScenarioWithResult): Array<[string, string, string]> {
  const rows: Array<[string, (s: ScenarioWithResult) => string]> = [
    ['Prize amount', (s) => fmtCompact(s.inputs.amount)],
    ['Spending target', (s) => fmtCompact(s.inputs.spend)],
    ['Withdrawal style', (s) => s.inputs.flatDraw ? 'Flat' : 'Grows with prices'],
    ['Residency', (s) => residencyLabel(s.inputs)],
    ['Income dial (0 = growth, 100 = income)', (s) => String(s.inputs.dial)],
    ['Bonds / insurance / stocks', (s) => `${Math.round(s.result.weights.a * 100)} / ${Math.round(s.result.weights.b * 100)} / ${Math.round(s.result.weights.c * 100)}`],
    ['Life insurance (PPLI)', (s) => s.inputs.ppliEnabled === false ? 'Off' : 'On'],
    ['Insurance charge', (s) => ppliFeeLabel(s.inputs)],
    ['Annual professional costs', (s) => fmtCompact(s.inputs.annualAdmin)],
    ['Setup cost', (s) => fmtCompact(s.inputs.setupCost)],
    ['Custom withdrawal years', (s) => String(Object.keys(s.inputs.drawOverrides ?? {}).length)],
    ['Named events', (s) => String(Object.keys(s.inputs.drawEvents ?? {}).length)],
  ];
  return rows.map(([label, fn]): [string, string, string] => [label, fn(a), fn(b)]).filter(([, av, bv]) => av !== bv);
}

function DeltaYearPanel({ scenarios, year, setYear }: { scenarios: ScenarioWithResult[]; year: number; setYear: (year: number) => void }) {
  const rows: Array<[string, (r: ReturnType<typeof computeStack>['projection'][number]) => number]> = [
    ['Cash to you', (row) => row.cash],
    ['Ending balance', (row) => row.end],
    ['Fees + tax cost', (row) => row.fees],
    ['Estimated yearly cash', (row) => row.capacity],
  ];
  return (
    <section className="hairline-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="font-display text-lg font-semibold">Per-year difference</h3><p className="mt-1 text-sm text-muted-foreground">Exact values for the selected year, with proposed-minus-starting-point differences.</p></div>
        <label className="text-[12px] font-medium text-muted-foreground">Year<select aria-label="Comparison year" value={year} onChange={(e) => setYear(+e.target.value)} className="ml-2 rounded-md border border-input bg-card px-2 py-1 text-sm font-normal">{Array.from({ length: HORIZON }, (_, i) => i + 1).map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
      </div>
      <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[640px] text-sm"><thead><tr className="text-left text-[12px] text-muted-foreground"><th className="py-2 pr-4 font-medium">Metric</th>{scenarios.map((s) => <th key={s.letter} className="py-2 pr-4 text-right font-medium">{s.letter}</th>)}{scenarios.length > 1 && <th className="py-2 pr-4 text-right font-medium">{scenarios[1].letter} − {scenarios[0].letter}</th>}</tr></thead><tbody>
        {rows.map(([label, fn]) => <tr key={label} className="border-t border-border/60"><td className="py-2 pr-4 text-muted-foreground">{label}</td>{scenarios.map((s) => <td key={s.letter} className="py-2 pr-4 text-right font-num">{fmtCompact(fn(s.result.projection[year - 1]))}</td>)}{scenarios.length > 1 && <td className="py-2 pr-4 text-right font-num">{signed(fn(scenarios[1].result.projection[year - 1]) - fn(scenarios[0].result.projection[year - 1]))}</td>}</tr>)}
      </tbody></table></div>
    </section>
  );
}

function MilestonePanel({ scenarios }: { scenarios: ScenarioWithResult[] }) {
  const events = scenarios.flatMap((s) => Object.entries(s.inputs.drawEvents ?? {}).map(([year, label]) => ({ year: Number(year), label, scenario: s.letter })).sort((a, b) => a.year - b.year));
  return (
    <section className="hairline-card p-5">
      <h3 className="font-display text-lg font-semibold">Named events on the timeline</h3>
      {events.length === 0 ? <p className="mt-1 text-sm text-muted-foreground">No named events in these scenarios. Add one in the withdrawal workbench to explain a large withdrawal year.</p> : <div className="mt-3 flex flex-wrap gap-2">{events.map((event, i) => <span key={`${event.scenario}-${event.year}-${i}`} className="rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-[13px] text-primary">Year {event.year} · {event.label} · Scenario {event.scenario}</span>)}</div>}
    </section>
  );
}

export default function CompareView({ scenarios, asm, onUse, onDelete, onNoteChange }: Props) {
  const saved = useMemo<ScenarioEntry[]>(
    () => scenarios.flatMap((s, i) => s ? [{ letter: LETTERS[i], inputs: s.inputs, assumptions: s.assumptions, index: i }] : []),
    [scenarios],
  );
  const [forecastMode, setForecastMode] = useState<'pessimistic' | 'base' | 'optimistic'>('base');
  const [assumptionSource, setAssumptionSource] = useState<'saved' | 'current'>('saved');
  const [third, setThird] = useState('');
  const [compareYear, setCompareYear] = useState(2);
  const [copied, setCopied] = useState(false);
  const scenarioAsm = useMemo<Assumptions>(() => {
    if (forecastMode === 'pessimistic') return { ...asm, eqGrowth: Math.max(0, asm.eqGrowth - 0.02), ppliGrowth: Math.max(0, asm.ppliGrowth - 0.02), muniYield: Math.max(0, asm.muniYield - 0.005), inflation: asm.inflation + 0.01 };
    if (forecastMode === 'optimistic') return { ...asm, eqGrowth: asm.eqGrowth + 0.02, ppliGrowth: asm.ppliGrowth + 0.02, muniYield: asm.muniYield + 0.005, inflation: Math.max(0, asm.inflation - 0.005) };
    return asm;
  }, [asm, forecastMode]);
  const savedForResults = useMemo(() => saved.map((scenario) => {
    if (assumptionSource === 'current') return { ...scenario, assumptions: scenarioAsm };
    const base = scenario.assumptions ?? scenarioAsm;
    if (forecastMode === 'pessimistic') return { ...scenario, assumptions: { ...base, eqGrowth: Math.max(0, base.eqGrowth - 0.02), ppliGrowth: Math.max(0, base.ppliGrowth - 0.02), muniYield: Math.max(0, base.muniYield - 0.005), inflation: base.inflation + 0.01 } };
    if (forecastMode === 'optimistic') return { ...scenario, assumptions: { ...base, eqGrowth: base.eqGrowth + 0.02, ppliGrowth: base.ppliGrowth + 0.02, muniYield: base.muniYield + 0.005, inflation: Math.max(0, base.inflation - 0.005) } };
    return { ...scenario, assumptions: base };
  }), [saved, scenarioAsm, forecastMode, assumptionSource]);
  const withResults = useScenarioResults(savedForResults, scenarioAsm);
  const fitScores = useMemo(() => {
    try {
      const choices = JSON.parse(localStorage.getItem('lotteryStack.startChoices') ?? 'null');
      if (!choices?.risk || !choices?.legacy) return null;
      const complete = withResults.filter((s) => s.result.missing.length === 0);
      if (complete.length === 0) return null;
      return scoreAll(complete.map((s) => ({ letter: s.letter, inputs: s.inputs, assumptions: s.assumptions })), profileFromStartChoices(choices), asm);
    } catch { return null; }
  }, [withResults, asm]);
  const bestFit = fitScores?.[0];
  const [names, setNames] = useState<Record<string, string>>(() => {
    try { return JSON.parse(localStorage.getItem('lotteryStack.scenarioNames') ?? '{}'); } catch { return {}; }
  });
  const [left, setLeft] = useState('A');
  const [right, setRight] = useState('B');
  const [showVisuals, setShowVisuals] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<number | null>(null);
  const rename = (letter: string, name: string) => {
    setNames((prev) => {
      const next = { ...prev, [letter]: name };
      try { localStorage.setItem('lotteryStack.scenarioNames', JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };
  const bestEnd = Math.max(0, ...withResults.map((s) => s.result.stackEnd));
  const bestLetter = withResults.find((s) => s.result.stackEnd === bestEnd)?.letter;
  const leftLetter = saved.some((s) => s.letter === left) ? left : saved[0]?.letter;
  const rightLetter = saved.some((s) => s.letter === right) ? right : saved[1]?.letter ?? leftLetter;
  const leftScenario = withResults.find((s) => s.letter === leftLetter);
  const rightScenario = withResults.find((s) => s.letter === rightLetter && s.letter !== leftLetter);
  const thirdScenario = withResults.find((s) => s.letter === third && s.letter !== leftLetter && s.letter !== rightLetter);
  const selectedResults = [leftScenario, rightScenario, thirdScenario].filter((s): s is ScenarioWithResult => !!s);
  const differences = leftScenario && rightScenario ? inputDifferences(leftScenario, rightScenario) : [];
  const deleteScenario = (index: number) => {
    const letter = LETTERS[index];
    setNames((previous) => {
      const next = { ...previous };
      delete next[letter];
      try { localStorage.setItem('lotteryStack.scenarioNames', JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
    onDelete(index);
  };
  const confirmDelete = () => {
    if (pendingDelete === null) return;
    deleteScenario(pendingDelete);
    setPendingDelete(null);
  };
  const shareProposed = async () => {
    const scenario = rightScenario ?? leftScenario;
    if (!scenario) return;
    const slot = scenarios[scenario.index ?? 0];
    const identity = {
      letter: scenario.letter,
      name: names[scenario.letter]?.trim() || slot?.name,
      note: slot?.note,
      updatedAt: slot?.updatedAt,
    };
    const url = `${location.origin}${location.pathname}#s=${encodeSharePayload({ v: 3, inputs: scenario.inputs, assumptions: assumptionSource === 'current' ? scenarioAsm : (scenario.assumptions ?? asm), scenario: identity })}`;
    try { await navigator.clipboard.writeText(url); } catch { /* clipboard blocked */ }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <SectionTitle num="03" title={<>Your setups, <span className="sig-italic">side by side</span></>} blurb={`Compare up to three plans on yearly cash, fees, year-10 and year-${HORIZON} outcomes, whether the money runs out, and exact input differences. Optional visuals use the same data.`} />

      {pendingDelete !== null && (
        <div role="alertdialog" aria-label={`Delete Scenario ${LETTERS[pendingDelete]}`} className="rounded-lg border border-destructive/40 bg-destructive/5 p-4">
          <h3 className="font-display text-base font-semibold text-destructive">Delete Scenario {LETTERS[pendingDelete]}?</h3>
          <p className="mt-1 text-sm text-muted-foreground">This removes the saved scenario and its custom name from this browser. It cannot be undone.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={confirmDelete} className="rounded-md bg-destructive px-3 py-2 text-sm font-semibold text-white cursor-pointer">Delete Scenario {LETTERS[pendingDelete]}</button>
            <button type="button" onClick={() => setPendingDelete(null)} className="rounded-md border border-input bg-card px-3 py-2 text-sm font-medium cursor-pointer">Cancel</button>
          </div>
        </div>
      )}
      {saved.length === 0 ? (
        <div className="hairline-card p-5">
          <h3 className="font-display text-lg font-semibold">No saved setups yet</h3>
          <p className="mt-1 text-sm text-muted-foreground">Save a setup in Fine-tune to start comparing. Save a second setup to see what changed and which outcomes are better for your choices.</p>
        </div>
      ) : (
        <>
          {bestFit && (
            <div className="rounded-lg border border-success/40 bg-[hsl(var(--success-tint))] p-4">
              <strong className="font-display text-lg">Scenario {bestFit.letter} fits your choices best</strong>
              <span className="ml-2 font-num text-sm stat-good">score {bestFit.score.total}/100</span>
              <p className="mt-1 text-sm text-muted-foreground">It scores highest on what you said matters most — {bestFit.score.parts.slice().sort((a, b) => b.weight - a.weight).slice(0, 2).map((p) => p.label.toLowerCase()).join(' and ')}.</p>
            </div>
          )}

          <div className="hairline-card space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-[12px] font-medium text-muted-foreground">Starting plan (dashed)
                <select aria-label="Starting plan scenario" value={leftLetter} onChange={(e) => setLeft(e.target.value)} className="ml-2 rounded-md border border-input bg-card px-3 py-2 text-sm font-normal text-foreground">{saved.map((s) => <option key={s.letter} value={s.letter}>{names[s.letter] || `Scenario ${s.letter}`}</option>)}</select>
              </label>
              <label className="text-[12px] font-medium text-muted-foreground">Proposed (solid)
                <select aria-label="Proposed scenario" value={rightLetter} onChange={(e) => setRight(e.target.value)} className="ml-2 rounded-md border border-input bg-card px-3 py-2 text-sm font-normal text-foreground">{saved.map((s) => <option key={s.letter} value={s.letter}>{names[s.letter] || `Scenario ${s.letter}`}</option>)}</select>
              </label>
              <label className="text-[12px] font-medium text-muted-foreground">Optional third
                <select aria-label="Optional third scenario" value={third} onChange={(e) => setThird(e.target.value)} className="ml-2 rounded-md border border-input bg-card px-3 py-2 text-sm font-normal text-foreground"><option value="">None</option>{saved.map((s) => <option key={s.letter} value={s.letter}>{names[s.letter] || `Scenario ${s.letter}`}</option>)}</select>
              </label>
              <button type="button" onClick={() => setShowVisuals((v) => !v)} aria-pressed={showVisuals} className={`rounded-md border px-3 py-1.5 text-sm cursor-pointer ${showVisuals ? 'border-primary bg-accent font-medium' : 'border-input text-muted-foreground'}`}>{showVisuals ? 'Hide visuals' : 'Show visuals'}</button>
              <button type="button" onClick={shareProposed} className="rounded-md border border-primary bg-primary/10 px-3 py-1.5 text-sm text-primary cursor-pointer">{copied ? 'Link copied' : 'Share proposed plan'}</button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
              <label className="text-[12px] font-medium text-muted-foreground">Assumption source
              <select aria-label="Assumption source" value={assumptionSource} onChange={(e) => setAssumptionSource(e.target.value as 'saved' | 'current')} className="ml-2 rounded-md border border-input bg-card px-2 py-1 text-[12px] font-normal text-foreground"><option value="saved">Saved scenario</option><option value="current">Current plan</option></select>
            </label>
            <span>Forecast assumptions:</span>
              {(['pessimistic', 'base', 'optimistic'] as const).map((mode) => <button key={mode} type="button" onClick={() => setForecastMode(mode)} aria-pressed={forecastMode === mode} className={`rounded-full border px-2.5 py-1 cursor-pointer ${forecastMode === mode ? 'border-primary bg-accent font-medium' : 'border-input'}`}>{mode === 'pessimistic' ? 'Pessimistic' : mode === 'base' ? 'Starting assumptions' : 'Optimistic'}</button>)}
            </div>
          </div>

          {leftScenario && <MissingChoices result={leftScenario.result} />}
          <div className="overflow-x-auto hairline-card p-5" data-testid="scenario-decision-table">
            <table className="w-full min-w-[880px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">What you’re comparing</th>
                  {selectedResults.map((s) => <th key={s.letter} className="py-2 pr-4 text-right font-medium"><span className="inline-flex items-center gap-1"><input value={names[s.letter] ?? ''} placeholder={s.letter} onChange={(e) => rename(s.letter, e.target.value)} className="w-16 rounded border border-transparent bg-transparent px-1 text-right font-num text-[13px] font-semibold hover:border-input focus:border-input" aria-label={`Name scenario ${s.letter}`} />{s.letter === bestLetter && <Crown className="h-3.5 w-3.5 text-success" aria-label={`Largest balance at year ${HORIZON}`} />}</span></th>)}
                  {rightScenario && <th className="py-2 pr-4 text-right font-medium">{rightScenario.letter} − {leftScenario!.letter}</th>}
                </tr>
              </thead>
              <tbody className="font-num text-[13px]">
                {METRICS.map((metric) => (
                  <tr key={metric.label} className="border-t border-border/60">
                    <td className="py-2 pr-4 font-sans text-muted-foreground">{metric.label}</td>
                    {selectedResults.map((s) => <td key={s.letter} className="py-2 pr-4 text-right">{fmtCompact(metric.value(s.result))}</td>)}
                    {rightScenario && <td className={`py-2 pr-4 text-right ${metric.lowerIsBetter ? (metric.value(rightScenario.result) <= metric.value(leftScenario!.result) ? 'stat-good' : 'stat-warm') : (metric.value(rightScenario.result) >= metric.value(leftScenario!.result) ? 'stat-good' : 'stat-warm')}`}>{signed(metric.value(rightScenario.result) - metric.value(leftScenario!.result))}</td>}
                  </tr>
                ))}
                <tr className="border-t border-border/60">
                  <td className="py-2 pr-4 font-sans text-muted-foreground">Ever runs dry?</td>
                  {selectedResults.map((s) => <td key={s.letter} className={`py-2 pr-4 text-right ${s.result.depletedYear ? 'text-destructive' : 'stat-good'}`}>{s.result.depletedYear ? `Year ${s.result.depletedYear}` : 'No'}</td>)}
                  {rightScenario && <td className="py-2 pr-4 text-right">{rightScenario.result.depletedYear === leftScenario!.result.depletedYear ? 'Same' : 'Changed'}</td>}
                </tr>
                {([
                  ['Spending target', (s: ScenarioWithResult) => fmtCompact(s.inputs.spend)],
                  ['Withdrawal style', (s: ScenarioWithResult) => s.inputs.flatDraw ? 'Flat' : 'Grows with prices'],
                  ['Residency', (s: ScenarioWithResult) => residencyLabel(s.inputs)],
                  ['Income dial (0 = growth, 100 = income)', (s: ScenarioWithResult) => String(s.inputs.dial)],
                  ['Split: bonds / insurance / stocks', (s: ScenarioWithResult) => `${Math.round(s.result.weights.a * 100)} / ${Math.round(s.result.weights.b * 100)} / ${Math.round(s.result.weights.c * 100)}`],
                ] as const).map(([label, fn]) => (
                  <tr key={label} className="border-t border-border/60"><td className="py-2 pr-4 font-sans text-muted-foreground">{label}</td>{selectedResults.map((s) => <td key={s.letter} className="py-2 pr-4 text-right">{fn(s)}</td>)}{rightScenario && <td className="py-2 pr-4 text-right">{fn(rightScenario) === fn(leftScenario!) ? 'Same' : 'Changed'}</td>}</tr>
                ))}
                <tr className="border-t border-border/60">
                  <td className="py-3 pr-4 font-sans text-muted-foreground">Actions</td>
                  {selectedResults.map((s) => (
                    <td key={s.letter} className="py-3 pr-4 text-right"><div className="inline-flex items-center gap-2"><button onClick={() => onUse(LETTERS.indexOf(s.letter))} className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground cursor-pointer">Use <ArrowUpRight className="h-3 w-3" /></button><button onClick={() => setPendingDelete(LETTERS.indexOf(s.letter))} title={`Delete scenario ${s.letter}`} className="rounded p-1 text-muted-foreground hover:text-destructive cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button></div></td>
                  ))}
                  {rightScenario && <td />}
                </tr>
              </tbody>
            </table>
          </div>

          {!rightScenario && <p className="text-sm text-muted-foreground">Choose a different second scenario to compare two plans side by side.</p>}

          {rightScenario && (
            <section aria-labelledby="input-differences-title" className="hairline-card p-5">
              <h3 id="input-differences-title" className="font-display text-lg font-semibold">What changed between {leftScenario!.letter} and {rightScenario.letter}?</h3>
              {differences.length === 0 ? <p className="mt-1 text-sm text-muted-foreground">No differences in the main plan settings.</p> : (
                <table className="mt-3 w-full text-sm"><thead><tr className="text-left text-[12px] text-muted-foreground"><th className="py-2 pr-4 font-medium">Input</th><th className="py-2 pr-4 text-right font-medium">{leftScenario!.letter}</th><th className="py-2 pr-4 text-right font-medium">{rightScenario.letter}</th></tr></thead><tbody>{differences.map(([label, av, bv]) => <tr key={label} className="border-t border-border/60"><td className="py-2 pr-4 text-muted-foreground">{label}</td><td className="py-2 pr-4 text-right font-num">{av}</td><td className="py-2 pr-4 text-right font-num">{bv}</td></tr>)}</tbody></table>
              )}
            </section>
          )}

          <DeltaYearPanel scenarios={selectedResults} year={compareYear} setYear={setCompareYear} />
          <div className="grid gap-3 md:grid-cols-2">
            {selectedResults.map((s) => <ScenarioNoteEditor key={s.letter} slot={scenarios[s.index ?? 0]!} onChange={(note) => onNoteChange(s.index ?? 0, note)} />)}
          </div>
          <MilestonePanel scenarios={selectedResults} />

          {showVisuals && <div className="hairline-card p-5" data-testid="scenario-trend"><h3 className="font-display text-lg font-semibold">{HORIZON}-year trend</h3><p className="mt-1 text-sm text-muted-foreground">The same scenarios as the decision table above. The starting plan is dashed; proposed scenarios are solid.</p><ScenarioLines scenarios={selectedResults} baselineLetter={leftLetter} /></div>}
        </>
      )}
    </div>
  );
}
