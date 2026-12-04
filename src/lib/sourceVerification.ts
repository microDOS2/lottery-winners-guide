import type { Assumptions } from './calc';

export type SourceKind = 'observed' | 'market' | 'forecast' | 'tax' | 'choice';
export type SourceStatus = 'match' | 'different' | 'reference' | 'choice' | 'unavailable';
export interface ProofLink { label: string; url: string }
export interface SourceCheck {
  id: string;
  label: string;
  kind: SourceKind;
  status: SourceStatus;
  detail: string;
  links: ProofLink[];
}
export interface SourceVerification {
  checks: SourceCheck[];
  observedPceRate: number | null;
}

interface ObservedRate { rate: number; period: string }

const FRED_PCE_URL = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=PCEPI';
const FRED_CPI_URL = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=CPIAUCSL';
const FRED_PCE_PROOF = 'https://fred.stlouisfed.org/series/PCEPI';
const FRED_CPI_PROOF = 'https://fred.stlouisfed.org/series/CPIAUCSL';
const FMS_URL = 'https://www.fmsbonds.com/market-yields/';
const JPM_URL = 'https://am.jpmorgan.com/us/en/asset-management/institutional/about-us/media/press-releases/jp-morgan-releases-2026-long-term-capital-market-assumptions/';
const JPM_DIVIDEND_URL = 'https://www.jpmorgan.com/insights/markets-and-economy/top-market-takeaways/tmt-october-twenty-four-twenty-five';
const IRS_NIIT_URL = 'https://www.irs.gov/individuals/net-investment-income-tax';
const IRS_GAINS_URL = 'https://www.irs.gov/taxtopics/tc409';

const pct = (fraction: number) => `${(fraction * 100).toFixed(2)}%`;
const percent = (value: number) => `${value.toFixed(2)}%`;

function periodLabel(iso: string): string {
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
}

async function fetchPublicText(sourceUrl: string): Promise<string> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12_000);
    try {
      // GitHub Pages cannot read these sources directly because of browser CORS rules.
      // Only the public source URL crosses the read-only relay; planner inputs never do.
      const relay = `https://api.allorigins.win/raw?url=${encodeURIComponent(sourceUrl)}&_=${Date.now()}`;
      const response = await fetch(relay, { signal: controller.signal });
      if (!response.ok) throw new Error(`Source returned HTTP ${response.status}`);
      return await response.text();
    } catch (error) {
      lastError = error;
    } finally {
      window.clearTimeout(timeout);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Source could not be retrieved');
}

function htmlText(html: string): string {
  return new DOMParser().parseFromString(html, 'text/html').documentElement.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

function latestYearlyRate(csv: string): ObservedRate {
  const values = new Map<string, number>();
  for (const line of csv.trim().split(/\r?\n/).slice(1)) {
    const [date, raw] = line.split(',');
    if (!raw || raw.trim() === '') continue;
    const value = Number(raw);
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(value)) values.set(date, value);
  }
  const dates = [...values.keys()].sort().reverse();
  for (const date of dates) {
    const yearAgo = `${Number(date.slice(0, 4)) - 1}${date.slice(4)}`;
    const previous = values.get(yearAgo);
    if (previous !== undefined && previous > 0) {
      const current = values.get(date)!;
      return { rate: Number(((current / previous - 1) * 100).toFixed(2)), period: date };
    }
  }
  throw new Error('No year-over-year observation was available');
}

async function fetchObserved(url: string): Promise<ObservedRate> {
  return latestYearlyRate(await fetchPublicText(url));
}

function unavailable(id: string, label: string, kind: SourceKind, detail: string, links: ProofLink[]): SourceCheck {
  return { id, label, kind, status: 'unavailable', detail, links };
}

function choice(id: string, label: string, rate: number): SourceCheck {
  return {
    id, label, kind: 'choice', status: 'choice',
    detail: `${pct(rate)} is a planner-selected withdrawal convention, not an observable market rate or an external quote. No external validation is claimed.`,
    links: [],
  };
}

