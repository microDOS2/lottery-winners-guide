import { useEffect, useMemo, useRef, useState } from 'react';
import { computeStack, drawForYear, fmt, fmtCompact, HORIZON, solveSpendForTarget, pct, type Assumptions, type Inputs, type StackResult } from '../lib/calc';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell, LabelList } from 'recharts';
import { Explainer } from '../components/widgets';
import { Copy, Redo2, Undo2 } from 'lucide-react';
import AmountControl from '../components/AmountControl';
import type { ControlMode } from '../lib/options';
import { composeWithdrawalPatterns, WITHDRAWAL_PATTERN_LABELS, type WithdrawalPatternId, type PatternResolution } from '../lib/withdrawalPatterns';

interface Props {
  inputs: Inputs;
  setInputs: (fn: (p: Inputs) => Inputs) => void;
  result: StackResult;
  asm: Assumptions;
  controlMode?: ControlMode;
}

type Overrides = Record<number, number>;
type Events = Record<number, string>;
interface Snapshot { overrides: Overrides; flatDraw: boolean; events: Events }
interface NamedPattern extends Snapshot {
  id: string;
  name: string;
  selectedPatterns?: WithdrawalPatternId[];
  resolution?: PatternResolution;
  rules?: Record<number, string>;
}
type RangeAction = 'set' | 'zero' | 'ramp' | 'percent-up' | 'percent-down' | 'dollars-up' | 'dollars-down' | 'cap' | 'clear';
type GoalType = 'preserve' | 'legacy' | 'spenddown' | 'delay';

const PATTERNS: Array<{ id: string; label: string; impact: string }> = [
  { id: 'flat', label: 'Same amount every year', impact: 'Keeps the same dollar withdrawal every year. Inflation reduces what each check can buy. This usually leaves more money invested than inflation-linked withdrawals.' },
  { id: 'inflated', label: 'Grow it with prices', impact: 'Starts with your target withdrawal and increases it each year using the observed CPI rate. The goal is to keep buying power steady, so later withdrawals are larger in dollars and may reduce compounding faster.' },
  { id: 'front', label: 'More early, less later', impact: 'Pays 1.5× your regular amount for the first 10 years, then 0.5× from year 11 onward. This moves more spending into the early years and generally reduces later compounding.' },
  { id: 'back', label: 'Less early, more later', impact: 'Pays 0.5× your regular amount for the first 10 years, then 1.5× from year 11 onward. This leaves more invested early, then increases spending later.' },
  { id: 'oneoff', label: 'One big year (year 5)', impact: 'Uses 4× your regular amount in year 5 and the normal amount otherwise. If that year already has a custom amount, you must choose Keep, Replace, or Add before applying the pattern.' },
  { id: 'skip5', label: 'Just grow for 5 years first', impact: 'Sets years 1–5 to $0, then resumes your regular amount. This leaves more invested for five years. A big withdrawal in year 5 conflicts with this choice.' },
];
const RANGE_ACTIONS: Array<{ id: RangeAction; label: string }> = [
  { id: 'set', label: 'Set exact amount' }, { id: 'zero', label: 'Set to $0' },
  { id: 'ramp', label: 'Ramp from A to B' }, { id: 'percent-up', label: 'Increase by %' },
  { id: 'percent-down', label: 'Decrease by %' }, { id: 'dollars-up', label: 'Add dollars' },
  { id: 'dollars-down', label: 'Subtract dollars' }, { id: 'cap', label: 'Cap at estimated yearly cash' },
  { id: 'clear', label: 'Clear custom edits' },
];
const EVENT_PRESETS = ['Home purchase', 'Sailboat', 'Business investment', 'Gift', 'Vehicle', 'Rental property', 'Other event'];
const snapshotOf = (inputs: Inputs): Snapshot => ({
  overrides: { ...(inputs.drawOverrides ?? {}) }, flatDraw: inputs.flatDraw, events: { ...(inputs.drawEvents ?? {}) },
});
const signed = (n: number) => `${n >= 0 ? '+' : '−'}${fmtCompact(Math.abs(n))}`;
const totalFees = (r: StackResult) => r.projection.reduce((s, row) => s + row.fees, 0);
const totalReinvested = (r: StackResult) => r.projection.reduce((s, row) => s + row.reinvested, 0);

