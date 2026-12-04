import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { DEFAULT_INPUTS, DEFAULT_ASSUMPTIONS, LEGACY_ASSUMPTIONS, computeStack, setExactNumberDisplay, type Inputs, type Assumptions } from '../lib/calc';
import { QUIZ } from '../lib/quiz';
import CalculatorView, { type ScenarioSlot } from '../sections/CalculatorView';
import GoalsView from '../sections/GoalsView';
import LabView from '../sections/LabView';
import StrategyView from '../sections/StrategyView';
import AnnuityView from '../sections/AnnuityView';
import { GuideView, GlossaryView } from '../sections/GuideView';
import ExplainView from '../sections/ExplainView';
import { ExplainNav, explainSectionFromHash, openExplainTab } from '../explainNav';
import { Tip } from '../components/widgets';
import { Landmark, TrendingUp, Library, Scale, Map, BookOpen, Compass, ScrollText, Columns3, GraduationCap, Globe2, FileText, Activity, Shield } from 'lucide-react';
import Tour from '../components/Tour';
import CompareView from '../sections/CompareView';
import EntitiesView from '../sections/EntitiesView';
import PlanSummary from '../sections/PlanSummary';
import AnalysisView from '../sections/AnalysisView';
import LegacyView from '../sections/LegacyView';
import { normalizeEntities, type EntityItem } from '../lib/entities';
import { decodeSharePayload, sharedPayloadError, type SharePayload } from '../lib/share';
import { ADMIN_PRESETS, adminTotal } from '../lib/fees';
import SharedPlanPreview from '../components/SharedPlanPreview';
import { ASSUMPTION_REVIEW_DATE, CALCULATION_CHECK_STORAGE_KEY, formatCalculationCheck } from '../lib/assumptionSources';

type View = 'calc' | 'lab' | 'library' | 'annuity' | 'guide' | 'glossary' | 'goals' | 'explain' | 'compare' | 'entities' | 'plan' | 'analysis' | 'legacy';

/** Bump when saved shapes change. A mismatched version is discarded instead of crashing the page. */
const SCHEMA_VERSION = 7;

function schemaAllowsSaved(): boolean {
  try {
    const raw = localStorage.getItem('lotteryStack.schema');
    if (raw === null) return true;
    const n = Number(raw);
    return n === 2 || n === 3 || n === 4 || n === 5 || n === 6 || n === SCHEMA_VERSION;
  } catch {
    return false;
  }
}

function stampSchema() {
  try { localStorage.setItem('lotteryStack.schema', String(SCHEMA_VERSION)); } catch { /* ignore */ }
}

function readHash(): SharePayload | null {
  try {
    const h = location.hash;
    if (!h.startsWith('#s=')) return null;
    const parsed = decodeSharePayload(h.slice(3));
    if (parsed.inputs && typeof parsed.inputs === 'object') return parsed;
    if ('amount' in parsed) return { inputs: parsed as Partial<Inputs> };
    return null;
  } catch {
    return null;
  }
}

function normalizeInputs(parsed: Partial<Inputs> | undefined, migrateSleeve: boolean): Inputs {
  const hadSleeve = !!parsed && Object.prototype.hasOwnProperty.call(parsed, 'sleeve');
  const inputs: Inputs = {
    ...DEFAULT_INPUTS,
    ...(parsed ?? {}),
    manual: { ...DEFAULT_INPUTS.manual, ...(parsed?.manual ?? {}) },
    adminFeeItems: { ...DEFAULT_INPUTS.adminFeeItems, ...(parsed?.adminFeeItems ?? {}) } as NonNullable<Inputs['adminFeeItems']>,
    drawOverrides: { ...(parsed?.drawOverrides ?? {}) },
    drawEvents: { ...(parsed?.drawEvents ?? {}) },
  };
  if (!hadSleeve && migrateSleeve) {
    try {
      const raw = localStorage.getItem('lotteryStack.modules');
      const arr = raw ? JSON.parse(raw) : [];
      if (Array.isArray(arr) && typeof arr[arr.length - 1] === 'string') inputs.sleeve = arr[arr.length - 1];
    } catch { /* ignore */ }
  }
  if (inputs.sleeve === undefined) inputs.sleeve = null;
  if (typeof inputs.sleevePct !== 'number') inputs.sleevePct = DEFAULT_INPUTS.sleevePct;
  if (typeof inputs.assetValue !== 'number') inputs.assetValue = 0;
  if (typeof inputs.costBasis !== 'number') inputs.costBasis = 0;
  if (!Array.isArray(inputs.chosen)) inputs.chosen = [];
  if (!inputs.strategyDollars || typeof inputs.strategyDollars !== 'object') inputs.strategyDollars = {};
  if (typeof inputs.debt !== 'number') inputs.debt = 0;
  if (typeof inputs.venture !== 'number') inputs.venture = 0;
  // Older saved plans predate explicit fee modes. Infer the mode from the dollars
  // actually stored so the controls cannot say "none" while the engine charges a fee.
  if (!parsed?.adminFeeMode) inputs.adminFeeMode = inputs.annualAdmin > 0 ? 'custom' : 'none';
  if (!parsed?.ppliFeeMode) inputs.ppliFeeMode = inputs.ppliFee > 0 ? 'fixed' : 'none';
  // PPLI was always present in older plans; preserve those plans while keeping it optional for new ones.
  if (parsed && parsed.ppliEnabled === undefined) inputs.ppliEnabled = true;
  // Older sample data could name a preset while storing zero dollars. Repair only
  // that inconsistent zero state; custom estimates and deliberate $0 stay untouched.
  if ((inputs.adminFeeMode === 'basic' || inputs.adminFeeMode === 'full' || inputs.adminFeeMode === 'complex') && inputs.annualAdmin === 0 && adminTotal(inputs.adminFeeItems ?? { trustee: 0, cpa: 0, legal: 0, entity: 0, reporting: 0 }) === 0) {
    inputs.adminFeeItems = { ...ADMIN_PRESETS[inputs.adminFeeMode].items };
    inputs.annualAdmin = adminTotal(inputs.adminFeeItems);
  }
  return inputs;
}

