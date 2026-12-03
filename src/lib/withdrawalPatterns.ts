import { fmt, type Assumptions, type Inputs } from './calc';

export type WithdrawalPatternId = 'flat' | 'inflated' | 'front' | 'back' | 'oneoff' | 'skip5';

export interface WithdrawalSnapshot {
  overrides: Record<number, number>;
  flatDraw: boolean;
  events: Record<number, string>;
}

export interface PatternResolution {
  baseChoice?: '' | 'flat' | 'inflated';
  splitYear?: number;
  oneoffYear?: number;
  oneoffResolution?: '' | 'keep' | 'replace' | 'add';
  oneoffOriginalAmount?: number;
}

export interface PatternConflict {
  kind: 'base' | 'split' | 'oneoff' | 'collision';
  message: string;
  year?: number;
  existingAmount?: number;
  bigYearAmount?: number;
}

export interface PatternComposition {
  snapshot: WithdrawalSnapshot | null;
  conflicts: PatternConflict[];
  rules: Record<number, string>;
}

export const WITHDRAWAL_PATTERN_LABELS: Record<WithdrawalPatternId, string> = {
  flat: 'Same amount every year',
  inflated: 'Grow it with prices',
  front: 'More early, less later',
  back: 'Less early, more later',
  oneoff: 'One big year',
  skip5: 'Just grow for 5 years first',
};

/**
 * Compose compatible withdrawal rules without hiding precedence from the user.
 * The deferral controls its years, directional rules control their ranges, and
 * the one-time amount overrides its single year. No rule is silently discarded.
 */
export function composeWithdrawalPatterns(
  ids: WithdrawalPatternId[],
  resolution: PatternResolution,
  inputs: Inputs,
  asm: Assumptions,
): PatternComposition {
  const selected = [...new Set(ids)];
  const conflicts: PatternConflict[] = [];
  const hasFlat = selected.includes('flat');
  const hasInflated = selected.includes('inflated');
  const hasFront = selected.includes('front');
  const hasBack = selected.includes('back');
  const hasOneoff = selected.includes('oneoff');
  const hasSkip5 = selected.includes('skip5');
  const baseChoice = hasFlat && hasInflated ? resolution.baseChoice : hasFlat ? 'flat' : hasInflated ? 'inflated' : '';
  const splitYear = resolution.splitYear ?? 0;
  const oneoffYear = resolution.oneoffYear ?? 5;

  if (hasFlat && hasInflated && !baseChoice) {
    conflicts.push({ kind: 'base', message: 'Same amount every year and Grow it with prices are different base styles. Choose which one controls the regular yearly amount.' });
  }
  if (hasFront && hasBack && !splitYear) {
    conflicts.push({ kind: 'split', message: 'More early, less later and Less early, more later overlap. Choose the year where the early-heavy pattern stops and the late-heavy pattern starts.' });
  }
  if (hasOneoff && hasSkip5 && oneoffYear <= 5) {
    conflicts.push({ kind: 'oneoff', message: 'Just grow for 5 years first sets years 1–5 to $0, so the big withdrawal cannot also happen in year 5. Move it to year 6 or later, or deselect one of these patterns.' });
  }
  const flatDraw = baseChoice ? baseChoice === 'flat' : false;
  const bigYearAmount = Math.round(inputs.spend * (flatDraw ? 1 : Math.pow(1 + asm.inflation, oneoffYear - 2)) * 4);
  const existingAmount = inputs.drawOverrides[oneoffYear];
  if (hasOneoff && !resolution.oneoffResolution && existingAmount !== undefined && Math.round(existingAmount) !== bigYearAmount) {
    conflicts.push({
      kind: 'collision',
      message: `Year ${oneoffYear} already has a custom withdrawal of ${fmt(existingAmount)}. The big-year amount is ${fmt(bigYearAmount)}. Choose whether to keep the existing amount, use the big-year amount, or add them to ${fmt(existingAmount + bigYearAmount)}.`,
      year: oneoffYear,
      existingAmount,
      bigYearAmount,
    });
  }
  if (conflicts.length > 0) return { snapshot: null, conflicts, rules: {} };

  const overrides: Record<number, number> = {};
  const rules: Record<number, string> = {};
  if (hasSkip5) overrides[1] = 0;

  for (let year = 2; year <= 30; year++) {
    let amount = inputs.spend * (flatDraw ? 1 : Math.pow(1 + asm.inflation, year - 2));
    const sources: string[] = [];
    if (baseChoice) sources.push(WITHDRAWAL_PATTERN_LABELS[baseChoice]);

    if (hasFront && (!hasBack || year <= splitYear)) {
      amount *= year <= 11 ? 1.5 : 0.5;
      sources.push(WITHDRAWAL_PATTERN_LABELS.front);
    }
    if (hasBack && (!hasFront || year > splitYear)) {
      amount *= year <= 11 ? 0.5 : 1.5;
      sources.push(WITHDRAWAL_PATTERN_LABELS.back);
    }
    if (hasSkip5 && year <= 5) {
      amount = 0;
      sources.push(WITHDRAWAL_PATTERN_LABELS.skip5);
    }
    if (hasOneoff && year === oneoffYear) {
      const originalAmount = resolution.oneoffOriginalAmount ?? existingAmount ?? bigYearAmount;
      if (resolution.oneoffResolution === 'keep') {
        amount = originalAmount;
        sources.push('Existing custom amount kept');
      } else if (resolution.oneoffResolution === 'add') {
        amount = originalAmount + bigYearAmount;
        sources.push(`Existing custom amount + ${WITHDRAWAL_PATTERN_LABELS.oneoff}`);
      } else {
        amount = bigYearAmount;
        sources.push(WITHDRAWAL_PATTERN_LABELS.oneoff);
      }
    }
    overrides[year] = Math.max(0, Math.round(amount));
    const namedEvent = inputs.drawEvents?.[year];
    rules[year] = [sources.join(' + '), namedEvent].filter(Boolean).join(' + ') || 'Base yearly amount';
  }
  if (hasSkip5) rules[1] = [WITHDRAWAL_PATTERN_LABELS.skip5, inputs.drawEvents?.[1]].filter(Boolean).join(' + ');

  return {
    snapshot: { overrides, flatDraw, events: { ...(inputs.drawEvents ?? {}) } },
    conflicts: [],
    rules,
  };
}