function loadPatterns(): NamedPattern[] {
  try {
    const parsed = JSON.parse(localStorage.getItem('lotteryStack.drawPatterns') ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

export default function DrawSchedule({ inputs, setInputs, result, asm, controlMode = 'hybrid' }: Props) {
  const [history, setHistory] = useState<{ items: Snapshot[]; index: number }>(() => ({ items: [snapshotOf(inputs)], index: 0 }));
  const lastApplied = useRef(JSON.stringify(snapshotOf(inputs)));
  const lastEditKey = useRef<string | null>(null);
  const serialized = JSON.stringify(snapshotOf(inputs));
  const [baseline, setBaseline] = useState<Snapshot>(() => snapshotOf(inputs));
  const [rangeStart, setRangeStart] = useState(1);
  const [rangeEnd, setRangeEnd] = useState(HORIZON);
  const [rangeAction, setRangeAction] = useState<RangeAction>('set');
  const [amountA, setAmountA] = useState(0);
  const [amountB, setAmountB] = useState(0);
  const [percent, setPercent] = useState(0);
  const [eventYear, setEventYear] = useState(0);
  const [eventAmount, setEventAmount] = useState(0);
  const [eventLabel, setEventLabel] = useState('');
  const [eventMode, setEventMode] = useState<'replace' | 'add'>('replace');
  const [eventConfirmation, setEventConfirmation] = useState<string | null>(null);
  const [lastEventYear, setLastEventYear] = useState<number | null>(null);
  const [customEvent, setCustomEvent] = useState('');
  const [goalType, setGoalType] = useState<GoalType | null>(null);
  const [legacyAmount, setLegacyAmount] = useState(0);
  const [delayYears, setDelayYears] = useState(0);
  const [patterns, setPatterns] = useState<NamedPattern[]>(loadPatterns);
  const [patternName, setPatternName] = useState('');
  const [selectedPattern, setSelectedPattern] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedPatterns, setSelectedPatterns] = useState<WithdrawalPatternId[]>([]);
  const [baseChoice, setBaseChoice] = useState<PatternResolution['baseChoice']>('');
  const [splitYear, setSplitYear] = useState(0);
  const [oneoffYear, setOneoffYear] = useState(5);
  const [oneoffResolution, setOneoffResolution] = useState<PatternResolution['oneoffResolution']>('');
  const [oneoffOriginalAmount, setOneoffOriginalAmount] = useState<number | undefined>(undefined);
  const [customResolution, setCustomResolution] = useState<PatternResolution['customResolution']>('');
  const [customOriginalAmounts, setCustomOriginalAmounts] = useState<Record<number, number>>({});

  function clearCustomResolutions() {
    setOneoffResolution('');
    setOneoffOriginalAmount(undefined);
    setCustomResolution('');
    setCustomOriginalAmounts({});
  }

  useEffect(() => {
    if (serialized !== lastApplied.current) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      clearCustomResolutions();
      // Scenario loads and external edits replace the local history rather than mixing schedules.
      setHistory({ items: [snapshotOf(inputs)], index: 0 });
      setBaseline(snapshotOf(inputs));
      lastApplied.current = serialized;
      lastEditKey.current = null;
    }
  }, [serialized, inputs]);
  useEffect(() => {
    try { localStorage.setItem('lotteryStack.drawPatterns', JSON.stringify(patterns)); } catch { /* ignore */ }
  }, [patterns]);

  const commit = (next: Snapshot, editKey?: string) => {
    setEventConfirmation(null);
    const clean: Snapshot = {
      overrides: { ...next.overrides }, flatDraw: next.flatDraw, events: { ...next.events },
    };
    const coalesce = !!editKey && lastEditKey.current === editKey;
    lastApplied.current = JSON.stringify(clean);
    lastEditKey.current = editKey ?? null;
    setHistory((prev) => {
      const items = coalesce && prev.index === prev.items.length - 1
        ? [...prev.items.slice(0, -1), clean]
        : [...prev.items.slice(0, prev.index + 1), clean].slice(-50);
      return { items, index: items.length - 1 };
    });
    setInputs((p) => ({ ...p, drawOverrides: clean.overrides, flatDraw: clean.flatDraw, drawEvents: clean.events }));
  };
  const applyHistory = (index: number) => {
    const snap = history.items[index];
    if (!snap) return;
    clearCustomResolutions();
    lastApplied.current = JSON.stringify(snap);
    lastEditKey.current = null;
    setHistory((prev) => ({ ...prev, index }));
    setInputs((p) => ({ ...p, drawOverrides: { ...snap.overrides }, flatDraw: snap.flatDraw, drawEvents: { ...snap.events } }));
    setNotice(index < history.items.length - 1 ? 'Undid the last schedule edit.' : 'Restored the newer schedule.');
  };
  const currentDesired = (y: number) => Math.round(drawForYear(inputs, asm, y));
  const lo = Math.min(rangeStart, rangeEnd);
  const hi = Math.max(rangeStart, rangeEnd);
  const selectYear = (y: number, shift: boolean) => {
    if (shift) setRangeEnd(y);
    else { setRangeStart(y); setRangeEnd(y); }
  };

  const togglePattern = (id: WithdrawalPatternId) => {
    clearCustomResolutions();
    setSelectedPatterns((previous) => previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id]);
  };
  const composition = useMemo(
    () => composeWithdrawalPatterns(selectedPatterns, { baseChoice, splitYear, oneoffYear, oneoffResolution, oneoffOriginalAmount, customResolution, customOriginalAmounts }, inputs, asm),
    [selectedPatterns, baseChoice, splitYear, oneoffYear, oneoffResolution, oneoffOriginalAmount, customResolution, customOriginalAmounts, inputs, asm],
  );
  const draftResult = useMemo(() => composition.snapshot
    ? computeStack({ ...inputs, drawOverrides: composition.snapshot.overrides, flatDraw: composition.snapshot.flatDraw, drawEvents: composition.snapshot.events }, asm)
    : null, [composition, inputs, asm]);
  const amountCollision = composition.conflicts.find((conflict) => conflict.kind === 'collision');
  const customConflict = composition.conflicts.find((conflict) => conflict.kind === 'custom');
  const applyCombined = () => {
    if (!composition.snapshot) return;
    const next: Snapshot = {
      overrides: { ...composition.snapshot.overrides },
      flatDraw: composition.snapshot.flatDraw,
      events: { ...composition.snapshot.events },
    };
    commit(next);
    setBaseline(next);
    setNotice('The combined withdrawal pattern was applied. Your choices were not changed until you selected Apply combined schedule.');
  };

  const applyRange = () => {
    clearCustomResolutions();
    if (['set', 'ramp', 'dollars-up', 'dollars-down'].includes(rangeAction) && amountA <= 0) {
      setNotice('Enter the amount before applying it to the selected years.');
      return;
    }
    if (rangeAction === 'ramp' && amountB <= 0) {
      setNotice('Enter both the starting and ending amounts before applying the ramp.');
      return;
    }
    if (rangeAction.startsWith('percent') && percent <= 0) {
      setNotice('Enter a percentage before applying it to the selected years.');
      return;
    }
    const overrides = { ...inputs.drawOverrides };
    const events = { ...(inputs.drawEvents ?? {}) };
    for (let y = lo; y <= hi; y++) {
      const current = currentDesired(y);
      if (rangeAction === 'clear') { delete overrides[y]; delete events[y]; continue; }
      if (rangeAction === 'set') overrides[y] = Math.max(0, Math.round(amountA));
      if (rangeAction === 'zero') overrides[y] = 0;
      if (rangeAction === 'ramp') {
        const t = hi === lo ? 0 : (y - lo) / (hi - lo);
        overrides[y] = Math.max(0, Math.round(amountA + (amountB - amountA) * t));
      }
      if (rangeAction === 'percent-up') overrides[y] = Math.max(0, Math.round(current * (1 + percent / 100)));
      if (rangeAction === 'percent-down') overrides[y] = Math.max(0, Math.round(current * (1 - percent / 100)));
      if (rangeAction === 'dollars-up') overrides[y] = Math.max(0, Math.round(current + amountA));
      if (rangeAction === 'dollars-down') overrides[y] = Math.max(0, Math.round(current - amountA));
      if (rangeAction === 'cap') overrides[y] = Math.max(0, Math.round(Math.min(current, result.projection[y - 1]?.capacity ?? 0)));
    }
    commit({ overrides, flatDraw: inputs.flatDraw, events });
    setNotice(`${RANGE_ACTIONS.find((a) => a.id === rangeAction)?.label} applied to year${lo === hi ? ` ${lo}` : `s ${lo}–${hi}`}.`);
  };

  const setYear = (y: number, value: number | null) => {
    clearCustomResolutions();
    const overrides = { ...inputs.drawOverrides };
    if (value === null) delete overrides[y]; else overrides[y] = Math.max(0, Math.round(value));
    commit({ overrides, flatDraw: inputs.flatDraw, events: { ...(inputs.drawEvents ?? {}) } }, `year:${y}:amount`);
  };
  const setEvent = (y: number, label: string) => {
    clearCustomResolutions();
    const events = { ...(inputs.drawEvents ?? {}) };
    if (label.trim()) events[y] = label.trim(); else delete events[y];
    commit({ overrides: { ...inputs.drawOverrides }, flatDraw: inputs.flatDraw, events }, `year:${y}:event`);
  };
  const resetYear = (y: number) => {
    clearCustomResolutions();
    const overrides = { ...inputs.drawOverrides };
    const events = { ...(inputs.drawEvents ?? {}) };
    delete overrides[y]; delete events[y];
    commit({ overrides, flatDraw: inputs.flatDraw, events });
  };
  const addEvent = () => {
    clearCustomResolutions();
    if (eventYear < 1) { setNotice('Select the year for this event first.'); return; }
    if (eventAmount <= 0) { setNotice('Enter an amount greater than $0 for this event.'); return; }
    const label = eventLabel === 'Other event' ? customEvent.trim() : eventLabel;
    if (!label) { setNotice('Select an event type or enter a custom label so the withdrawal is understandable.'); return; }
    const regularInputs = { ...inputs, drawOverrides: Object.fromEntries(Object.entries(inputs.drawOverrides).filter(([year]) => Number(year) !== eventYear)) };
    const regularAmount = Math.round(drawForYear(regularInputs, asm, eventYear));
    const total = Math.round(regularAmount * (eventMode === 'add' ? 1 : 0) + eventAmount);
    const previousAmount = inputs.drawOverrides[eventYear];
    const overrides = { ...inputs.drawOverrides, [eventYear]: total };
    const events = { ...(inputs.drawEvents ?? {}), [eventYear]: label };
    commit({ overrides, flatDraw: inputs.flatDraw, events });
    setLastEventYear(eventYear);
    const replacementNote = previousAmount !== undefined ? ` Previous custom amount replaced: ${fmt(previousAmount)}.` : '';
    setEventConfirmation(eventMode === 'add'
      ? `${label} in year ${eventYear}: ${fmt(regularAmount)} regular withdrawal + ${fmt(eventAmount)} event = ${fmt(total)} scheduled withdrawal.${replacementNote}`
      : `${label} in year ${eventYear}: ${fmt(total)} scheduled withdrawal, replacing the regular ${fmt(regularAmount)} amount.${replacementNote}`);
  };
  const reviewLastEvent = () => {
    if (!lastEventYear) return;
    const row = document.querySelector<HTMLElement>(`[data-withdrawal-year="${lastEventYear}"]`);
    row?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    row?.querySelector<HTMLElement>('input')?.focus({ preventScroll: true });
  };

  const goalPreview = useMemo(() => {
    const overrides: Overrides = { ...inputs.drawOverrides };
    let solved: number | null = null;
    if (!goalType) return { overrides, solved, preview: computeStack(inputs, asm) };
    if (goalType === 'delay') {
      for (let y = 1; y < delayYears; y++) overrides[y] = 0;
    } else {
      const target = goalType === 'preserve' ? result.core : goalType === 'legacy' ? Math.max(0, legacyAmount) : 0;
      solved = solveSpendForTarget({ ...inputs, drawOverrides: {}, flatDraw: true, laterSpend: 0 }, asm, target);
      for (let y = 2; y <= HORIZON; y++) overrides[y] = solved;
    }
    const preview = computeStack({ ...inputs, drawOverrides: overrides }, asm);
    return { overrides, solved, preview };
  }, [goalType, delayYears, legacyAmount, inputs, asm, result.core]);

  const applyGoal = () => {
    clearCustomResolutions();
    if (!goalType) { setNotice('Select a goal before using the solver.'); return; }
    if (goalType === 'legacy' && legacyAmount <= 0) { setNotice('Enter the amount you want left before using the legacy solver.'); return; }
    if (goalType === 'delay' && delayYears < 2) { setNotice('Select the first withdrawal year before using the delayed-start solver.'); return; }
    commit({ overrides: goalPreview.overrides, flatDraw: goalType === 'delay' ? inputs.flatDraw : true, events: { ...(inputs.drawEvents ?? {}) } });
    setNotice(goalType === 'delay' ? `Withdrawals are $0 through year ${delayYears - 1}.` : `Applied a solved withdrawal of ${fmt(goalPreview.solved ?? 0)} per year from year 2 onward.`);
  };

  const saveNamed = (duplicate = false) => {
    const name = patternName.trim() || (duplicate ? 'Custom schedule copy' : '');
    if (!name) { setNotice('Type a name for this pattern first, or use Duplicate to make “Custom schedule copy”.'); return; }
    const item: NamedPattern = {
      id: `p${Date.now()}`,
      name,
      ...snapshotOf(inputs),
      selectedPatterns: [...selectedPatterns],
      resolution: { baseChoice, splitYear, oneoffYear, oneoffResolution, oneoffOriginalAmount, customResolution, customOriginalAmounts },
      rules: { ...composition.rules },
    };
    setPatterns((prev) => [...prev, item]);
    setSelectedPattern(item.id);
    setPatternName('');
    setNotice(`${name} saved as a reusable withdrawal pattern.`);
  };
  const applyNamed = (id: string) => {
    const pattern = patterns.find((p) => p.id === id);
    if (!pattern) return;
    const next = { overrides: { ...pattern.overrides }, flatDraw: pattern.flatDraw, events: { ...pattern.events } };
    setSelectedPatterns(pattern.selectedPatterns ?? []);
    setBaseChoice(pattern.resolution?.baseChoice ?? '');
    setSplitYear(pattern.resolution?.splitYear ?? 0);
    setOneoffYear(pattern.resolution?.oneoffYear ?? 5);
    setOneoffResolution(pattern.resolution?.oneoffResolution ?? '');
    setOneoffOriginalAmount(pattern.resolution?.oneoffOriginalAmount);
    setCustomResolution(pattern.resolution?.customResolution ?? '');
    setCustomOriginalAmounts(pattern.resolution?.customOriginalAmounts ?? {});
    commit(next);
    setBaseline(next);
    setSelectedPattern(id);
    setNotice(`${pattern.name} applied and set as the starting point for comparison.`);
  };
  const deleteNamed = (id: string) => {
    setPatterns((prev) => prev.filter((p) => p.id !== id));
    if (selectedPattern === id) setSelectedPattern('');
    setNotice('Named pattern deleted. The current schedule was not changed.');
  };
  const resetSchedule = () => {
    setSelectedPatterns([]);
    setBaseChoice('');
    setSplitYear(0);
    setOneoffYear(5);
    setOneoffResolution('');
    setOneoffOriginalAmount(undefined);
    setCustomResolution('');
    setCustomOriginalAmounts({});
    const next = { overrides: {}, flatDraw: inputs.flatDraw, events: {} };
    commit(next);
    setBaseline(next);
    setNotice('All custom years, event labels, selected patterns, and resolution choices were cleared.');
  };

  const previousResult = useMemo(
    () => computeStack({ ...inputs, drawOverrides: baseline.overrides, flatDraw: baseline.flatDraw, drawEvents: baseline.events }, asm),
    [inputs, baseline, asm],
  );
  const chartData = result.projection.map((row) => ({ year: row.year, draw: Math.round(row.cash), requested: currentDesired(row.year), capacity: Math.round(row.capacity) }));
  const hasCustom = selectedPatterns.length > 0 || Object.keys(inputs.drawOverrides).length > 0 || Object.keys(inputs.drawEvents ?? {}).length > 0;
  const activeOverrideEntries = Object.entries(inputs.drawOverrides).sort(([a], [b]) => Number(a) - Number(b));
  const activeEventEntries = Object.entries(inputs.drawEvents ?? {}).sort(([a], [b]) => Number(a) - Number(b));

  return (
    <section className="hairline-card p-5" aria-labelledby="draw-workbench-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="draw-workbench-title" className="font-display text-lg font-semibold">Custom withdrawal schedule <span className="ml-1 text-[12px] font-normal text-muted-foreground">workbench</span></h3>
          <p className="mt-1 max-w-[72ch] text-sm leading-relaxed text-muted-foreground">Start with a pattern, select a year or range, then apply an edit. The projection updates immediately. Undo, duplicate, or save the schedule as a named pattern.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" disabled={history.index <= 0} onClick={() => applyHistory(history.index - 1)} className="inline-flex items-center gap-1 rounded-md border border-input px-3 py-1.5 text-sm disabled:opacity-40 cursor-pointer" title="Undo last schedule edit"><Undo2 className="h-4 w-4" /> Undo</button>
          <button type="button" disabled={history.index >= history.items.length - 1} onClick={() => applyHistory(history.index + 1)} className="inline-flex items-center gap-1 rounded-md border border-input px-3 py-1.5 text-sm disabled:opacity-40 cursor-pointer" title="Redo schedule edit"><Redo2 className="h-4 w-4" /> Redo</button>
        </div>
      </div>

      <div className="mt-4 rounded-md border border-primary/30 bg-accent px-4 py-3" aria-label="Active schedule summary" data-testid="active-schedule-summary">
        <p className="text-sm font-semibold text-accent-foreground">Active schedule: {inputs.flatDraw ? 'Flat dollar withdrawals' : `Inflation-linked at ${pct(asm.inflation, 2)}`}</p>
        <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{inputs.flatDraw ? 'The regular amount stays the same in dollars until you apply a different schedule.' : 'Regular withdrawal amounts increase at this rate until you apply a different schedule.'}</p>
        <p className="mt-2 text-[13px] text-muted-foreground" data-testid="active-schedule-overrides"><strong>Saved custom amounts:</strong> {activeOverrideEntries.length > 0 ? activeOverrideEntries.map(([year, amount]) => `Y${year} ${fmtCompact(amount)}`).join(' · ') : 'None'}</p>
        {activeEventEntries.length > 0 && <p className="mt-1 text-[13px] text-muted-foreground" data-testid="active-schedule-events"><strong>Saved event labels:</strong> {activeEventEntries.map(([year, label]) => `Y${year} ${label}`).join(' · ')}</p>}
        <p className="mt-2 text-[13px] font-medium text-accent-foreground">Pattern buttons below are drafts. They do not change the active schedule until you select Apply combined schedule.</p>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {PATTERNS.map((p) => {
          const id = p.id as WithdrawalPatternId;
          const selected = selectedPatterns.includes(id);
          const impact = id === 'inflated' ? `${p.impact} The current observed CPI rate is ${pct(asm.inflation, 2)}.` : p.impact;
          return <div key={p.id} className="relative"><button type="button" aria-pressed={selected} onClick={() => togglePattern(id)} className={`h-full w-full rounded-lg border px-3 py-2.5 pr-11 text-left text-sm font-medium cursor-pointer ${selected ? 'border-primary bg-accent text-primary' : 'border-input bg-card hover:border-primary hover:text-primary'}`}>{p.label}{selected && <span className="ml-2 text-[11px] font-semibold">Draft selected</span>}</button><span className="absolute right-0 top-1/2 -translate-y-1/2"><Explainer text={impact} label={`Explain ${p.label}`} /></span></div>;
        })}
      </div>

      <div className="mt-4 rounded-md border border-input p-4" data-testid="withdrawal-pattern-composer">
        <h4 className="font-display text-base font-semibold">Combined pattern preview</h4>
        <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">Choose one or more patterns. This is a draft only—your active schedule does not change until you select Apply combined schedule.</p>
        {selectedPatterns.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No patterns selected yet. Compatible choices can be combined; contradictory choices will be explained here.</p> : <p className="mt-3 text-sm"><strong>Selected:</strong> {selectedPatterns.map((id) => WITHDRAWAL_PATTERN_LABELS[id]).join(' · ')}</p>}

        {composition.conflicts.map((conflict) => <div key={conflict.kind} role="alert" className="mt-3 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive"><strong>{conflict.kind === 'split' ? 'Needs year ranges' : conflict.kind === 'collision' ? 'Amount collision' : conflict.kind === 'custom' ? 'Custom withdrawals need a choice' : 'Contradiction'}:</strong> {conflict.message}</div>)}
        {composition.notes.map((note) => <p key={note} data-testid="label-only-collision-note" className="mt-3 rounded-md border border-input bg-accent p-3 text-sm text-accent-foreground">{note}</p>)}

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {selectedPatterns.includes('flat') && selectedPatterns.includes('inflated') && <label className="text-[13px] font-medium">Regular amount style<select aria-label="Base withdrawal style" value={baseChoice} onChange={(e) => setBaseChoice(e.target.value as PatternResolution['baseChoice'])} className="mt-1 w-full rounded-md border border-input bg-card px-2 py-1.5 text-sm font-normal"><option value="">Not selected</option><option value="flat">Same amount every year</option><option value="inflated">Grow it with prices</option></select></label>}
          {selectedPatterns.includes('front') && selectedPatterns.includes('back') && <label className="text-[13px] font-medium">Pattern split year<select aria-label="Pattern split year" value={splitYear} onChange={(e) => setSplitYear(+e.target.value)} className="mt-1 w-full rounded-md border border-input bg-card px-2 py-1.5 text-sm font-normal"><option value={0}>Not selected</option>{Array.from({ length: HORIZON - 1 }, (_, index) => index + 2).map((year) => <option key={year} value={year}>Year {year}</option>)}</select></label>}
          {customConflict && <label className="text-[13px] font-medium">Existing custom amounts<select aria-label="Existing custom amounts" value={customResolution} onChange={(e) => { setCustomResolution(e.target.value as PatternResolution['customResolution']); setCustomOriginalAmounts(Object.fromEntries((customConflict.years ?? []).map((year) => [year, inputs.drawOverrides[year]]))); }} className="mt-1 w-full rounded-md border border-input bg-card px-2 py-1.5 text-sm font-normal"><option value="">Not selected</option><option value="keep">Keep existing amounts</option><option value="replace">Use combined pattern amounts</option><option value="add">Add existing and pattern amounts</option></select></label>}
          {amountCollision && <label className="text-[13px] font-medium">Same-year amount choice<select aria-label="Same-year amount choice" value={oneoffResolution} onChange={(e) => { setOneoffResolution(e.target.value as PatternResolution['oneoffResolution']); setOneoffOriginalAmount(amountCollision.existingAmount); }} className="mt-1 w-full rounded-md border border-input bg-card px-2 py-1.5 text-sm font-normal"><option value="">Not selected</option><option value="keep">Keep existing amount of {fmt(amountCollision.existingAmount ?? 0)}</option><option value="replace">Use big-year amount of {fmt(amountCollision.bigYearAmount ?? 0)}</option><option value="add">Add them to {fmt((amountCollision.existingAmount ?? 0) + (amountCollision.bigYearAmount ?? 0))}</option></select></label>}
          {selectedPatterns.includes('oneoff') && <label className="text-[13px] font-medium">Big withdrawal year<select aria-label="One big year amount year" value={selectedPatterns.includes('skip5') && oneoffYear <= 5 ? 0 : oneoffYear} onChange={(e) => { setOneoffYear(+e.target.value); setOneoffResolution(''); setOneoffOriginalAmount(undefined); }} className="mt-1 w-full rounded-md border border-input bg-card px-2 py-1.5 text-sm font-normal"><option value={0}>Not selected</option>{Array.from({ length: HORIZON - (selectedPatterns.includes('skip5') ? 5 : 0) }, (_, index) => index + (selectedPatterns.includes('skip5') ? 6 : 1)).map((year) => <option key={year} value={year}>Year {year}</option>)}</select></label>}
        </div>

        {composition.snapshot && draftResult && <>
          <div className="mt-3 rounded-md bg-secondary px-3 py-2 text-sm" data-testid="combined-pattern-ready"><strong>Compatible:</strong> these patterns work together. Estimated yearly cash: <strong>{fmtCompact(draftResult.capacity)}</strong> · Ending balance: <strong>{fmtCompact(draftResult.stackEnd)}</strong>{draftResult.depletedYear ? ` · runs dry around year ${draftResult.depletedYear}` : ' · no shortfall in the model'}.</div>
          <details className="mt-3"><summary className="cursor-pointer text-sm font-medium text-primary">Review all 30 draft years</summary><div className="mt-2 max-h-80 overflow-auto rounded-md border border-input"><table className="w-full min-w-[560px] text-sm"><thead className="bg-secondary text-left text-[12px] text-muted-foreground"><tr><th className="px-3 py-2 font-medium">Year</th><th className="px-3 py-2 font-medium">Draft withdrawal</th><th className="px-3 py-2 font-medium">Controlling rule</th></tr></thead><tbody>{Array.from({ length: HORIZON }, (_, index) => index + 1).map((year) => <tr key={year} className="border-t border-border/60"><td className="px-3 py-2 font-num">Y{year}</td><td className="px-3 py-2 font-num">{year === 1 ? fmt(drawForYear({ ...inputs, drawOverrides: composition.snapshot!.overrides, flatDraw: composition.snapshot!.flatDraw }, asm, 1)) : fmt(composition.snapshot!.overrides[year] ?? 0)}</td><td className="px-3 py-2 text-muted-foreground">{year === 1 && !selectedPatterns.includes('skip5') && oneoffYear !== 1 ? 'Year 1 reserve (first-year spending + setup costs)' : (composition.rules[year] ?? 'Base yearly amount')}</td></tr>)}</tbody></table></div></details>
        </>}
        <button type="button" disabled={selectedPatterns.length === 0 || !composition.snapshot} onClick={applyCombined} className="mt-4 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-40 cursor-pointer">Apply combined schedule</button>
      </div>

      <div className="mt-5 rounded-md border border-input p-4">
        <h4 className="font-display text-base font-semibold">Range editor</h4>
        <p className="mt-1 text-[13px] text-muted-foreground">Years {lo}–{hi} selected. Click a chart year to select it; Shift-click another year to extend the range.</p>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-[13px] font-medium">Start year<input aria-label="Range start year" type="number" min={1} max={HORIZON} value={rangeStart} onChange={(e) => setRangeStart(Math.max(1, Math.min(HORIZON, +e.target.value || 1)))} className="mt-1 w-full rounded-md border border-input bg-card px-2 py-1.5 font-num" /></label>
          <label className="text-[13px] font-medium">End year<input aria-label="Range end year" type="number" min={1} max={HORIZON} value={rangeEnd} onChange={(e) => setRangeEnd(Math.max(1, Math.min(HORIZON, +e.target.value || HORIZON)))} className="mt-1 w-full rounded-md border border-input bg-card px-2 py-1.5 font-num" /></label>
          <label className="text-[13px] font-medium sm:col-span-2">Action<select aria-label="Range action" value={rangeAction} onChange={(e) => setRangeAction(e.target.value as RangeAction)} className="mt-1 w-full rounded-md border border-input bg-card px-2 py-1.5 text-sm font-normal">{RANGE_ACTIONS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select></label>
          {rangeAction !== 'zero' && rangeAction !== 'cap' && rangeAction !== 'clear' && <label className="text-[13px] font-medium">{rangeAction === 'ramp' ? 'Starting amount' : rangeAction.startsWith('percent') ? 'Percent change' : 'Amount'}<input aria-label="Range amount A" type="number" step={rangeAction.startsWith('percent') ? 1 : 10000} value={rangeAction.startsWith('percent') ? percent : amountA} onChange={(e) => rangeAction.startsWith('percent') ? setPercent(Math.max(0, +e.target.value || 0)) : setAmountA(Math.max(0, +e.target.value || 0))} className="mt-1 w-full rounded-md border border-input bg-card px-2 py-1.5 font-num" /></label>}
          {rangeAction === 'ramp' && <label className="text-[13px] font-medium">Ending amount<input aria-label="Range amount B" type="number" min={0} step={10000} value={amountB} onChange={(e) => setAmountB(Math.max(0, +e.target.value || 0))} className="mt-1 w-full rounded-md border border-input bg-card px-2 py-1.5 font-num" /></label>}
          <div className="flex items-end"><button type="button" onClick={applyRange} className="w-full rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground cursor-pointer">Apply to years {lo}–{hi}</button></div>
        </div>
      </div>

      <div className="mt-4 rounded-md border border-input p-4">
        <h4 className="font-display text-base font-semibold">Add a one-time life event</h4>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-[13px] font-medium">Year<select aria-label="Event year" value={eventYear} onChange={(e) => setEventYear(+e.target.value)} className="mt-1 w-full rounded-md border border-input bg-card px-2 py-1.5 text-sm font-normal"><option value={0}>Not selected</option>{Array.from({ length: HORIZON }, (_, i) => i + 1).map((y) => <option key={y} value={y}>Year {y}</option>)}</select></label>
          <AmountControl label="Event amount" value={eventAmount} onChange={setEventAmount} totalMoney={result.core} mode={controlMode} purpose="event" chips={[{ label: '$500K', value: 500000 }, { label: '$2.5M', value: 2500000 }, { label: '$10M', value: 10000000 }, { label: '$100M', value: 100000000 }]} />
          <label className="text-[13px] font-medium">Event<select aria-label="Event label" value={eventLabel} onChange={(e) => setEventLabel(e.target.value)} className="mt-1 w-full rounded-md border border-input bg-card px-2 py-1.5 text-sm font-normal"><option value="">Not selected</option>{EVENT_PRESETS.map((label) => <option key={label}>{label}</option>)}</select></label>
          <label className="text-[13px] font-medium sm:col-span-2">How the event affects the regular withdrawal<select aria-label="One-time event handling" value={eventMode} onChange={(e) => setEventMode(e.target.value as 'replace' | 'add')} className="mt-1 w-full rounded-md border border-input bg-card px-2 py-1.5 text-sm font-normal"><option value="replace">Replace the regular amount for that year</option><option value="add">Add the event to the regular amount</option></select><span className="mt-1 block text-[12px] font-normal text-muted-foreground">Replace prevents the regular amount from being counted twice. Add shows the regular amount + event amount explicitly.</span></label>
          {eventLabel === 'Other event' ? <label className="text-[13px] font-medium">Custom label<input aria-label="Custom event label" value={customEvent} onChange={(e) => setCustomEvent(e.target.value)} placeholder="e.g. Vineyard" className="mt-1 w-full rounded-md border border-input bg-card px-2 py-1.5 text-sm font-normal" /></label> : <div className="flex items-end"><button type="button" onClick={addEvent} className="w-full rounded-md border border-primary bg-primary/10 px-4 py-2 text-sm font-medium text-primary cursor-pointer">Add event</button></div>}
          {eventLabel === 'Other event' && <div className="flex items-end sm:col-span-2 lg:col-span-4"><button type="button" onClick={addEvent} className="rounded-md border border-primary bg-primary/10 px-4 py-2 text-sm font-medium text-primary cursor-pointer">Add event</button></div>}
        </div>
        {eventConfirmation && <div className="mt-3 rounded-md border border-primary/40 bg-accent px-3 py-2 text-sm text-accent-foreground" role="status" data-testid="event-confirmation"><p>{eventConfirmation}</p><button type="button" onClick={reviewLastEvent} className="mt-2 rounded-md border border-primary px-3 py-1.5 text-[12px] font-medium text-primary cursor-pointer">Review year {lastEventYear} in the schedule</button></div>}
      </div>

      <div className="mt-4 rounded-md border border-input p-4">
        <h4 className="font-display text-base font-semibold">Goal-based solver</h4>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-[13px] font-medium sm:col-span-2">Goal<select aria-label="Withdrawal goal" value={goalType ?? ''} onChange={(e) => setGoalType(e.target.value ? e.target.value as GoalType : null)} className="mt-1 w-full rounded-md border border-input bg-card px-2 py-1.5 text-sm font-normal"><option value="">Not selected</option><option value="preserve">Largest flat yearly amount while keeping the original investment</option><option value="legacy">Leave a chosen legacy</option><option value="spenddown">Use up the money by year 30</option><option value="delay">Grow first, then start withdrawals</option></select></label>
          {goalType === 'legacy' && <AmountControl label={`Legacy at year ${HORIZON}`} value={legacyAmount} onChange={setLegacyAmount} totalMoney={result.core} mode={controlMode} purpose="legacy" chips={[{ label: '$0', value: 0 }, { label: '$10M', value: 10000000 }, { label: '$50M', value: 50000000 }, { label: '$100M', value: 100000000 }]} />}
          {goalType === 'delay' && <label className="text-[13px] font-medium">First withdrawal year<select aria-label="First withdrawal year" value={delayYears} onChange={(e) => setDelayYears(+e.target.value)} className="mt-1 w-full rounded-md border border-input bg-card px-2 py-1.5 text-sm font-normal"><option value={0}>Not selected</option>{Array.from({ length: HORIZON - 1 }, (_, i) => i + 2).map((y) => <option key={y} value={y}>Year {y}</option>)}</select></label>}
        </div>
        <div className="mt-3 rounded-md bg-secondary px-3 py-2 text-sm leading-relaxed">
          {!goalType ? <span>Select a goal to preview a solved withdrawal schedule. No goal is applied for you.</span> : goalType === 'delay' ? <span>Preview: $0 through year {delayYears - 1}, then the starting withdrawal pattern. Ending balance: <strong>{fmtCompact(goalPreview.preview.stackEnd)}</strong>.</span> : <span>Preview: <strong>{fmt(goalPreview.solved ?? 0)}/yr</strong> from year 2 onward · ending balance <strong>{fmtCompact(goalPreview.preview.stackEnd)}</strong>{goalPreview.preview.depletedYear ? ` · runs dry around year ${goalPreview.preview.depletedYear}` : ' · no shortfall in the model'}.</span>}
        </div>
        <button type="button" disabled={!goalType} onClick={applyGoal} className="mt-3 rounded-md border border-primary bg-primary/10 px-4 py-2 text-sm font-medium text-primary disabled:opacity-40 cursor-pointer">Use this solved schedule</button>
      </div>

      <div className="mt-5">
        <ResponsiveContainer width="100%" height={210}>
          <BarChart data={chartData} margin={{ top: 4, right: 4, left: 4, bottom: 0 }}>
            <XAxis dataKey="year" tick={{ fontSize: 11, fill: 'hsl(33 9% 38%)' }} tickLine={false} axisLine={false} tickMargin={6} />
            <YAxis tickFormatter={(v: number) => fmtCompact(v)} tick={{ fontSize: 11, fill: 'hsl(33 9% 38%)' }} tickLine={false} axisLine={false} width={52} />
            <Tooltip
              contentStyle={{ backgroundColor: 'hsl(40 60% 99%)', border: '1px solid hsl(38 28% 86%)', borderRadius: 10, fontSize: 13 }}
              formatter={(v: number, name: string) => [fmtCompact(v), name === 'requested' ? 'Requested withdrawal' : name === 'draw' ? 'Actual cash to you' : 'Estimated yearly cash']}
              labelFormatter={(year) => `Year ${year}${inputs.drawEvents?.[year] ? ` · ${inputs.drawEvents[year]}` : ''}`}
            />
            <Bar dataKey="requested" onClick={(data, _index, event) => selectYear(data.year, event.shiftKey)} radius={[3, 3, 0, 0]} name="Requested withdrawal" minPointSize={4}>
              {chartData.map((d) => <Cell key={d.year} cursor="pointer" data-year={d.year} fill={d.requested > d.capacity ? '#C42121' : d.year >= lo && d.year <= hi ? '#E5604A' : '#C9C1B7'} />)}
              <LabelList content={({ x, y, width, index }: { x?: number | string; y?: number | string; width?: number | string; index?: number | string }) => {
                const d = chartData[Number(index) || 0];
                if (!d || d.requested <= d.capacity) return null;
                return <text x={Number(x) + Number(width) / 2} y={Number(y) - 3} textAnchor="middle" fontSize={13} fontWeight={700} fill="#A01818" aria-hidden={true}>!</text>;
              }} />
            </Bar>
            <Bar dataKey="capacity" fill="#4C7A3F" name="Estimated yearly cash" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted-foreground"><span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[#E5604A]" />Selected years</span><span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[#4C7A3F]" />Estimated yearly cash</span><span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[#C42121]" />Above yearly cash estimate</span></div>
      </div>

      <div className="mt-4 overflow-x-auto rounded-md border border-input">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="bg-secondary text-left text-[12px] text-muted-foreground"><tr><th className="px-3 py-2 font-medium">Year</th><th className="px-3 py-2 font-medium">Cash to you</th><th className="px-3 py-2 font-medium">Quick actions</th><th className="px-3 py-2 text-right font-medium">Yearly cash estimate</th><th className="px-3 py-2 text-right font-medium">Difference</th><th className="px-3 py-2 font-medium">Event label</th><th className="px-3 py-2 font-medium">Reset</th></tr></thead>
          <tbody>
            {chartData.map((d) => {
              const y = d.year;
              const override = inputs.drawOverrides[y];
              const event = inputs.drawEvents?.[y] ?? '';
              const difference = d.requested - d.capacity;
              return (
                <tr key={y} data-withdrawal-year={y} onClick={(e) => selectYear(y, e.shiftKey)} className={`cursor-pointer border-t border-border/60 ${y >= lo && y <= hi ? 'bg-accent/50' : ''}`}>
                  <td className="px-3 py-2 font-num">Y{y}</td>
                  <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}><input aria-label={`Withdrawal year ${y}`} type="number" min={0} step={10000} value={override ?? ''} placeholder={String(currentDesired(y))} onChange={(e) => setYear(y, e.target.value === '' ? null : Math.max(0, +e.target.value))} className={`w-32 rounded-md border px-2 py-1 font-num ${difference > 0 ? 'border-destructive/60 bg-destructive/5 text-destructive' : 'border-input bg-card'}`} /></td>
                  <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}><div className="flex gap-1"><button type="button" onClick={() => setYear(y, 0)} className="rounded border border-input px-2 py-1 text-[11px] cursor-pointer" title={`Set year ${y} to zero`}>0</button><button type="button" onClick={() => setYear(y, currentDesired(y) * 2)} className="rounded border border-input px-2 py-1 text-[11px] cursor-pointer" title={`Double year ${y}`}>2×</button><button type="button" onClick={() => setYear(y, Math.round(d.capacity))} className="rounded border border-input px-2 py-1 text-[11px] cursor-pointer" title={`Cap year ${y} at estimated yearly cash`}>Cap</button></div></td>
                  <td className="px-3 py-2 text-right font-num">{fmtCompact(d.capacity)}</td>
                  <td className={`px-3 py-2 text-right font-num ${difference > 0 ? 'text-destructive' : 'stat-good'}`}>{difference === 0 ? '—' : signed(difference)}</td>
                  <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}><input aria-label={`Event label year ${y}`} value={event} placeholder="Optional" onChange={(e) => setEvent(y, e.target.value)} className="w-32 rounded-md border border-input bg-card px-2 py-1 text-[12px]" /></td>
                  <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}><button type="button" onClick={() => resetYear(y)} className="rounded border border-input px-2 py-1 text-[11px] text-muted-foreground cursor-pointer">Reset</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <CompareStat label="Total withdrawn" before={previousResult.cumCash} after={result.cumCash} />
        <CompareStat label={`Left at year ${HORIZON}`} before={previousResult.stackEnd} after={result.stackEnd} />
        <CompareStat label="Fees + estimated tax cost" before={totalFees(previousResult)} after={totalFees(result)} higherIsGood={false} />
        <CompareStat label="Reinvested surplus" before={totalReinvested(previousResult)} after={totalReinvested(result)} />
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted-foreground">
        <span>Before: {previousResult.depletedYear ? `runs dry around year ${previousResult.depletedYear}` : 'no shortfall'} · After: {result.depletedYear ? `runs dry around year ${result.depletedYear}` : 'no shortfall'}</span>
        <button type="button" onClick={() => { setBaseline(snapshotOf(inputs)); setNotice('The current schedule is now the starting point for comparison.'); }} className="rounded-md border border-input px-3 py-1.5 text-[12px] cursor-pointer">Set current as comparison</button>
      </div>

      <div className="mt-4 rounded-md border border-input p-4">
        <h4 className="font-display text-base font-semibold">Named patterns and duplication</h4>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
          <input aria-label="Named withdrawal pattern" value={patternName} onChange={(e) => setPatternName(e.target.value)} placeholder="e.g. Sailboat in year 2" className="rounded-md border border-input bg-card px-3 py-2 text-sm" />
          <button type="button" onClick={() => saveNamed()} className="rounded-md border border-primary bg-primary/10 px-4 py-2 text-sm font-medium text-primary cursor-pointer">Save named pattern</button>
          <button type="button" onClick={() => saveNamed(true)} className="inline-flex items-center justify-center gap-1.5 rounded-md border border-input px-4 py-2 text-sm cursor-pointer"><Copy className="h-4 w-4" /> Duplicate current</button>
        </div>
        {patterns.length > 0 && <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center"><select aria-label="Saved withdrawal patterns" value={selectedPattern} onChange={(e) => setSelectedPattern(e.target.value)} className="rounded-md border border-input bg-card px-3 py-2 text-sm"><option value="">Choose a saved pattern</option>{patterns.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select><button type="button" disabled={!selectedPattern} onClick={() => applyNamed(selectedPattern)} className="rounded-md border border-primary bg-primary/10 px-3 py-2 text-sm text-primary disabled:opacity-40 cursor-pointer">Apply pattern</button><button type="button" disabled={!selectedPattern} onClick={() => deleteNamed(selectedPattern)} className="rounded-md border border-input px-3 py-2 text-sm text-muted-foreground disabled:opacity-40 cursor-pointer">Delete pattern</button></div>}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[70ch] text-[13px] leading-relaxed text-muted-foreground">Withdrew more than you spent? Review it before year-end with your certified public accountant (CPA) and trustee. Future interest can be taxable, and returning cash to a trust or policy is not always a simple deposit. See the First-Year Guide.</p>
        <button type="button" disabled={!hasCustom} onClick={resetSchedule} className="rounded-md border border-input px-3 py-1.5 text-xs text-muted-foreground hover:text-destructive disabled:opacity-40 cursor-pointer">Reset entire schedule</button>
      </div>
      {notice && <p role="status" className="mt-3 rounded-md bg-accent px-3 py-2 text-sm text-accent-foreground">{notice}</p>}
    </section>
  );
}

function CompareStat({ label, before, after, higherIsGood = true }: { label: string; before: number; after: number; higherIsGood?: boolean }) {
  const favorable = after === before || (higherIsGood ? after > before : after < before);
  return <div className="rounded-md bg-secondary p-3"><div className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">{label}</div><div className="mt-1 text-[12px] text-muted-foreground">Before {fmtCompact(before)}</div><div className="text-[13px] font-medium">After {fmtCompact(after)}</div><div className={`mt-0.5 text-[12px] ${after === before ? 'text-muted-foreground' : favorable ? 'stat-good' : 'stat-warm'}`}>{after === before ? 'No change' : signed(after - before)}</div></div>;
}