const NAV: Array<{ id: View; label: string; icon: typeof Landmark }> = [
  { id: 'goals', label: 'Start here', icon: Compass },
  { id: 'calc', label: 'Fine-tune', icon: Landmark },
  { id: 'compare', label: 'Compare & decide', icon: Columns3 },
  { id: 'plan', label: 'Plan Summary', icon: FileText },
  { id: 'analysis', label: 'Analysis', icon: Activity },
  { id: 'legacy', label: 'Estate & Legacy', icon: Shield },
  { id: 'entities', label: 'Entities & Assets', icon: Globe2 },
  { id: 'annuity', label: 'Annuity vs Lump Sum', icon: Scale },
  { id: 'guide', label: 'First-Year Guide', icon: Map },
  { id: 'library', label: 'Strategy Library', icon: Library },
  { id: 'lab', label: 'Spend vs. Grow', icon: TrendingUp },
  { id: 'glossary', label: 'Glossary', icon: BookOpen },
  { id: 'explain', label: 'Explanations', icon: ScrollText },
];

const NAV_TIP: Record<View, string> = {
  annuity: 'Compare the cash you could take now with 30 years of checks.',
  goals: 'Type the cash, answer the questions, and get five plans with the reason for each.',
  compare: 'Every saved setup, side by side: yearly cash, fees, and the 30-year total.',
  entities: 'Multiple LLCs, foreign trusts, and second passports — with honest tax notes.',
  plan: 'A printable, plain-English summary of your plan to hand to an attorney or certified public accountant (CPA).',
  analysis: 'Which assumptions your plan depends on most, and how often it survives a bad market.',
  legacy: 'Estate tax at death, annual-exclusion gifting, and charitable bunching.',
  calc: 'State, prize, and what you want to spend. The numbers on the right use the middle rates.',
  guide: 'What to do in the first year, in order.',
  library: 'Extra ideas. Each row says whether it changes the chart or is only a note.',
  lab: 'Slide between spending more now and leaving more to grow.',
  glossary: 'What the words mean. The longer why is on Explanations.',
  explain: 'The trade, the rates, and what each kind of plan gives up. Opens in a new tab, so this page stays where it is.',
};

interface SharedPreview { inputs: Inputs; assumptions: Assumptions; scenario?: SharePayload['scenario']; invalid?: string }

function loadSharedPreview(): SharedPreview | null {
  if (!location.hash.startsWith('#s=')) return null;
  const parsed = readHash();
  if (!parsed?.inputs) {
    return {
      inputs: DEFAULT_INPUTS,
      assumptions: DEFAULT_ASSUMPTIONS,
      invalid: 'This shared link could not be read. Your current plan has not been changed. Ask the sender for a new link, or keep your current plan.',
    };
  }
  const validationError = sharedPayloadError(parsed);
  return {
    inputs: normalizeInputs(parsed.inputs, false),
    assumptions: { ...DEFAULT_ASSUMPTIONS, ...(parsed.assumptions ?? {}) },
    scenario: parsed.scenario,
    invalid: validationError ? `This shared link contains invalid values (${validationError}) Your current plan has not been changed. Ask the sender for a new link, or keep your current plan.` : undefined,
  };
}

