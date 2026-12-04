import type { Assumptions } from './calc';

export const ASSUMPTION_REVIEW_DATE = 'December 4, 2026';
export const CALCULATION_CHECK_STORAGE_KEY = 'lotteryStack.lastCalculationCheck';

export function formatCalculationCheck(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' }).format(new Date(iso));
}

/** Packaged starting set. Live verification refreshes observed CPI; it never claims forecasts are observed returns. */
export const REVIEWED_ASSUMPTIONS: Assumptions = {
  muniYield: 0.04,
  ppliGrowth: 0.067,
  ppliDraw: 0.045,
  eqGrowth: 0.067,
  eqDraw: 0.035,
  divYield: 0.017,
  ltcgRate: 0.238,
  inflation: 0.0374,
};

export interface AssumptionSource {
  key: keyof Assumptions;
  label: string;
  editable: boolean;
  kind: 'observed' | 'market' | 'forecast' | 'tax' | 'choice';
  basis: string;
  asOf: string;
  links: Array<{ label: string; url: string }>;
}

const JPM_URL = 'https://am.jpmorgan.com/us/en/asset-management/institutional/about-us/media/press-releases/jp-morgan-releases-2026-long-term-capital-market-assumptions/';
const JPM_DETAIL_URL = 'https://www.jpmorgan.com/insights/markets-and-economy/top-market-takeaways/tmt-october-twenty-four-twenty-five';

export const ASSUMPTION_SOURCES: AssumptionSource[] = [
  {
    key: 'inflation', label: 'Observed CPI inflation used in model', editable: false, kind: 'observed',
    basis: 'Uses the latest reported year-over-year CPI inflation reading from the OECD, not a Federal Reserve target or an editable forecast. Packaged observation: 3.74% for September 2026. Verify current numbers checks for a newer reading; Update & verify applies it to the model.',
    asOf: 'Packaged observation: CPI September 2026; retrieved December 4, 2026',
    links: [
      { label: 'OECD CPI observations and API proof', url: 'https://sdmx.oecd.org/public/rest/data/OECD.SDD.TPS,DSD_PRICES@DF_PRICES_ALL,1.0/USA.M.N.CPI.PA._T.N.GY?startPeriod=2025-01&endPeriod=2026-12' },
    ],
  },
  {
    key: 'muniYield', label: 'Municipal bond yield', editable: true, kind: 'market',
    basis: 'A 4.0% ladder planning rate. The current AAA reference table shows 3.45% for 10 years and 4.90% for 30 years; the model sits inside that range rather than treating any bond or rate as guaranteed.',
    asOf: 'Market table dated December 3, 2026',
    links: [{ label: 'FMS Bonds AAA municipal market yields', url: 'https://www.fmsbonds.com/market-yields/' }],
  },
  {
    key: 'ppliGrowth', label: 'Policy growth before charges', editable: true, kind: 'forecast',
    basis: 'Uses the 6.7% U.S. large-cap long-term forecast as a public equity proxy. Actual insurance-dedicated funds, insurance company charges, and policy results will differ. This is a forecast, not an observed return.',
    asOf: '2026 Long-Term Capital Market Assumptions, 10–15-year horizon',
    links: [{ label: 'J.P. Morgan 2026 LTCMA', url: JPM_URL }],
  },
  {
    key: 'ppliDraw', label: 'Policy yearly withdrawal rate', editable: true, kind: 'choice',
    basis: 'A planner modeling choice, not an external quote or observable market rate. Real withdrawals, loans, interest, charges, modified endowment contract (MEC) status, and lapse risk require an insurance company illustration and professional review.',
    asOf: 'Model convention reviewed December 4, 2026',
    links: [],
  },
  {
    key: 'eqGrowth', label: 'Equity growth', editable: true, kind: 'forecast',
    basis: 'Uses J.P. Morgan’s 6.7% U.S. large-cap annual return assumption. It is a long-term forecast, not an observed return, a prediction for any one year, or a guarantee.',
    asOf: '2026 Long-Term Capital Market Assumptions, 10–15-year horizon',
    links: [{ label: 'J.P. Morgan 2026 LTCMA', url: JPM_URL }],
  },
  {
    key: 'eqDraw', label: 'Stock yearly withdrawal rate', editable: true, kind: 'choice',
    basis: 'A planner modeling choice, not an external quote or observable market rate. It assumes basis management, loss harvesting, and/or borrowing. It is not a promise that every withdrawal will be tax-free.',
    asOf: 'Model convention reviewed December 4, 2026',
    links: [],
  },
  {
    key: 'divYield', label: 'Equity dividends', editable: true, kind: 'forecast',
    basis: 'Uses the 1.7% dividend contribution in J.P. Morgan’s long-term U.S. large-cap outlook. This is a forecast contribution, not a quote for a fund’s current yield.',
    asOf: '2026 Long-Term Capital Market Assumptions',
    links: [{ label: 'J.P. Morgan LTCMA overview', url: JPM_DETAIL_URL }],
  },
  {
    key: 'ltcgRate', label: 'Federal stock-gain tax in taxable comparison', editable: false, kind: 'tax',
    basis: '23.8% combines a 20% top federal long-term capital-gains rate with the 3.8% net-investment-income surtax. Income thresholds, holding periods, exceptions, and state tax are handled separately.',
    asOf: 'Tax-rule references reviewed December 4, 2026',
    links: [
      { label: 'IRS Topic 409: capital gains', url: 'https://www.irs.gov/taxtopics/tc409' },
      { label: 'IRS Net Investment Income Tax', url: 'https://www.irs.gov/individuals/net-investment-income-tax' },
    ],
  },
];
