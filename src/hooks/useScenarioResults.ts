import { useMemo } from 'react';
import { computeStack, type Assumptions } from '../lib/calc';
import type { ScenarioEntry, ScenarioWithResult } from '../lib/scenarioTypes';

export function useScenarioResults(scenarios: ScenarioEntry[], asm: Assumptions): ScenarioWithResult[] {
  return useMemo(
    () => scenarios.map((s) => ({ ...s, result: computeStack(s.inputs, s.assumptions ?? asm) })),
    [scenarios, asm],
  );
}