function loadInputs(): Inputs {
  if (!schemaAllowsSaved()) return DEFAULT_INPUTS;
  try {
    const saved = localStorage.getItem('lotteryStack.inputs');
    if (saved) {
      const parsed = JSON.parse(saved);
      const migrate = localStorage.getItem('lotteryStack.schema') !== String(SCHEMA_VERSION);
      const inputs = normalizeInputs(parsed, migrate);
      const schemaN = Number(localStorage.getItem('lotteryStack.schema') ?? 0);
      if (schemaN < 4 && inputs.amount === 18_000_000) inputs.amount = 0;
      if (schemaN < 6) {
        if (inputs.spend === 400_000) inputs.spend = 0;
        if (inputs.setupCost === 75_000) inputs.setupCost = 0;
        if (inputs.annualAdmin === 25_000) inputs.annualAdmin = 0;
      }
      return inputs;
    }
  } catch { /* ignore */ }
  return DEFAULT_INPUTS;
}

function loadLastCalculationCheck(): string | null {
  try {
    const saved = localStorage.getItem(CALCULATION_CHECK_STORAGE_KEY);
    return saved && Number.isFinite(Date.parse(saved)) ? saved : null;
  } catch {
    return null;
  }
}

function loadAssumptions(): Assumptions {
  if (!schemaAllowsSaved()) return DEFAULT_ASSUMPTIONS;
  try {
    const saved = localStorage.getItem('lotteryStack.assumptions');
    if (saved) {
      const parsed: Assumptions = { ...DEFAULT_ASSUMPTIONS, ...JSON.parse(saved) };
      if (localStorage.getItem('lotteryStack.schema') === '5') return parsed;
      const next = { ...parsed };
      (Object.keys(LEGACY_ASSUMPTIONS) as (keyof Assumptions)[]).forEach((k) => {
        if (Math.abs(parsed[k] - LEGACY_ASSUMPTIONS[k]) < 1e-9) next[k] = DEFAULT_ASSUMPTIONS[k];
      });
      if (Math.abs(next.ppliGrowth - 0.062) < 1e-9) next.ppliGrowth = DEFAULT_ASSUMPTIONS.ppliGrowth;
      return next;
    }
  } catch { /* ignore */ }
  return DEFAULT_ASSUMPTIONS;
}

export interface EngineNotice {
  text: string;
  undo?: () => void;
}