async function checkMunicipal(values: Assumptions): Promise<SourceCheck> {
  const links = [{ label: 'FMS Bonds AAA municipal market yields', url: FMS_URL }];
  try {
    const text = htmlText(await fetchPublicText(FMS_URL));
    const date = text.match(/as of\s+(\d{1,2}\/\d{1,2}\/\d{4})/i)?.[1];
    const table = text.match(/AAA RATED MUNI BONDS.*?national\s+10 year\s+([\d.]+).*?national\s+30 year\s+([\d.]+)/i);
    if (!date || !table) throw new Error('AAA table not found');
    const ten = Number(table[1]);
    const thirty = Number(table[2]);
    const within = values.muniYield * 100 >= ten && values.muniYield * 100 <= thirty;
    return {
      id: 'muniYield', label: 'Municipal bond yield', kind: 'market', status: within ? 'reference' : 'different',
      detail: `FMS AAA table dated ${date}: 10-year ${percent(ten)}, 30-year ${percent(thirty)}. The model uses ${pct(values.muniYield)}${within ? ', within that reference range' : ', outside that reference range'}. FMS says these are informational yields, not transaction quotes.`,
      links,
    };
  } catch {
    return unavailable('muniYield', 'Municipal bond yield', 'market', `Live FMS retrieval failed. Packaged reference: 3.45% 10-year and 4.90% 30-year AAA yields dated December 3, 2026. No live match is claimed.`, links);
  }
}

async function checkGrowth(values: Assumptions): Promise<SourceCheck[]> {
  const links = [{ label: 'J.P. Morgan 2026 Long-Term Capital Market Assumptions', url: JPM_URL }];
  try {
    const text = htmlText(await fetchPublicText(JPM_URL));
    const match = text.match(/large cap equities.*?return\s+([\d.]+)%/i);
    if (!match) throw new Error('Forecast not found');
    const forecast = Number(match[1]);
    const make = (key: 'ppliGrowth' | 'eqGrowth', label: string): SourceCheck => ({
      id: key, label, kind: 'forecast', status: Math.abs(values[key] * 100 - forecast) < 0.005 ? 'match' : 'different',
      detail: `J.P. Morgan’s 10–15-year U.S. large-cap forecast is ${percent(forecast)}; the model uses ${pct(values[key])}. This verifies the forecast source, not a future return.`,
      links,
    });
    return [make('ppliGrowth', 'Policy growth before charges'), make('eqGrowth', 'Equity growth')];
  } catch {
    return [
      unavailable('ppliGrowth', 'Policy growth before charges', 'forecast', 'Live J.P. Morgan retrieval failed. Packaged forecast reference: 6.70% U.S. large-cap annual return over 10–15 years. This is not an observed return.', links),
      unavailable('eqGrowth', 'Equity growth', 'forecast', 'Live J.P. Morgan retrieval failed. Packaged forecast reference: 6.70% U.S. large-cap annual return over 10–15 years. This is not an observed return.', links),
    ];
  }
}

async function checkDividend(values: Assumptions): Promise<SourceCheck> {
  const links = [{ label: 'J.P. Morgan LTCMA dividend outlook', url: JPM_DIVIDEND_URL }];
  try {
    const text = htmlText(await fetchPublicText(JPM_DIVIDEND_URL));
    const match = text.match(/annualized\s+([\d.]+)%\s+contribution to returns/i);
    if (!match) throw new Error('Dividend forecast not found');
    const forecast = Number(match[1]);
    return {
      id: 'divYield', label: 'Equity dividends', kind: 'forecast', status: Math.abs(values.divYield * 100 - forecast) < 0.005 ? 'match' : 'different',
      detail: `J.P. Morgan forecasts an annualized ${percent(forecast)} dividend contribution; the model uses ${pct(values.divYield)}. This is a forecast contribution, not a current fund yield.`,
      links,
    };
  } catch {
    return unavailable('divYield', 'Equity dividends', 'forecast', 'Live J.P. Morgan retrieval failed. Packaged forecast reference: 1.70% annualized dividend contribution. This is not a current fund yield.', links);
  }
}

