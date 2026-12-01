import { useEffect, useState } from 'react';
import { GUIDE_STEPS } from '../lib/content';

const STORAGE_KEY = 'lotteryStack.firstYearChecklist';

function loadChecks(): Record<number, boolean> {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}'); } catch { return {}; }
}

export default function FirstYearChecklist() {
  const [checks, setChecks] = useState<Record<number, boolean>>(loadChecks);
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(checks)); } catch { /* ignore */ }
  }, [checks]);
  const completed = GUIDE_STEPS.filter((_, i) => checks[i]).length;
  const toggle = (index: number) => setChecks((prev) => ({ ...prev, [index]: !prev[index] }));

  return (
    <section className="hairline-card p-5" aria-labelledby="first-year-checklist-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 id="first-year-checklist-title" className="font-display text-lg font-semibold">Your first-year checklist</h3>
          <p className="mt-1 text-sm text-muted-foreground">{completed} of {GUIDE_STEPS.length} steps complete. Progress is saved only in this browser.</p>
        </div>
        {completed > 0 && <button type="button" onClick={() => setChecks({})} className="rounded-md border border-input px-3 py-1.5 text-sm text-muted-foreground cursor-pointer">Clear checks</button>}
      </div>
      <ol className="mt-4 space-y-3">
        {GUIDE_STEPS.map((step, index) => (
          <li key={step.title}>
            <label className="flex cursor-pointer items-start gap-3 rounded-md border border-input p-3 hover:border-primary/50">
              <input
                type="checkbox"
                checked={!!checks[index]}
                onChange={() => toggle(index)}
                aria-label={`Mark "${step.title}" complete`}
                className="mt-1 h-4 w-4 shrink-0 accent-primary"
              />
              <span>
                <span className="block font-mono text-[12px] uppercase tracking-wider text-muted-foreground">{step.phase}</span>
                <span className={`block font-display text-base font-semibold ${checks[index] ? 'line-through text-muted-foreground' : ''}`}>{step.title}</span>
                <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">{step.body}</span>
              </span>
            </label>
          </li>
        ))}
      </ol>
    </section>
  );
}
