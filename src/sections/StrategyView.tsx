import { useMemo } from 'react';
import { STRATEGIES, COUNSEL_NOTES, DEEP_STRATEGIES } from '../lib/content';
import { fmt, PPLI_QP_MIN, type Assumptions, type Inputs } from '../lib/calc';
import { COMBOS, ESTATE_EXEMPTION, describeCombo, effectOf, needsDollars, previewInputs, suggestion } from '../lib/combine';
import { Explainer, SectionTitle, Chips } from '../components/widgets';
import MissingChoices from '../components/MissingChoices';

interface Props {
  inputs: Inputs;
  setInputs: (fn: (p: Inputs) => Inputs) => void;
  asm: Assumptions;
  onUse: () => void;
}

const MUST: Record<string, string> = {
  'engine-a': 'Does not change the tax on the lottery prize.',
  'engine-b': 'Model minimum: $5,000,000 allocated to the policy. A lower entered amount stays visible and is not erased; the bond and stock amounts are not changed. This does not change the prize tax.',
  'engine-c': 'Does not change the tax on the lottery prize.',
  leverage: 'The investments are not sold. You still owe the loan. This does not change the prize tax.',
  oz: 'The gain has to go in within 180 days. The new gain is excluded only after 10 years. Does not change the prize tax.',
  qsbs: '50% excluded after 3 years, 75% after 4, 100% after 5. Stops at $15,000,000 per company, or 10 times what you paid if that is higher. Does not change the prize tax.',
  legacy: 'Estate tax here uses $15,000,000 per person, then 40%. The trust does not move money until a lawyer drafts it and you give the money away.',
  charitable: 'At least 10% has to go to charity. You type the dollars. Nothing is given until you do.',
  'pr-act60': 'You must be there more than half the year. Home within 2 years. $15,000 a year to local charity. File by December 31, 2026 for 0% instead of 4%. Does not change the prize tax.',
  'real-estate': 'You type the dollars. A residential building is written off over 27.5 years. That is the federal schedule.',
  'foreign-trust': 'Does not lower the US income tax in these numbers. It can matter for a lawsuit.',
  expatriation: 'Ends US tax on money from anywhere. Has its own tax on the gain as if you sold. You may not be able to live in the US again.',
};

/** One plain sentence: what flipping the toggle actually does. */
const ON_DOES: Record<string, string> = {
  'engine-a': 'On = shifts your mix toward municipal bonds with generally federally tax-free interest.',
  'engine-b': 'On = includes life insurance on a person, with an investment account and a disclosed insurance-charge scenario.',
  'engine-c': 'On = shifts your mix toward stocks that can harvest losses to offset gains.',
  leverage: 'On = adds a loan against your stocks — cash you can spend without selling. You still owe the loan.',
  oz: 'On = moves the dollars you type out of your stocks and into a zone fund, locked for ten years.',
  qsbs: 'On = moves the dollars you type into startup stock. A real startup can go to zero.',
  legacy: 'On = shows the estimated estate tax on your projected balance. It moves no money.',
  charitable: 'On = gives away the dollars you type. The balance drops by the gift.',
  'pr-act60': 'On = reruns your later investment gains under Puerto Rico rules. The prize tax does not change.',
  'real-estate': 'On = moves the dollars you type into a rental building inside an LLC.',
  'foreign-trust': 'On = adds the protection note to your combination. It changes no tax number here.',
  expatriation: 'On = calculates the exit tax from the two numbers you type. Your yearly cash and your balance do not change.',
};

