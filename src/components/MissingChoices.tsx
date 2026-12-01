import type { StackResult } from '../lib/calc';

const TARGETS: Record<string, { selector: string; label: string }> = {
  'before-or-after-tax selection': { selector: '[data-choice="basis"]', label: 'Choose tax basis' },
  'filing status': { selector: '[data-choice="filing"]', label: 'Choose filing status' },
  'current state': { selector: '[data-choice="state"]', label: 'Choose current state' },
  'destination state': { selector: '[data-choice="target"]', label: 'Choose destination state' },
  'investment mix': { selector: '[data-choice="investment-mix"]', label: 'Choose investment mix' },
  'Puerto Rico filing choice': { selector: '[data-choice="pr-filing"]', label: 'Choose Puerto Rico filing year' },
  'pre-move gain window': { selector: '[data-choice="pre-move-window"]', label: 'Choose pre-move gain window' },
  'annual-cost scenario': { selector: '[data-choice="admin-fee"]', label: 'Choose annual costs' },
  'insurance-charge scenario': { selector: '[data-choice="ppli-fee"]', label: 'Choose insurance charge' },
};

export default function MissingChoices({ result }: { result: StackResult }) {
  if (result.missing.length === 0) return null;
  const choose = (missing: string) => {
    const target = TARGETS[missing];
    if (target) window.dispatchEvent(new CustomEvent('lottery:navigate-choice', { detail: { view: 'calc', ...target } }));
  };
  return (
    <div className="rounded-md bg-accent px-3 py-2 text-sm leading-relaxed text-accent-foreground" role="status">
      <strong>Incomplete choices:</strong> No value is selected for you, so the results are not a finished plan.
      <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
        {result.missing.map((item) => {
          const target = TARGETS[item];
          return (
            <li key={item} className="inline-flex items-center gap-1.5">
              <span>{item}</span>
              {target && <button type="button" onClick={() => choose(item)} className="font-medium text-primary underline cursor-pointer">{target.label}</button>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
