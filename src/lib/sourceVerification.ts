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
  observedInflationRate: number | null;
  observedInflationPeriod: string | null;
}

interface ObservedRate { rate: number; period: string }

const OECD_CPI_URL = 'https://sdmx.oecd.org/public/rest/data/OECD.SDD.TPS,DSD_PRICES@DF_PRICES_ALL,1.0/USA.M.N.CPI.PA._T.N.GY?startPeriod=2025-01&endPeriod=2026-12';
const OECD_CPI_PROOF = 'https://sdmx.oecd.org/public/rest/data/OECD.SDD.TPS,DSD_PRICES@DF_PRICES_ALL,1.0/USA.M.N.CPI.PA._T.N.GY?startPeriod=2025-01&endPeriod=2026-12';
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

function latestCpiRate(csv: string): ObservedRate {
  const lines = csv.trim().split(/\r?\n/);
  const headers = lines.shift()?.split(',') ?? [];
  const periodIndex = headers.indexOf('TIME_PERIOD');
  const valueIndex = headers.indexOf('OBS_VALUE');
  if (periodIndex < 0 || valueIndex < 0) throw new Error('OECD observation columns were not found');
  const values: Array<ObservedRate> = [];
  for (const line of lines) {
    const columns = line.split(',');
    const period = columns[periodIndex];
    const raw = columns[valueIndex];
    if (!/^\d{4}-\d{2}$/.test(period) || !raw) continue;
    const value = Number(raw);
    if (Number.isFinite(value)) values.push({ rate: Number(value.toFixed(2)), period: `${period}-01` });
  }
  const latest = values.sort((a, b) => b.period.localeCompare(a.period))[0];
  if (!latest) throw new Error('No OECD CPI observation was available');
  return latest;
}

async function fetchObservedCpi(): Promise<ObservedRate> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(OECD_CPI_URL, { headers: { Accept: 'application/vnd.sdmx.data+csv;version=2.0' }, signal: controller.signal });
    if (!response.ok) throw new Error(`OECD returned HTTP ${response.status}`);
    return latestCpiRate(await response.text());
  } finally {
    window.clearTimeout(timeout);
  }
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
  const inflationResult = await Promise.allSettled([fetchObservedCpi()]);
  const observed = inflationResult[0].status === 'fulfilled' ? inflationResult[0].value : null;
  const proof = [{ label: 'OECD CPI observations and API proof', url: OECD_CPI_PROOF }];
  const inflationCheck: SourceCheck = observed ? {
    id: 'inflation', label: 'Observed CPI inflation used in model', kind: 'observed',
    status: Math.abs(values.inflation * 100 - observed.rate) < 0.005 ? 'match' : 'different',
    detail: `Latest retrieved OECD CPI inflation: ${percent(observed.rate)} year over year for ${periodLabel(observed.period)}. The model uses ${pct(values.inflation)}. This is an observed reading, not a forecast.`,
    links: proof,
  } : unavailable('inflation', 'Observed CPI inflation used in model', 'observed', 'Live OECD CPI retrieval failed. Packaged observation: 3.74% year over year for September 2026. No live match is claimed.', proof);

  const [muni, growth, dividend, tax] = await Promise.all([checkMunicipal(values), checkGrowth(values), checkDividend(values), checkTax(values)]);
  return {
    observedInflationRate: observed ? observed.rate / 100 : null,
    observedInflationPeriod: observed?.period ?? null,
    checks: [
      inflationCheck,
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