/** Short plain-English "works when / skip when" per card (summary of qualifies/watchOut + the money minimums). */
const WORKS_WHEN: Record<string, string> = {
  'engine-a': 'any amount — each bond lot is about $5,000, so almost any prize can start a ladder.',
  'engine-b': `you have at least ${fmt(PPLI_QP_MIN)} to put in the policy. Under that, fees usually eat the benefit.`,
  'engine-c': 'you have roughly $500K or more in stocks. Bigger accounts harvest more losses.',
  leverage: 'you have a large stock portfolio and keep the loan under about 30% of it.',
  oz: 'you have investment gains to roll in within 180 days, and you can lock the money away for 10 years.',
  qsbs: 'it is a new US C-corporation in an eligible business and you can hold the stock 5 years.',
  legacy: `the estate will top ${fmt(ESTATE_EXEMPTION)} per person. Under that, the exclusion already covers you.`,
  charitable: 'you genuinely want to give. At least 10% of the trust must go to charity.',
  'pr-act60': 'you will really live in Puerto Rico 183+ days a year and sell stock in a year you qualify.',
  'real-estate': 'you want a hands-on asset you can hold for the long term.',
  'foreign-trust': 'the real goal is lawsuit protection, with an irrevocable gift a lawyer drafts.',
  expatriation: 'you truly want a new home country, not just a lower tax bill.',
  wing: 'you live in a high-tax state and will not move, but want to shield future gains.',
  hiring: 'you are assembling your team and want to verify who is real.',
  'ppli-depth': 'you are considering this type of policy and want to know what can disqualify it.',
  'leverage-math': 'you want the real cost of borrowing before you sign.',
  'state-estate': 'you live in a state with its own estate or inheritance tax.',
  'box-spreads': 'you want cheap financing without selling stocks.',
};

const SKIP_WHEN: Record<string, string> = {
  wing: 'you expect a simple revocable trust to do the same job — this needs careful drafting.',
  hiring: 'you are tempted by guaranteed returns or urgency pitches.',
  'ppli-depth': 'you cannot pass underwriting or want to pick the stocks yourself.',
  'leverage-math': 'you are treating a loan as free money.',
  'state-estate': 'you assume the federal $15M exclusion is the only threshold.',
  'box-spreads': 'you are not comfortable with options mechanics or early assignment risk.',
  'engine-a': 'you need growth more than a steady floor — yields are modest.',
  'engine-b': `your invested amount is under ${fmt(PPLI_QP_MIN)} — the model minimum is not met.`,
  'engine-c': 'watching the value drop would make you sell.',
  leverage: 'a forced sale in a downturn would wreck the plan, or you would borrow more than the warning line.',
  oz: 'you might need the cash before the ten years are up.',
  qsbs: 'you cannot afford to lose the whole amount.',
  legacy: 'your projected balance stays under the exclusion — this can wait.',
  charitable: 'the goal is maximum income for you. This is not an income maximizer.',
  'pr-act60': 'you will not actually move, or you only borrow against stocks and never sell.',
  'real-estate': 'you might sell without a 1031 exchange lined up — deferred tax comes due.',
  'foreign-trust': 'someone promised it lowers your US income tax. It does not.',
  expatriation: 'it is only about tax — the exit tax can outweigh the expected benefit.',
};

const MECHANISM: Record<string, string> = {
  'engine-a': 'Municipal bonds pay generally federally tax-free interest instead of taxable interest, so more of each interest payment can reach you.',
  'engine-b': 'Qualifying policy growth is tax-deferred and beneficiaries receive the death benefit, but insurance company charges and lapse risk remain.',
  'engine-c': 'Stocks compound at the equity rate; direct indexing harvests losses to offset gains.',
  leverage: 'Borrowing against the stock portfolio gives you cash without a taxable sale — but the loan and its interest remain.',
  oz: 'After 10 years, new appreciation is excluded, but the lockup and fund risk are real.',
  qsbs: 'Qualifying startup-stock gains can be excluded after five years; ordinary stock gains remain taxable.',
  legacy: 'Moving growth into a properly drafted dynasty trust can reduce the 40% estate tax on the excess.',
  charitable: 'A deduction in the big tax year reduces what the IRS takes, but the assets leave your estate.',
  'pr-act60': 'Qualifying Puerto Rico-source gains may use the decree’s 0%/4% rate; U.S.-source income remains federally taxable.',
  'real-estate': 'Depreciation can shelter rent and a 1031 exchange can defer gains, but property can be difficult to sell quickly.',
  'foreign-trust': 'Protection improves, but for a US citizen the tax bill does not change.',
  expatriation: 'It ends US tax on worldwide income, at the price of the exit tax and possibly never living in the US again.',
  wing: "Retained gains get taxed at the trust's 0% situs instead of your home state's rate.",
  hiring: 'No numbers change — this just tells you who to hire and who to avoid.',
  'ppli-depth': 'No numbers change — this tells you what can kill the policy before you buy it.',
  'leverage-math': 'No numbers change — this tells you what the loan costs.',
  'state-estate': 'No numbers change — this tells you whether your state also wants a cut.',
  'box-spreads': 'No numbers change — this explains the cheap financing inside the stock strategy.',
};