async function checkTax(values: Assumptions): Promise<SourceCheck> {
  const links = [
    { label: 'IRS Topic 409: 20% top net-capital-gain rate', url: IRS_GAINS_URL },
    { label: 'IRS Net Investment Income Tax: 3.8%', url: IRS_NIIT_URL },
  ];
  try {
    const [gainsHtml, niitHtml] = await Promise.all([fetchPublicText(IRS_GAINS_URL), fetchPublicText(IRS_NIIT_URL)]);
    const gains = htmlText(gainsHtml);
    const niit = htmlText(niitHtml);
    if (!/20%/.test(gains) || !/3\.8 percent/i.test(niit)) throw new Error('Tax components not found');
    return {
      id: 'ltcgRate', label: 'Federal stock-gain tax in taxable comparison', kind: 'tax', status: Math.abs(values.ltcgRate - 0.238) < 1e-9 ? 'match' : 'different',
      detail: `The linked IRS pages support 20% + 3.8% = 23.8%; the model uses ${pct(values.ltcgRate)}. Income thresholds, holding periods, exceptions, and state tax still apply.`,
      links,
    };
  } catch {
    return unavailable('ltcgRate', 'Federal stock-gain tax in taxable comparison', 'tax', 'Live IRS retrieval failed. Packaged tax-rule reference remains 20% + 3.8% = 23.8%. Open the official links to inspect the rules and thresholds.', links);
  }
}

export async function verifySources(values: Assumptions): Promise<SourceVerification> {
  const [pceResult, cpiResult] = await Promise.allSettled([fetchObserved(FRED_PCE_URL), fetchObserved(FRED_CPI_URL)]);
  const pce = pceResult.status === 'fulfilled' ? pceResult.value : null;
  const cpi = cpiResult.status === 'fulfilled' ? cpiResult.value : null;

  const inflationCheck: SourceCheck = pce ? {
    id: 'inflation', label: 'Observed PCE inflation used in model', kind: 'observed',
    status: Math.abs(values.inflation * 100 - pce.rate) < 0.005 ? 'match' : 'different',
    detail: `Latest retrieved PCE inflation: ${percent(pce.rate)} year over year for ${periodLabel(pce.period)}. The model uses ${pct(values.inflation)}. This is an observed reading, not a forecast.`,
    links: [{ label: 'FRED PCEPI observations and source', url: FRED_PCE_PROOF }],
  } : unavailable('inflation', 'Observed PCE inflation used in model', 'observed', 'Live FRED PCE retrieval failed. Packaged observation: 3.84% year over year for October 2026. No live match is claimed.', [{ label: 'FRED PCEPI observations and source', url: FRED_PCE_PROOF }]);

  const cpiCheck: SourceCheck = cpi ? {
    id: 'cpiObserved', label: 'Observed CPI inflation (comparison only)', kind: 'observed', status: 'reference',
    detail: `Latest retrieved CPI inflation: ${percent(cpi.rate)} year over year for ${periodLabel(cpi.period)}. CPI is shown for comparison; the model uses PCE.`,
    links: [{ label: 'FRED CPIAUCSL observations and source', url: FRED_CPI_PROOF }],
  } : unavailable('cpiObserved', 'Observed CPI inflation (comparison only)', 'observed', 'Live FRED CPI retrieval failed. Packaged comparison: 3.72% year over year for September 2026. No live match is claimed.', [{ label: 'FRED CPIAUCSL observations and source', url: FRED_CPI_PROOF }]);

  const [muni, growth, dividend, tax] = await Promise.all([checkMunicipal(values), checkGrowth(values), checkDividend(values), checkTax(values)]);
  return {
    observedPceRate: pce ? pce.rate / 100 : null,
    checks: [
      inflationCheck,
      cpiCheck,
      muni,
      growth[0],
      choice('ppliDraw', 'Policy yearly withdrawal rate', values.ppliDraw),
      growth[1],
      choice('eqDraw', 'Stock yearly withdrawal rate', values.eqDraw),
      dividend,
      tax,
    ],
  };
}
