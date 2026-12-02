import { computeStack, fmtCompact, HORIZON, type Assumptions, type Inputs } from '../lib/calc';
import type { SharedScenarioIdentity } from '../lib/share';

interface Props {
  inputs: Inputs;
  assumptions: Assumptions;
  currentInputs: Inputs;
  currentAssumptions: Assumptions;
  scenario?: SharedScenarioIdentity;
  invalid?: string;
  canSaveNew: boolean;
  nextScenarioLetter?: string;
  onUse: () => void;
  onUseAndSave: () => void;
  onKeep: () => void;
  onReviewScenarios: () => void;
}

const withdrawalFor = (inputs: Inputs, result: ReturnType<typeof computeStack>) => result.plannedDrawY2 > 0 ? result.plannedDrawY2 : inputs.spend;
const feesFor = (result: ReturnType<typeof computeStack>) => result.projection.reduce((sum, row) => sum + row.fees, 0);
const delta = (value: number) => value === 0 ? '—' : `${value > 0 ? '+' : '−'}${fmtCompact(Math.abs(value))}`;

export default function SharedPlanPreview({ inputs, assumptions, currentInputs, currentAssumptions, scenario, invalid, canSaveNew, nextScenarioLetter, onUse, onUseAndSave, onKeep, onReviewScenarios }: Props) {
  if (invalid) {
    return (
      <section className="rounded-lg border border-destructive/40 bg-destructive/5 p-5" aria-labelledby="shared-plan-preview-title">
        <h3 id="shared-plan-preview-title" className="font-display text-lg font-semibold">Shared plan unavailable</h3>
        <p className="mt-2 max-w-[75ch] text-sm">{invalid}</p>
        <button type="button" onClick={onKeep} className="mt-4 rounded-md border border-input bg-card px-4 py-2 text-sm font-medium cursor-pointer">Keep my current plan</button>
      </section>
    );
  }

  const defaultScenarioName = scenario?.letter ? `Scenario ${scenario.letter}` : 'Shared scenario';
  const scenarioDisplayName = scenario?.name && scenario.name !== defaultScenarioName ? `${defaultScenarioName} — ${scenario.name}` : scenario?.name || defaultScenarioName;
  const result = computeStack(inputs, assumptions);
  const currentResult = computeStack(currentInputs, currentAssumptions);
  const sharedComplete = result.missing.length === 0;
  const currentComplete = currentResult.missing.length === 0;
  const metrics: Array<{ label: string; shared: number; current: number; requiresComplete?: boolean }> = [
    { label: 'Prize before tax', shared: result.gross, current: currentResult.gross },
    { label: 'Yearly withdrawal', shared: withdrawalFor(inputs, result), current: withdrawalFor(currentInputs, currentResult) },
    { label: 'Estimated yearly cash', shared: result.capacity, current: currentResult.capacity, requiresComplete: true },
    { label: `Balance at year ${HORIZON}`, shared: result.stackEnd, current: currentResult.stackEnd, requiresComplete: true },
    { label: `Fees over ${HORIZON} years`, shared: feesFor(result), current: feesFor(currentResult), requiresComplete: true },
  ];

  return (
    <section className="rounded-lg border border-primary/40 bg-accent p-5" aria-labelledby="shared-plan-preview-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="shared-plan-preview-title" className="font-display text-lg font-semibold">Shared plan preview</h3>
          <p className="mt-1 text-sm text-accent-foreground">Preview only. Nothing changes until you choose <strong>Use this shared plan</strong>. Your current plan is still here.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onUse} className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground cursor-pointer">Use this shared plan</button>
          <button type="button" onClick={onUseAndSave} disabled={!canSaveNew} title={canSaveNew ? 'Apply the plan and preserve its identity in the first empty scenario slot.' : 'All five scenario slots are full. Delete a scenario before saving another.'} className="rounded-md border border-primary bg-primary/10 px-4 py-2 text-sm font-medium text-primary cursor-pointer disabled:cursor-not-allowed disabled:opacity-50">{canSaveNew && nextScenarioLetter ? `Use and save as Scenario ${nextScenarioLetter}` : 'Use and save as a new scenario'}</button>
          <button type="button" onClick={onKeep} className="rounded-md border border-input bg-card px-4 py-2 text-sm font-medium cursor-pointer">Keep my current plan</button>
          {!canSaveNew && (
            <div className="w-full">
              <p className="text-[12px] text-muted-foreground">All five scenario slots are full. You can still use the plan without saving it, or keep your current plan.</p>
              <button type="button" onClick={onReviewScenarios} className="mt-2 rounded-md border border-input bg-card px-3 py-2 text-sm font-medium text-primary cursor-pointer">Review saved scenarios</button>
            </div>
          )}
        </div>
      </div>
      {scenario && (scenario.name || scenario.note) && (
        <div className="mt-4 rounded-md border border-border/60 bg-card p-3" data-testid="shared-scenario-identity">
          <h4 className="text-sm font-semibold">{scenarioDisplayName}</h4>
          {scenario.note && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">{scenario.note}</p>}
          {scenario.updatedAt && <p className="mt-1 text-[12px] text-muted-foreground">Last edited: {new Date(scenario.updatedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}</p>}
        </div>
      )}
      <div className="mt-4 max-w-full overflow-x-auto rounded-md border border-border/60 bg-card">
        <table className="w-full min-w-[620px] text-sm">
          <thead>
            <tr className="bg-secondary text-left text-[12px] text-muted-foreground">
              <th className="px-3 py-2 font-medium">Measure</th>
              <th className="px-3 py-2 text-right font-medium">Your current plan</th>
              <th className="px-3 py-2 text-right font-medium">Shared plan</th>
              <th className="px-3 py-2 text-right font-medium">Shared − current</th>
            </tr>
          </thead>
          <tbody>
            {metrics.map((metric) => {
              const sharedReady = !metric.requiresComplete || sharedComplete;
              const currentReady = !metric.requiresComplete || currentComplete;
              return (
                <tr key={metric.label} className="border-t border-border/60">
                  <th className="px-3 py-2 text-left font-medium">{metric.label}</th>
                  <td className="px-3 py-2 text-right font-num">{currentReady ? fmtCompact(metric.current) : 'Not complete'}</td>
                  <td className="px-3 py-2 text-right font-num font-semibold">{sharedReady ? fmtCompact(metric.shared) : 'Not complete'}</td>
                  <td className="px-3 py-2 text-right font-num">{sharedReady && currentReady ? delta(metric.shared - metric.current) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {result.missing.length > 0 && <p className="mt-3 text-[13px] text-accent-foreground">This shared plan has incomplete choices: {result.missing.join(', ')}. Using it opens those choices for editing rather than treating them as complete.</p>}
      {currentResult.missing.length > 0 && <p className="mt-2 text-[13px] text-muted-foreground">Your current plan also has incomplete choices, so some comparison cells remain marked Not complete.</p>}
    </section>
  );
}