const TRADEOFF: Record<string, string> = {
  'engine-a': 'Generally federally tax-free bond income, but lower long-run growth potential than stocks.',
  'engine-b': 'Potential tax deferral and a death benefit, but underwriting, charges, complexity, and lapse risk.',
  'engine-c': 'Highest growth potential, but market volatility and drawdown risk.',
  leverage: 'Cash without selling, but interest costs and margin-call risk.',
  oz: 'Tax-free appreciation after 10 years, but a long lockup and fund-quality risk.',
  qsbs: 'Big exclusion on startup gains, but most startups fail.',
  legacy: 'Estate-tax avoidance for generations, but irrevocable loss of control.',
  charitable: 'Deduction now and a cleaner estate, but less for yourself.',
  'pr-act60': 'The lowest legal rate on gains, but a real life move with audits.',
  'real-estate': 'Rent and deferred gains, but illiquidity and management work.',
  'foreign-trust': 'Stronger protection, but no US tax benefit and heavy reporting.',
  expatriation: 'Ends US tax entirely, but exit tax and possibly never coming home.',
  wing: 'State tax relief for stayers, but situs is a fact test, not a mailing address.',
  hiring: 'No numbers change — just who to hire and who to avoid.',
  'ppli-depth': 'No numbers change — what can kill the policy before you buy it.',
  'leverage-math': 'No numbers change — what the loan actually costs.',
  'state-estate': 'No numbers change — whether your state also wants a cut.',
  'box-spreads': 'No numbers change — the cheap financing inside the stock strategy.',
};

interface Eligibility {
  ok: boolean;
  label: string;
  reason: string;
}

/** Green "qualify" / amber "not yet" badge content for one card. */
function eligibilityOf(id: string, core: number, stackEnd: number, typed: number): Eligibility {
  switch (id) {
    case 'engine-b':
      return core >= PPLI_QP_MIN
        ? { ok: true, label: 'Meets model threshold', reason: `Your invested amount is ${fmt(core)} — above the ${fmt(PPLI_QP_MIN)} model threshold. Actual underwriting and eligibility still require professional review.` }
        : { ok: false, label: 'Not yet — here\'s what\'s missing', reason: `The policy needs at least ${fmt(PPLI_QP_MIN)} in it. Your invested amount is ${fmt(core)}.` };
    case 'oz':
    case 'qsbs':
    case 'real-estate':
    case 'leverage':
      if (core <= 0) {
        return { ok: false, label: 'Not yet — here\'s what\'s missing', reason: 'Type your winning cash amount on Goals & Fit first — there is no investable money yet.' };
      }
      if (typed <= 0) {
        return { ok: false, label: 'Not yet — here\'s what\'s missing', reason: `Your invested amount of ${fmt(core)} meets the model threshold, but nothing moves until you type a dollar amount below.` };
      }
      return { ok: true, label: 'Your numbers qualify', reason: `${fmt(typed)} assigned from an invested amount of ${fmt(core)}.` };
    case 'legacy':
      return stackEnd > ESTATE_EXEMPTION
        ? { ok: true, label: 'Your numbers qualify', reason: `Your projected 30-year balance is ${fmt(stackEnd)} — above the ${fmt(ESTATE_EXEMPTION)} exclusion. The balance is only a rough estimate of your estate; a lawyer uses the actual estate value.` }
        : { ok: false, label: 'Not yet — here\'s what\'s missing', reason: `Your projected 30-year balance is ${fmt(stackEnd)}, under the ${fmt(ESTATE_EXEMPTION)} exclusion. The balance is only a rough estimate of your estate.` };
    case 'pr-act60':
      return core > 0
        ? { ok: true, label: 'Your numbers qualify', reason: 'The math works on your numbers — but it only counts if you actually move and live there more than half the year.' }
        : { ok: false, label: 'Not yet — here\'s what\'s missing', reason: 'Type your winning cash amount on Goals & Fit first. And remember: this requires actually moving to Puerto Rico.' };
    case 'expatriation':
      return { ok: true, label: 'Always available', reason: 'Anyone can renounce. Read the exit-tax math below before treating it as an option.' };
    default:
      if (['wing', 'hiring', 'ppli-depth', 'leverage-math', 'state-estate', 'box-spreads'].includes(id)) {
        return { ok: true, label: 'Information only', reason: 'A concept explainer, not a strategy to toggle on. Read it before the related module.' };
      }
      // engine-a, engine-c, charitable: no minimum
      return { ok: true, label: 'Your numbers qualify', reason: 'No minimum — this works at any amount.' };
  }
}

