import { fmtCompact, HORIZON, type Inputs, type StackResult } from '../lib/calc';
import type { ScenarioSlot } from '../sections/CalculatorView';

export function WorkspaceNav({ workspace, setWorkspace }: { workspace: 'plan' | 'schedule' | 'compare'; setWorkspace: (value: 'plan' | 'schedule' | 'compare') => void }) {
  const items = [
    ['plan', 'Plan'],
    ['schedule', `${HORIZON}-year schedule`],
    ['compare', 'Compare'],
  ] as const;
  return (
    <div className="flex flex-wrap gap-2" aria-label="Workspaces">
      {items.map(([id, label]) => <button key={id} type="button" onClick={() => setWorkspace(id)} aria-pressed={workspace === id} className={`rounded-full border px-4 py-2 text-sm cursor-pointer ${workspace === id ? 'border-primary bg-accent font-medium' : 'border-input text-muted-foreground'}`}>{label}</button>)}
    </div>
  );
}

export function GoalFirstPanel({ inp, r, setInputs }: { inp: Inputs; r: StackResult; setInputs: (fn: (p: Inputs) => Inputs) => void }) {
  const gap = r.capacity - inp.spend;
  return (
    <div className="hairline-card p-5">
      <h3 className="font-display text-lg font-semibold">Have, want, and the gap</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <div><div className="text-[12px] uppercase tracking-wider text-muted-foreground">You have</div><div className="font-num text-xl font-semibold">{fmtCompact(r.core)}</div><p className="text-[12px] text-muted-foreground">invested after tax and reserves</p></div>
        <div><div className="text-[12px] uppercase tracking-wider text-muted-foreground">You want</div><div className="font-num text-xl font-semibold">{fmtCompact(inp.spend)}/yr</div><p className="text-[12px] text-muted-foreground">planned yearly spending</p></div>
        <div><div className="text-[12px] uppercase tracking-wider text-muted-foreground">The gap</div><div className={`font-num text-xl font-semibold ${gap >= 0 ? 'stat-good' : 'stat-warm'}`}>{fmtCompact(Math.abs(gap))}/yr</div><p className="text-[12px] text-muted-foreground">{gap >= 0 ? 'estimated room above your withdrawal' : 'estimated shortfall above yearly cash'}</p></div>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">Try one change at a time so you can see exactly what caused the outcome to move.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => setInputs((p) => ({ ...p, spend: Math.round(p.spend * 0.9) }))} className="rounded-md border border-input px-3 py-1.5 text-sm cursor-pointer">Spend 10% less</button>
        <button type="button" onClick={() => setInputs((p) => ({ ...p, dial: Math.min(100, p.dial + 10) }))} className="rounded-md border border-input px-3 py-1.5 text-sm cursor-pointer">Increase income allocation</button>
        <button type="button" onClick={() => setInputs((p) => ({ ...p, dial: Math.max(0, p.dial - 10) }))} className="rounded-md border border-input px-3 py-1.5 text-sm cursor-pointer">Increase growth allocation</button>
        <button type="button" onClick={() => setInputs((p) => ({ ...p, spend: Math.round(r.capacity) }))} className="rounded-md border border-primary bg-primary/10 px-3 py-1.5 text-sm text-primary cursor-pointer">Use yearly cash estimate</button>
      </div>
    </div>
  );
}

export function TimelineEventsPanel({ events, onSelectYear }: { events: Record<number, string>; onSelectYear: (year: number) => void }) {
  const years = Object.keys(events).map(Number).sort((a, b) => a - b);
  return (
    <div className="hairline-card p-5">
      <h3 className="font-display text-lg font-semibold">Timeline of your money events</h3>
      <p className="mt-1 text-sm text-muted-foreground">Select an event to jump to that year in the schedule. Each event has a name and a dollar consequence, not just a spike.</p>
      {years.length === 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">{[1, 5, 10, 20, 30].map((year) => <button key={year} type="button" onClick={() => onSelectYear(year)} className="rounded-full border border-input px-3 py-1 text-sm cursor-pointer">Year {year}</button>)}</div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {years.map((year) => <button key={year} type="button" onClick={() => onSelectYear(year)} className="rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-sm text-primary cursor-pointer">Year {year} · {events[year]}</button>)}
        </div>
      )}
    </div>
  );
}

export function ScenarioFirstPanel({ scenarios, r, onCompare }: { scenarios: (ScenarioSlot | null)[]; r: StackResult; onCompare: () => void }) {
  return (
    <div className="hairline-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-semibold">Starting plan, pinned</h3>
          <p className="mt-1 text-sm text-muted-foreground">Experiments never overwrite the starting plan. Apply an alternative only when you choose.</p>
        </div>
        <button type="button" onClick={onCompare} className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground cursor-pointer">Compare alternatives</button>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <div className="rounded-md bg-accent p-3"><div className="text-[12px] font-medium">Current starting plan</div><div className="font-num text-lg font-semibold">{fmtCompact(r.core)}</div><p className="text-[12px] text-muted-foreground">{fmtCompact(r.capacity)}/yr · {fmtCompact(r.stackEnd)} at year {HORIZON}</p></div>
        {scenarios.filter((s): s is ScenarioSlot => !!s).slice(0, 2).map((s, i) => (
          <div key={i} className="rounded-md bg-secondary p-3"><div className="text-[12px] font-medium">Saved alternative {s.name}</div><div className="font-num text-lg font-semibold">{fmtCompact(s.result.core)}</div><p className="text-[12px] text-muted-foreground">{fmtCompact(s.result.capacity)}/yr · {fmtCompact(s.result.stackEnd)} at year {HORIZON}</p></div>
        ))}
      </div>
    </div>
  );
}

export function MobileSummaryPanel({ inp, r }: { inp: Inputs; r: StackResult }) {
  const empty = inp.amount <= 0;
  const verdict = empty ? 'Start with your winnings' : r.depletedYear ? `First shortfall in year ${r.depletedYear}` : `This plan lasts all ${HORIZON} years`;
  const next = empty ? 'Enter an amount or load an example' : r.depletedYear ? 'Review spending or investment mix' : 'Compare another withdrawal pattern or scenario';
  return (
    <div className="hairline-card p-5">
      <h3 className="font-display text-xl font-semibold">{verdict}</h3>
      <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
        <div><span className="text-muted-foreground">Estimated yearly cash</span><div className="font-num text-lg font-semibold">{fmtCompact(r.capacity)}</div></div>
        <div><span className="text-muted-foreground">At year {HORIZON}</span><div className="font-num text-lg font-semibold">{fmtCompact(r.stackEnd)}</div></div>
      </div>
      <p className="mt-3 text-sm font-medium text-primary">Next: {next}</p>
    </div>
  );
}
