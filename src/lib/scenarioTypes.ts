import type { computeStack, Inputs } from './calc';

export interface ScenarioEntry {
  letter: string;
  index?: number;
  inputs: Inputs;
  note?: string;
  updatedAt?: string;
}

export interface ScenarioWithResult extends ScenarioEntry {
  result: ReturnType<typeof computeStack>;
  best?: boolean;
}

export const SCENARIO_COLORS = ['#E5604A', '#4C7A3F', '#D9A441', '#7B6556', '#5B7C99'];