function readPreferredMix(): 'Steady income' | 'Balanced' | 'Maximum growth' | null {
  try {
    const choices = JSON.parse(localStorage.getItem('lotteryStack.startChoices') ?? 'null');
    if (choices?.risk === 'steady') return 'Steady income';
    if (choices?.risk === 'balanced') return 'Balanced';
    if (choices?.risk === 'growth') return 'Maximum growth';
    const legacy = JSON.parse(localStorage.getItem('lotteryStack.quizAnswers') ?? '{}');
    return legacy.archetype === 0 ? 'Steady income' : legacy.archetype === 1 ? 'Balanced' : legacy.archetype === 2 ? 'Maximum growth' : null;
  } catch { return null; }
}

/** Legacy quiz answers plus the new Start choices. Absent or bad JSON → no trigger lines. */
function readQuizTriggers(): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  try {
    const raw = localStorage.getItem('lotteryStack.quizAnswers');
    if (!raw) return out;
    const a = JSON.parse(raw) as Record<string, number>;
    if (!a || typeof a !== 'object') return out;
    const add = (id: string, line: string) => {
      (out[id] ??= []).push(line);
    };
    if (a.worry === 1) {
      add('real-estate', 'Suggested because you said you worry about people finding out or targeting you — an LLC keeps your name off the property.');
      add('foreign-trust', 'You said you worry about being targeted — read this so you know what it can and cannot do.');
    }
    if (a.threats === 0 || a.threats === 1) add('legacy', 'Suggested because you said you are worried about being sued or targeted — a trust funded before any claim can make assets harder to reach.');
    if (a.live === 2) add('pr-act60', 'Suggested because you said you are open to living in Puerto Rico.');
    if (a.business === 1) add('qsbs', 'Suggested because you said you may start or buy a business.');
    if (a.reinvest === 1) add('oz', 'Suggested because you said you would put extra cash into a business or venture — a zone fund is the tax-deferred version of that move.');
    if (a.give === 2 || a.give === 4) add('charitable', 'Suggested because you said you want to give to charity.');
    if (a.estate === 0) add('legacy', 'Suggested because you said your estate will clearly top $15 million.');
    if (a.foreign === 0) add('foreign-trust', 'Suggested because someone pitched you an offshore trust — this card is the reality check.');
    if (a.renounce === 1) add('expatriation', 'Suggested because you said you would consider giving up US citizenship.');
    const start = JSON.parse(localStorage.getItem('lotteryStack.startChoices') ?? 'null');
    if (start?.legacy === 'yes') add('legacy', 'Suggested because you want money or a death benefit available for other people after you die.');
    if (start?.ppli === 'explore') add('engine-b', 'You chose to explore life insurance. Review the insured person, owner, beneficiaries, insurance company charges, and lapse risk before using it.');
  } catch {
    // No saved answers, storage unavailable, or bad JSON — hide the trigger lines.
  }
  return out;
}