export default function Home() {
  const [view, setView] = useState<View>(() => (explainSectionFromHash() !== null ? 'explain' : location.hash.startsWith('#s=') ? 'calc' : 'goals'));
  const [explainAt, setExplainAt] = useState<string | null>(() => explainSectionFromHash() || null);
  const [sharedPreview, setSharedPreview] = useState<SharedPreview | null>(loadSharedPreview);
  const [inputs, setInputsRaw] = useState<Inputs>(loadInputs);
  const [asm, setAsm] = useState<Assumptions>(loadAssumptions);
  const [lastCalculationCheck, setLastCalculationCheck] = useState<string | null>(loadLastCalculationCheck);
  const recordCalculationCheck = () => {
    const checkedAt = new Date().toISOString();
    setLastCalculationCheck(checkedAt);
    try { localStorage.setItem(CALCULATION_CHECK_STORAGE_KEY, checkedAt); } catch { /* ignore */ }
  };
  const clearCalculationCheck = () => {
    setLastCalculationCheck(null);
    try { localStorage.removeItem(CALCULATION_CHECK_STORAGE_KEY); } catch { /* ignore */ }
  };
  const [scenarios, setScenarios] = useState<(ScenarioSlot | null)[]>(() => {
    if (!schemaAllowsSaved()) return [null, null, null, null, null];
    try {
      const saved = localStorage.getItem('lotteryStack.scenarios');
      if (saved) {
        const arr = JSON.parse(saved);
        if (Array.isArray(arr)) {
          const asmNow = loadAssumptions();
          return [...arr.slice(0, 5), null, null, null, null, null].slice(0, 5).map((s) => {
            if (!s || !s.inputs) return null;
            const inputs = normalizeInputs(s.inputs, false);
            const r = computeStack(inputs, s.assumptions ?? asmNow);
            return {
              name: s.name ?? 'Scenario',
              note: s.note,
              updatedAt: s.updatedAt,
              inputs,
              assumptions: s.assumptions,
              result: {
                net: r.net, core: r.core, capacity: r.capacity,
                stackEnd: r.stackEnd, advantage: r.advantage,
                alloc: `${Math.round(r.weights.a * 100)}/${Math.round(r.weights.b * 100)}/${Math.round(r.weights.c * 100)}`,
              },
            };
          });
        }
      }
    } catch { /* ignore */ }
    return [null, null, null, null, null];
  });
  const [notice, setNotice] = useState<EngineNotice | null>(null);
  const [touring, setTouring] = useState(false);
  const clearSharedHash = () => {
    if (location.hash.startsWith('#s=')) window.history.replaceState(null, '', window.location.pathname + window.location.search);
  };
  const applySharedPlan = () => {
    if (!sharedPreview || sharedPreview.invalid) return false;
    try { localStorage.removeItem('lotteryStack.startDraft'); } catch { /* ignore */ }
    setInputsRaw(sharedPreview.inputs);
    setAsm(sharedPreview.assumptions);
    setSharedPreview(null);
    clearSharedHash();
    return true;
  };
  const useSharedPlan = () => {
    if (applySharedPlan()) setView('calc');
  };
  const useAndSaveSharedPlan = () => {
    if (!sharedPreview || sharedPreview.invalid) return;
    const index = scenarios.findIndex((scenario) => !scenario);
    if (index < 0) return;
    const letter = 'ABCDE'[index];
    const identity = sharedPreview.scenario;
    const sourceInputs = sharedPreview.inputs;
    const sourceAssumptions = sharedPreview.assumptions;
    const r = computeStack(sourceInputs, sourceAssumptions);
    const slot: ScenarioSlot = {
      name: `Scenario ${letter}`,
      note: identity?.note ?? '',
      updatedAt: identity?.updatedAt ?? new Date().toISOString(),
      inputs: sourceInputs,
      result: {
        net: r.net, core: r.core, capacity: r.capacity, stackEnd: r.stackEnd, advantage: r.advantage,
        alloc: `${Math.round(r.weights.a * 100)}/${Math.round(r.weights.b * 100)}/${Math.round(r.weights.c * 100)}`,
      },
    };
    try {
      const names = JSON.parse(localStorage.getItem('lotteryStack.scenarioNames') ?? '{}');
      const sharedName = identity?.name?.trim();
      const sourceDefaultName = identity?.letter ? `Scenario ${identity.letter}` : '';
      if (sharedName && sharedName !== sourceDefaultName) names[letter] = sharedName;
      else delete names[letter];
      localStorage.setItem('lotteryStack.scenarioNames', JSON.stringify(names));
    } catch { /* ignore */ }
    setScenarios((previous) => previous.map((scenario, i) => i === index ? slot : scenario));
    if (applySharedPlan()) setView('compare');
  };
  const keepCurrentPlan = () => {
    setSharedPreview(null);
    clearSharedHash();
  };
  const [largeDisplay, setLargeDisplay] = useState(() => {
    try { return localStorage.getItem('lotteryStack.displayMode') === 'large'; } catch { return false; }
  });
  const [motionReduced, setMotionReduced] = useState(() => {
    try { return localStorage.getItem('lotteryStack.motionMode') === 'reduced'; } catch { return false; }
  });
  const [exactNumbers, setExactNumbers] = useState(() => {
    try { return localStorage.getItem('lotteryStack.exactNumbers') === '1'; } catch { return false; }
  });
  const [resetKey, setResetKey] = useState(0);
  const [entities, setEntitiesRaw] = useState<EntityItem[]>(() => {
    try { return normalizeEntities(JSON.parse(localStorage.getItem('lotteryStack.entities') ?? '[]')); } catch { return []; }
  });
  const setEntities = (fn: (p: EntityItem[]) => EntityItem[]) => {
    setEntitiesRaw((prev) => {
      const next = fn(prev);
      try { localStorage.setItem('lotteryStack.entities', JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };
  const [welcomed, setWelcomed] = useState<boolean>(() => {
    if (location.hash.startsWith('#s=')) return true;
    try { return localStorage.getItem('lotteryStack.welcomed') === '1'; } catch { return false; }
  });
  const dismissWelcome = () => {
    setWelcomed(true);
    try { localStorage.setItem('lotteryStack.welcomed', '1'); } catch { /* ignore */ }
  };
  const trySample = (amount = 100_000_000) => {
    const persona: Record<string, number> = {
      worry: 0, live: 0, market: 1, sue: 1, hold: 1, gone: 1, estate: 1, discipline: 0,
    };
    const allAnswers = Object.fromEntries(QUIZ.map((q) => [q.id, persona[q.id] ?? 0]));
    try {
      localStorage.setItem('lotteryStack.quizAnswers', JSON.stringify(allAnswers));
      localStorage.setItem('lotteryStack.age', '55');
      localStorage.setItem('lotteryStack.startChoices', JSON.stringify({ risk: 'balanced', legacy: 'unsure', ppli: 'not_now', purchase: 'later' }));
      localStorage.setItem('lotteryStack.sampleLoaded', '1');
      localStorage.setItem('lotteryStack.startSpendTouched', '1');
      localStorage.removeItem('lotteryStack.startDraft');
    } catch { /* ignore */ }
    setSharedPreview(null);
    clearSharedHash();
    setInputsRaw(() => ({ ...DEFAULT_INPUTS, amount, basis: 'gross', filing: 'single', state: 'CO', target: 'WY', spend: 500_000, mode: 'balanced', dial: 50, adminFeeMode: 'basic', annualAdmin: adminTotal(ADMIN_PRESETS.basic.items), adminFeeItems: { ...ADMIN_PRESETS.basic.items }, ppliEnabled: false, ppliFeeMode: 'none', ppliFee: 0, prFiling: 'pre2027', preMoveWindow: 'within10' }));
    dismissWelcome();
    setView('goals');
    setResetKey((k) => k + 1);
  };

  useEffect(() => {
    try {
      localStorage.setItem('lotteryStack.scenarios', JSON.stringify(scenarios.map((s) => (s ? { name: s.name, note: s.note ?? '', updatedAt: s.updatedAt, inputs: s.inputs } : null))));
      stampSchema();
    } catch { /* ignore */ }
  }, [scenarios]);

  const setInputs = (fn: (p: Inputs) => Inputs) => setInputsRaw(fn);

  useEffect(() => {
    try { localStorage.setItem('lotteryStack.inputs', JSON.stringify(inputs)); stampSchema(); } catch { /* ignore */ }
  }, [inputs]);
  useEffect(() => {
    try { localStorage.setItem('lotteryStack.assumptions', JSON.stringify(asm)); stampSchema(); } catch { /* ignore */ }
  }, [asm]);
  useEffect(() => {
    try { localStorage.setItem('lotteryStack.displayMode', largeDisplay ? 'large' : 'default'); } catch { /* ignore */ }
    document.documentElement.classList.toggle('motion-reduced', motionReduced);
  }, [largeDisplay, motionReduced]);
  useEffect(() => {
    try { localStorage.setItem('lotteryStack.motionMode', motionReduced ? 'reduced' : 'full'); } catch { /* ignore */ }
  }, [motionReduced]);
  useEffect(() => {
    try { localStorage.setItem('lotteryStack.exactNumbers', exactNumbers ? '1' : '0'); } catch { /* ignore */ }
  }, [exactNumbers]);

  // Apply the display preference during render so amounts change on the same click
  // and are already correct on the first paint after a reload.
  setExactNumberDisplay(exactNumbers);

  const result = useMemo(() => computeStack(inputs, asm), [inputs, asm]);

  const saveScenario = (i: number, override?: Inputs) => {
    const source = override ?? inputs;
    const r = computeStack(source, asm);
    const slot: ScenarioSlot = {
      name: `Scenario ${'ABCDE'[i]}`,
      assumptions: asm,
      note: scenarios[i]?.note ?? '',
      updatedAt: new Date().toISOString(),
      inputs: source,
      result: {
        net: r.net, core: r.core, capacity: r.capacity, stackEnd: r.stackEnd, advantage: r.advantage,
        alloc: `${Math.round(r.weights.a * 100)}/${Math.round(r.weights.b * 100)}/${Math.round(r.weights.c * 100)}`,
      },
    };
    setScenarios((prev) => prev.map((s, j) => (j === i ? slot : s)));
  };

  const loadScenario = (i: number) => {
    const slot = scenarios[i];
    if (slot) {
      try { localStorage.removeItem('lotteryStack.startDraft'); } catch { /* ignore */ }
      setInputsRaw(slot.inputs);
      if (slot.assumptions) setAsm(slot.assumptions);
    }
  };
  const clearAllScenarios = () => {
    setScenarios([null, null, null, null, null]);
    try { localStorage.removeItem('lotteryStack.scenarioNames'); } catch { /* ignore */ }
  };
  const updateScenarioNote = (i: number, note: string) => {
    setScenarios((prev) => prev.map((s, j) => j === i && s ? { ...s, note, updatedAt: new Date().toISOString() } : s));
  };

  const resetAll = () => {
    setSharedPreview(null);
    clearSharedHash();
    try { localStorage.removeItem('lotteryStack.startDraft'); } catch { /* ignore */ }
    setInputsRaw(DEFAULT_INPUTS);
    setAsm(DEFAULT_ASSUMPTIONS);
    setScenarios([null, null, null, null, null]);
    setNotice(null);
    clearCalculationCheck();
  };

  const globalReset = () => {
    if (!window.confirm('Start completely over? This clears your numbers, quiz answers, saved scenarios, and layout. It cannot be undone.')) return;
    setSharedPreview(null);
    clearSharedHash();
    setInputsRaw(DEFAULT_INPUTS);
    setAsm(DEFAULT_ASSUMPTIONS);
    setScenarios([null, null, null, null, null]);
    setNotice(null);
    setWelcomed(false);
    setView('goals');
    setEntitiesRaw([]);
    setLargeDisplay(false);
    setMotionReduced(false);
    setExactNumbers(false);
    clearCalculationCheck();
    try {
      ['lotteryStack.inputs', 'lotteryStack.assumptions', 'lotteryStack.scenarios', 'lotteryStack.quizAnswers', 'lotteryStack.layout', 'lotteryStack.layoutMode', 'lotteryStack.controlMode', 'lotteryStack.entities', 'lotteryStack.drawPatterns', 'lotteryStack.scenarioNames', 'lotteryStack.displayMode', 'lotteryStack.motionMode', 'lotteryStack.exactNumbers', 'lotteryStack.welcomed', 'lotteryStack.age', 'lotteryStack.startChoices', 'lotteryStack.sampleLoaded', 'lotteryStack.startDraft', 'lotteryStack.startSpendTouched', CALCULATION_CHECK_STORAGE_KEY].forEach((k) => localStorage.removeItem(k));
    } catch { /* ignore */ }
    setResetKey((k) => k + 1);
  };

  useEffect(() => {
    if (view !== 'explain' || !explainAt) return;
    const t = window.setTimeout(() => {
      document.getElementById(explainAt)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
    return () => window.clearTimeout(t);
  }, [view, explainAt]);

  useEffect(() => {
    const handler = (event: Event) => {
      const { view: nextView, selector } = (event as CustomEvent<{ view: View; selector: string }>).detail;
      setView(nextView);
      window.setTimeout(() => {
        const target = document.querySelector<HTMLElement>(selector);
        target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const focusTarget = target?.matches('button, input, select, [tabindex]') ? target : target?.querySelector<HTMLElement>('button, input, select, [tabindex]');
        focusTarget?.focus({ preventScroll: true });
      }, 120);
    };
    window.addEventListener('lottery:navigate-choice', handler);
    return () => window.removeEventListener('lottery:navigate-choice', handler);
  }, []);

  const openExplain = (id?: string) => {
    if (id) {
      const el = document.getElementById(id);
      if (el) setExplainAt(id);
    }
    setView('explain');
  };
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (welcomed) return;
    const previous = document.activeElement as HTMLElement | null;
    const first = dialogRef.current?.querySelector<HTMLElement>('button');
    const timer = window.setTimeout(() => first?.focus(), 0);
    return () => {
      window.clearTimeout(timer);
      if (previous && previous !== document.body && previous.isConnected) previous.focus?.();
      else document.querySelector<HTMLElement>('header button')?.focus({ preventScroll: true });
    };
  }, [welcomed]);

  const handleWelcomeKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') { dismissWelcome(); return; }
    if (e.key !== 'Tab') return;
    const items = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? [])
      .filter((el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true');
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  return (
    <ExplainNav.Provider value={openExplain}>
    <div className={`min-h-dvh ${largeDisplay ? 'display-large' : ''} ${exactNumbers ? 'exact-numbers' : ''}`}>
      <h1 className="sr-only">Lottery Winners guide — plan tax-free income and long-term compounding after a lottery win</h1>
      <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-md no-print">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 md:px-6">
          <Tip text="Back to Goals & Fit.">
          <button onClick={() => setView('goals')} className="flex min-h-11 items-center gap-2 cursor-pointer">
            <span className="font-display text-xl font-bold tracking-tight">
              Lottery <span className="sig-italic">Winners guide</span>
            </span>
            <span className="hidden font-mono text-[13.5px] uppercase tracking-wider text-muted-foreground md:inline">2026 ed.</span>
          </button>
          </Tip>
          <select
            aria-label="Sections"
            className="min-h-11 rounded-md border border-input bg-card px-2 py-1.5 text-sm md:hidden"
            value={view}
            onChange={(e) => {
              const v = e.target.value as View;
              if (v === 'explain') { openExplainTab(); return; }
              setView(v);
            }}
          >
            {NAV.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
          <nav className="hidden flex-nowrap gap-0.5 overflow-x-auto md:flex [mask-image:linear-gradient(to_right,black_92%,transparent)]" aria-label="Sections">
            {NAV.map(({ id, label, icon: Icon }) => (
              <Tip key={id} text={NAV_TIP[id]}>
              <button
                onClick={() => {
                  if (id === 'explain') { openExplainTab(); return; }
                  setView(id);
                }}
                className={`flex min-h-11 shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[13px] transition-colors cursor-pointer ${
                  view === id
                    ? 'bg-primary text-primary-foreground font-medium'
                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
              </Tip>
            ))}
          </nav>
        </div>
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 pb-2 md:px-6 no-print">
          <div className="flex max-w-full items-center gap-1.5 overflow-x-auto whitespace-nowrap text-[12px] text-muted-foreground" aria-label="Your path">
            {([['goals', '1 · Start here'], ['calc', '2 · Fine-tune'], ['compare', '3 · Compare & decide']] as const).map(([id, label], i) => (
              <span key={id} className="flex shrink-0 items-center gap-1.5">
                {i > 0 && <span className="text-border">→</span>}
                <button onClick={() => setView(id)} className={`min-h-11 rounded-full px-2.5 py-1 cursor-pointer ${view === id ? 'bg-accent font-semibold text-accent-foreground' : 'hover:text-foreground'}`}>{label}</button>
              </span>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Try a sample by size"
              className="min-h-11 rounded-full border border-input bg-card px-2 py-1 text-[12px] font-medium"
              value=""
              onChange={(e) => {
                const amount = Number(e.target.value);
                if (!amount) return;
                trySample(amount);
                e.target.value = '';
              }}
            >
              <option value="">Try a sample…</option>
              <option value="2000000">$2M</option>
              <option value="10000000">$10M</option>
              <option value="50000000">$50M</option>
              <option value="100000000">$100M</option>
              <option value="250000000">$250M</option>
              <option value="1000000000">$1B</option>
            </select>
            <button
              onClick={() => setTouring(true)}
              className="inline-flex min-h-11 items-center gap-1 rounded-full bg-primary px-3 py-1 text-[12px] font-semibold text-primary-foreground cursor-pointer"
            >
              <GraduationCap className="h-3.5 w-3.5" /> Take the tour
            </button>
            <button
              onClick={() => { setView('plan'); window.setTimeout(() => document.getElementById('advisor-checklist')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120); }}
              className="inline-flex min-h-11 items-center gap-1 rounded-full border border-input bg-card px-3 py-1 text-[12px] font-medium text-muted-foreground hover:border-primary hover:text-primary cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5" /> Advisor checklist
            </button>
            <button
              type="button"
              aria-pressed={largeDisplay}
              onClick={() => setLargeDisplay((v) => !v)}
              className="min-h-11 rounded-full border border-input bg-card px-3 py-1 text-[12px] font-medium text-muted-foreground hover:border-primary hover:text-primary cursor-pointer"
            >
              {largeDisplay ? 'Standard text' : 'Larger text'}
            </button>
            <button
              type="button"
              aria-pressed={exactNumbers}
              onClick={() => setExactNumbers((v) => !v)}
              className="min-h-11 rounded-full border border-input bg-card px-3 py-1 text-[12px] font-medium text-muted-foreground hover:border-primary hover:text-primary cursor-pointer"
            >
              {exactNumbers ? 'Compact numbers' : 'Exact numbers'}
            </button>
            <button
              type="button"
              aria-pressed={motionReduced}
              onClick={() => setMotionReduced((v) => !v)}
              className="min-h-11 rounded-full border border-input bg-card px-3 py-1 text-[12px] font-medium text-muted-foreground hover:border-primary hover:text-primary cursor-pointer"
            >
              {motionReduced ? 'Full motion' : 'Reduce motion'}
            </button>
            <button
              onClick={globalReset}
              className="min-h-11 rounded-full border border-input bg-card px-3 py-1 text-[12px] font-medium text-muted-foreground hover:border-destructive hover:text-destructive cursor-pointer"
            >
              Start over
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 md:px-6">
        {view === 'calc' && sharedPreview && <div className="mb-6"><SharedPlanPreview inputs={sharedPreview.inputs} assumptions={sharedPreview.assumptions} currentInputs={inputs} currentAssumptions={asm} scenario={sharedPreview.scenario} invalid={sharedPreview.invalid} canSaveNew={scenarios.some((scenario) => !scenario)} nextScenarioLetter={'ABCDE'[scenarios.findIndex((scenario) => !scenario)] ?? ''} onUse={useSharedPlan} onUseAndSave={useAndSaveSharedPlan} onKeep={keepCurrentPlan} onReviewScenarios={() => setView('compare')} /></div>}
        {view === 'calc' && (
          <CalculatorView
            entities={entities}
            inputs={inputs}
            setInputs={setInputs}
            asm={asm}
            setAsm={setAsm}
            lastCalculationCheck={lastCalculationCheck}
            onCalculationCheck={recordCalculationCheck}
            result={result}
            scenarios={scenarios}
            saveScenario={saveScenario}
            loadScenario={loadScenario}
            clearScenarios={clearAllScenarios}
            resetAll={resetAll}
            notice={notice}
            dismissNotice={() => setNotice(null)}
            undoNotice={() => { notice?.undo?.(); setNotice(null); }}
            onOpenLibrary={() => setView('library')}
            onOpenCompare={() => setView('compare')}
          />
        )}
        {view === 'lab' && <LabView inputs={inputs} setInputs={setInputs} asm={asm} />}
        {view === 'compare' && sharedPreview && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-primary/40 bg-accent p-3 text-sm">
            <span>Your shared preview is still here. Review or delete a scenario, then return when you are ready.</span>
            <button type="button" onClick={() => setView('calc')} className="rounded-md border border-primary bg-card px-3 py-1.5 font-medium text-primary cursor-pointer">Back to shared preview</button>
          </div>
        )}
        {view === 'compare' && (
          <CompareView
            scenarios={scenarios}
            asm={asm}
            onUse={(i) => { loadScenario(i); setView('calc'); }}
            onDelete={(i) => setScenarios((prev) => prev.map((s, j) => (j === i ? null : s)))}
            onNoteChange={updateScenarioNote}
          />
        )}
        {view === 'goals' && (
          <GoalsView
            key={resetKey}
            inputs={inputs}
            setInputs={setInputs}
            asm={asm}
            scenarios={scenarios}
            saveScenario={saveScenario}
            loadScenario={loadScenario}
            onApplyScenario={() => setView('calc')}
            onCompareScenario={() => setView('compare')}
            onStartOver={globalReset}
            onOpenLibrary={() => setView('library')}
          />
        )}
        {view === 'library' && (
          <StrategyView inputs={inputs} setInputs={setInputsRaw} asm={asm} onUse={() => setView('calc')} />
        )}
        {view === 'annuity' && (
          <AnnuityView
            defaultState={inputs.state}
            defaultAmount={inputs.amount}
            filing={inputs.filing}
            onNext={(cash) => { if (cash > 0) setInputsRaw((p) => ({ ...p, amount: cash, basis: 'gross' })); setView('goals'); }}
            onUseCash={(cash) => {
              setInputsRaw((p) => ({ ...p, amount: cash, basis: 'gross' }));
              setView('calc');
            }}
          />
        )}
        {view === 'entities' && (
          <EntitiesView entities={entities} setEntities={setEntities} inputs={inputs} result={result} setInputs={setInputs} />
        )}
        {view === 'plan' && <PlanSummary inputs={inputs} asm={asm} result={result} scenarios={scenarios} />}
        {view === 'analysis' && <AnalysisView inputs={inputs} asm={asm} />}
        {view === 'legacy' && <LegacyView inputs={inputs} asm={asm} />}
        {view === 'guide' && <GuideView />}
        {view === 'glossary' && <GlossaryView />}
        {view === 'explain' && <ExplainView inputs={inputs} asm={asm} />}
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto max-w-7xl px-4 py-6 md:px-6">
          <p className="max-w-[90ch] text-sm leading-relaxed text-muted-foreground">
            This is a mathematical planning model for personal education — not tax, legal, financial, or insurance advice.
            Trust structures, private placement life insurance (PPLI) eligibility, residency rules, and Opportunity Zone / qualified small business stock (QSBS) requirements are fact-specific
            and change with legislation. Figures use approximate 2026 federal and state rates. Consult licensed attorneys,
            certified public accountants (CPAs), and fiduciaries before acting on anything here.
          </p>
          <p className="mt-2 font-mono text-[13.5px] uppercase tracking-wider text-muted-foreground/70">
            Rates reviewed: {ASSUMPTION_REVIEW_DATE} · For personal use · v1.0
          </p>
          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground" data-testid="footer-last-calculation-check">
            Last calculation check: {lastCalculationCheck ? <time dateTime={lastCalculationCheck}>{formatCalculationCheck(lastCalculationCheck)}</time> : 'Not run yet'}
          </p>
        </div>
      </footer>
    </div>
    {!welcomed && (
      <div
        className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[hsl(25_55%_10%/0.35)] px-4 py-6 backdrop-blur-sm no-print"
        onClick={dismissWelcome}
        onKeyDown={handleWelcomeKeyDown}
        tabIndex={-1}
        ref={dialogRef}
      >
        <div className="hairline-card max-h-[90dvh] max-w-lg overflow-y-auto p-8 shadow-xl" role="dialog" aria-modal="true" aria-label="Welcome" onClick={(e) => e.stopPropagation()}>
          <div className="eyebrow"><span className="eyebrow-num">Welcome</span></div>
          <h2 className="mt-3 font-display text-3xl font-semibold text-balance">
            Plan how your lottery money <span className="sig-italic">pays for your life</span> — without running out.
          </h2>
          <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
            That's the one question this site answers. No accounts, nothing uploaded — everything runs in your browser.
          </p>
          <ol className="mt-4 list-decimal space-y-2 pl-5 text-[15px] leading-relaxed text-muted-foreground">
            <li>Type your cash and answer a few plain questions.</li>
            <li>See an estimate of what the money can pay each year, and how long it can last.</li>
            <li>Save setups and compare them. Your choices shape which one fits best.</li>
          </ol>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <button onClick={() => trySample()} className="min-h-11 flex-1 rounded-md bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:brightness-95 cursor-pointer">
              Try a sample $100M
            </button>
            <button onClick={dismissWelcome} className="min-h-11 flex-1 rounded-md border border-input bg-card px-4 py-2.5 text-sm font-medium hover:border-primary hover:text-primary cursor-pointer">
              Start with my own numbers
            </button>
          </div>
          <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
            Educational model, not tax or legal advice. Rates reviewed: {ASSUMPTION_REVIEW_DATE}.
          </p>
        </div>
      </div>
    )}
      <Tour active={touring} setView={(v) => setView(v as View)} onClose={() => setTouring(false)} />
    </ExplainNav.Provider>
  );
}