export default function StrategyView({ inputs, setInputs, asm, onUse }: Props) {
  const chosen = inputs.chosen ?? [];
  const dollars = inputs.strategyDollars ?? {};
  const view = useMemo(() => describeCombo(inputs, asm), [inputs, asm]);
  const core = view.plain.core;
  const stackEnd = view.result.stackEnd;
  const triggers = useMemo(() => readQuizTriggers(), []);
  const preferredMix = useMemo(() => readPreferredMix(), []);

  const toggle = (id: string) => {
    setInputs((p) => {
      const cur = p.chosen ?? [];
      const enabling = !cur.includes(id);
      const next = enabling ? [...cur, id] : cur.filter((x) => x !== id);
      return {
        ...p,
        chosen: next,
        ...(id === 'engine-b' ? {
          ppliEnabled: enabling,
          ...(!enabling ? { ppliFeeMode: 'none' as const, ppliFee: 0 } : {}),
        } : {}),
      };
    });
  };

  const setDollars = (id: string, amount: number) => {
    setInputs((p) => ({ ...p, strategyDollars: { ...(p.strategyDollars ?? {}), [id]: amount } }));
  };

  const applyCombo = (ids: string[]) => {
    const ppliEnabled = ids.includes('engine-b');
    setInputs((p) => ({ ...p, chosen: ids, ppliEnabled, ...(!ppliEnabled ? { ppliFeeMode: 'none' as const, ppliFee: 0 } : {}) }));
  };

  const apply = () => {
    const next = previewInputs(inputs);
    setInputs(() => next);
    onUse();
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <SectionTitle
        num="05"
        title={<>Choose the <span className="sig-italic">strategies</span></>}
        blurb="Turn on any of them. Turn on more than one. The result below is that combination. A suggested amount does nothing until you use it."
      />

      <MissingChoices result={view.result} />
      <section className="hairline-card border-primary/30 p-6">
        <h2 className="font-display text-xl font-semibold">Recommended for you</h2>
        {preferredMix && (
          <p className="mt-2 text-[13px] font-medium text-primary">
            Your market choice points to <strong>{preferredMix}</strong> — {preferredMix === 'Steady income' ? 'income matters most.' : preferredMix === 'Balanced' ? 'you want a bit of both.' : 'long-term growth matters most.'}
          </p>
        )}
        <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
          Three curated starting points based on your numbers. Pick one — it turns on the right strategies and sets the dial.
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {([
            { name: 'Steady income', ids: ['engine-a'], dial: 100, why: 'An income-focused bond allocation. Life insurance stays off unless you deliberately add it later.' },
            { name: 'Balanced', ids: ['engine-a', 'engine-c'], dial: 50, why: 'Bonds and stocks without automatically adding life insurance. You can explore life insurance separately.' },
            { name: 'Maximum growth', ids: ['engine-c'], dial: 0, why: 'A stock-focused long-term allocation that does not add life insurance automatically.' },
          ] as const).map((mix) => (
            <button
              key={mix.name}
              type="button"
              onClick={() => {
                setInputs((prev) => ({ ...prev, chosen: [...mix.ids], dial: mix.dial, mode: 'balanced', ppliEnabled: false, ppliFeeMode: 'none', ppliFee: 0 }));
                onUse();
              }}
              className={`rounded-lg border px-4 py-3 text-left cursor-pointer transition-colors ${
                (() => {
                  try {
                    const preferred = readPreferredMix();
                    return mix.name === preferred ? 'border-primary bg-primary/10 ring-2 ring-primary/40' : 'border-primary/40 bg-primary/5 hover:border-primary hover:bg-primary/10';
                  } catch { return 'border-primary/40 bg-primary/5 hover:border-primary hover:bg-primary/10'; }
                })()
              }`}
            >
              <span className="block font-display text-base font-semibold text-primary">{mix.name}</span>
              <span className="mt-1 block text-[13px] leading-snug text-muted-foreground">{mix.why}</span>
            </button>
          ))}
        </div>
        {core < PPLI_QP_MIN && (
          <p className="mt-3 text-[13px] text-muted-foreground">
            Your invested amount is below the {fmt(PPLI_QP_MIN)} model minimum for private placement life insurance (PPLI), so the first two mixes use bonds and stocks instead.
          </p>
        )}
      </section>

      {inputs.amount <= 0 && (
        <p className="text-[15px] leading-relaxed text-muted-foreground">
          Type the winning cash amount on Goals & Fit first. Until then every result is zero.
        </p>
      )}

      <section className="hairline-card p-6">
        <h2 className="font-display text-xl font-semibold">Combinations you can start from</h2>
        <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">Clicking one turns those strategies on and turns the others off. You can change it after.</p>
        <div className="mt-4 flex flex-col gap-2">
          {COMBOS.map((c) => (
            <button
              key={c.name}
              type="button"
              onClick={() => applyCombo(c.ids)}
              className="rounded-lg border border-input bg-card px-4 py-3 text-left cursor-pointer hover:border-primary/50"
            >
              <span className="block text-[15px] font-medium">{c.name}</span>
              <span className="mt-1 block text-[13px] leading-snug text-muted-foreground">{c.why}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        {[...STRATEGIES, ...DEEP_STRATEGIES].map((s) => {
          const on = chosen.includes(s.id);
          const sug = suggestion(s.id, core);
          const counsel = COUNSEL_NOTES[s.id];
          const fx = effectOf(s.id, inputs, asm);
          const dCash = fx.cashOn - fx.cashOff;
          const dEnd = fx.endOn - fx.endOff;
          const typed = Math.max(0, dollars[s.id] || 0);
          const elig = eligibilityOf(s.id, core, stackEnd, typed);
          const noChange = dCash === 0 && dEnd === 0;
          const infoOnly = (s.id === 'foreign-trust' || s.id === 'expatriation') && noChange;
          const whyLines = triggers[s.id] ?? [];
          return (
            <article key={s.id} className="hairline-card p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-mono text-[12px] uppercase tracking-wider text-muted-foreground">{s.tag}</div>
                  <h3 className="font-display text-lg font-semibold">{s.name}</h3>
                  <p className="mt-1 text-[14px] leading-relaxed text-muted-foreground">{s.oneLiner}</p>
                </div>
                {['wing', 'hiring', 'ppli-depth', 'leverage-math', 'state-estate', 'box-spreads'].includes(s.id) ? (
                  <span className="shrink-0 rounded-md border border-input bg-secondary px-3 py-2 text-xs font-medium text-muted-foreground">Info only</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => toggle(s.id)}
                    className={`shrink-0 rounded-md border px-3 py-2 text-sm font-semibold cursor-pointer ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-card'}`}
                  >
                    {on ? 'On' : 'Off'}
                  </button>
                )}
              </div>

              {/* Eligibility strip: green = your numbers qualify, amber = what is missing */}
              <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[12px] font-semibold ${elig.ok ? 'stat-good' : 'stat-warm'} border-current`}>
                  {elig.label}
                </span>
                {infoOnly && (
                  <span className="inline-flex items-center rounded-full border border-input px-2.5 py-0.5 text-[12px] font-semibold text-muted-foreground">
                    Information only — tells you what to ask your attorney
                  </span>
                )}
                <span className="text-[13.5px] leading-snug text-muted-foreground">{elig.reason}</span>
              </div>

              {/* What On actually does, in plain words with the real numbers */}
              <div className="mt-3 text-[15px] leading-relaxed">
                <span className="font-medium">What On does. </span>
                {ON_DOES[s.id]}{' '}
                {noChange
                  ? 'On your numbers right now, turning this on does not change the estimated yearly cash or the 30-year balance.'
                  : <div className="rounded-md bg-secondary px-3 py-2 text-[14px] leading-relaxed">
                      <span className="font-medium">What if you turn it on: </span>
                      estimated yearly cash <span className="font-num">{fmt(fx.cashOff)}</span> → <span className="font-num">{fmt(fx.cashOn)}</span>
                      {' · '}30-year balance <span className="font-num">{fmt(fx.endOff)}</span> → <span className="font-num">{fmt(fx.endOn)}</span>
                      <div className="mt-1 text-muted-foreground">{MECHANISM[s.id]}</div>
                    </div>}
              </div>

              {/* Why this card is being suggested, from saved quiz answers */}
              {whyLines.length > 0 && (
                <div className="mt-2 space-y-1">
                  {whyLines.map((line) => (
                    <p key={line} className="text-[13.5px] leading-snug text-primary">{line}</p>
                  ))}
                </div>
              )}

              {/* Works when / skip when — short plain-English summary */}
              <div className="mt-3 grid gap-2 rounded-md border border-input p-3 text-[13.5px] leading-snug text-muted-foreground sm:grid-cols-2">
                <p><span className="font-medium stat-good">Works when: </span>{WORKS_WHEN[s.id]}</p>
                <p><span className="font-medium stat-warm">Skip when: </span>{SKIP_WHEN[s.id]}</p>
              </div>

              <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                <span className="font-medium text-foreground">Tradeoff: </span>{TRADEOFF[s.id]}
              </p>
              {MUST[s.id] && (
                <p className="mt-3 flex items-start gap-1.5 text-[15px] leading-relaxed text-muted-foreground">
                  <Explainer text={MUST[s.id]} />
                  <span>{MUST[s.id]}</span>
                </p>
              )}
              <div className="mt-4 space-y-3 text-[15px] leading-relaxed text-muted-foreground">
                <p><span className="font-medium text-foreground">How the tax works. </span>{s.taxMagic}</p>
                <p><span className="font-medium text-foreground">Who it is for. </span>{s.qualifies}</p>
                <p><span className="font-medium text-foreground">What can go wrong. </span>{s.watchOut}</p>
                <p><span className="font-medium text-foreground">Where it sits. </span>{s.plugsIn}</p>
                {counsel && <p className="text-[13px] leading-snug">{counsel}</p>}
              </div>

              {on && needsDollars(s.id) && (
                <label className="mt-4 block max-w-sm">
                  <span className="mb-1 block text-sm font-medium">Dollars for this strategy</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={dollars[s.id] || ''}
                    onChange={(e) => setDollars(s.id, +e.target.value || 0)}
                    className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm font-num"
                  />
                  <Chips chips={[{label:'5% of invested amount',value:Math.round(core*0.05)},{label:'10% of invested amount',value:Math.round(core*0.1)},{label:'25% of invested amount',value:Math.round(core*0.25)}]} value={dollars[s.id]} onChange={(v)=>setDollars(s.id, v)} hint="Choose how much of your invested amount to assign to this strategy. 5–10% is a limited allocation; 25% is a concentration warning, not a recommendation." />
                  {sug && (
                    <button
                      type="button"
                      onClick={() => setDollars(s.id, sug.amount)}
                      className="mt-2 text-left text-sm text-primary hover:underline cursor-pointer"
                    >
                      Use {fmt(sug.amount)}. {sug.note}
                    </button>
                  )}
                </label>
              )}
              {on && s.id === 'expatriation' && (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">What the assets would sell for today</span>
                    <input type="number" min={0} step={1} value={inputs.assetValue || ''} onChange={(e) => setInputs((p) => ({ ...p, assetValue: +e.target.value || 0 }))} className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm font-num" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm font-medium">What you paid for them</span>
                    <input type="number" min={0} step={1} value={inputs.costBasis || ''} onChange={(e) => setInputs((p) => ({ ...p, costBasis: +e.target.value || 0 }))} className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm font-num" />
                  </label>
                </div>
              )}
            </article>
          );
        })}
      </section>

      <section className="hairline-card p-6">
        <h2 className="font-display text-xl font-semibold">What this combination does</h2>
        {view.conflicts.length > 0 && (
          <div className="mt-4 space-y-2 rounded-md border border-destructive/40 bg-destructive/5 p-4">
            {view.conflicts.map((c) => (
              <p key={c} className="text-[14.5px] leading-relaxed text-destructive">{c}</p>
            ))}
          </div>
        )}
        <div className="mt-5 space-y-6">
          {view.sections.map((sec) => (
            <div key={sec.heading}>
              <h3 className="font-display text-lg font-semibold">{sec.heading}</h3>
              <div className="mt-2 space-y-2">
                {sec.lines.map((line) => (
                  <p key={line.slice(0, 60)} className="text-[15px] leading-relaxed text-muted-foreground">{line}</p>
                ))}
              </div>
            </div>
          ))}
        </div>
        <button type="button" onClick={apply} className="mt-6 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground cursor-pointer">
          Use this combination in the calculator
        </button>
      </section>
    </div>
  );
}
