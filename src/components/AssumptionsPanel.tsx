import { useState } from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, Info, RefreshCw, XCircle } from 'lucide-react';
import { computeStack, DEFAULT_INPUTS, HORIZON, pct, type Assumptions, type Inputs } from '../lib/calc';
import { ASSUMPTION_REVIEW_DATE, ASSUMPTION_SOURCES, REVIEWED_ASSUMPTIONS, formatCalculationCheck } from '../lib/assumptionSources';
import { verifySources, type SourceCheck, type SourceKind, type SourceStatus } from '../lib/sourceVerification';

interface Props {
  inputs: Inputs;
  asm: Assumptions;
  setAsm: (a: Assumptions) => void;
  lastCalculationCheck: string | null;
  onCalculationCheck: () => void;
}

interface Check { label: string; detail: string; pass: boolean }
interface Report { checks: Check[]; sourceChecks: SourceCheck[]; changes: string[]; updated: boolean }

const KIND_LABELS: Record<SourceKind, string> = {
  observed: 'Observed data', market: 'Market reference', forecast: 'Forecast', tax: 'Tax rule', choice: 'Planning choice',
};
const STATUS_LABELS: Record<SourceStatus, string> = {
  match: 'Source matches', different: 'Different from source', reference: 'Reference / comparison', choice: 'Not externally verifiable', unavailable: 'Live source unavailable',
};

const STANDARD_RATE_MAX = 0.25;
const TAX_RATE_MAX = 1;

function rateMaximum(key: keyof Assumptions): number {
  return key === 'ltcgRate' ? TAX_RATE_MAX : STANDARD_RATE_MAX;
}

function observationMonth(iso: string): string {
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
}

function changesBetween(before: Assumptions, after: Assumptions): string[] {
  return ASSUMPTION_SOURCES.map(({ key, label }) => {
    if (Math.abs(before[key] - after[key]) < 1e-9) return null;
    return `${label}: ${pct(before[key], 2)} → ${pct(after[key], 2)}`;
  }).filter((line): line is string => !!line);
}

function verify(values: Assumptions, inputs: Inputs): Check[] {
  const result = computeStack(inputs, values);
  const rows = [...result.projection, ...result.baseline];
  const finiteRows = rows.every((row) => Object.values(row).every((v) => typeof v !== 'number' || Number.isFinite(v)));
  const continuous = result.projection.slice(0, -1).every((row, i) => Math.abs(row.end - result.projection[i + 1].begin) < 0.01)
    && result.baseline.slice(0, -1).every((row, i) => Math.abs(row.end - result.baseline[i + 1].begin) < 0.01);
  const taxWaterfall = Math.abs(result.gross - result.fedTax - result.stateTax - result.net) < 0.01;

  const zeroFee = computeStack({ ...DEFAULT_INPUTS, mode: 'balanced', amount: 100_000_000, spend: 0, annualAdmin: 0, ppliEnabled: false, ppliFeeMode: 'none', ppliFee: 0 }, values);
  const adminOnly = computeStack({ ...DEFAULT_INPUTS, mode: 'balanced', amount: 100_000_000, spend: 0, annualAdmin: 18_000, adminFeeMode: 'custom', ppliEnabled: false, ppliFeeMode: 'none', ppliFee: 0 }, values);
  const half = computeStack({ ...DEFAULT_INPUTS, mode: 'balanced', amount: 100_000_000, spend: 0, annualAdmin: 0, ppliEnabled: true, ppliFeeMode: 'rate', ppliFeeRate: 0.005 }, values);
  const typical = computeStack({ ...DEFAULT_INPUTS, mode: 'balanced', amount: 100_000_000, spend: 0, annualAdmin: 0, ppliEnabled: true, ppliFeeMode: 'rate', ppliFeeRate: 0.008 }, values);
  const feeBehavior = zeroFee.projection.every((row) => Math.abs(row.fees) < 0.01)
    && Math.abs(adminOnly.projection[1].fees - 18_000 * (1 + values.inflation)) < 0.01
    && typical.projection[1].fees > half.projection[1].fees
    && half.projection[1].fees > 0;

  const ratesValid = ASSUMPTION_SOURCES.every(({ key }) => {
    const value = values[key];
    return Number.isFinite(value) && value >= 0 && value <= rateMaximum(key);
  });
  return [
    { label: 'Rates are valid', detail: ratesValid ? 'Every rate is finite and within its displayed range.' : 'One or more rates is outside its displayed range.', pass: ratesValid },
    { label: 'Full horizon', detail: `Trust plan and taxable comparison each contain ${HORIZON} years.`, pass: result.projection.length === HORIZON && result.baseline.length === HORIZON },
    { label: 'No broken numbers', detail: 'No NaN, Infinity, or negative balances in either projection.', pass: finiteRows && rows.every((row) => row.begin >= 0 && row.end >= 0) },
    { label: 'Balances connect', detail: 'Every year ends with exactly what the next year begins with.', pass: continuous },
    { label: 'Tax waterfall reconciles', detail: 'Gross winnings minus federal and state tax equal the after-tax pool.', pass: taxWaterfall },
    { label: 'Fee behavior is correct', detail: '$0 stays $0; fixed fees inflate; percentage insurance charges scale correctly.', pass: feeBehavior },
  ];
}

function SourceCheckRow({ check }: { check: SourceCheck }) {
  const unavailable = check.status === 'unavailable';
  const different = check.status === 'different';
  return (
    <li className="border-t border-border/60 py-3 first:border-t-0 first:pt-0" data-testid={`source-check-${check.id}`}>
      <div className="flex items-start gap-2">
        {check.status === 'match' && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 stat-good" />}
        {different && <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />}
        {unavailable && <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />}
        {(check.status === 'reference' || check.status === 'choice') && <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <strong className="text-sm">{check.label}</strong>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] text-muted-foreground">{KIND_LABELS[check.kind]}</span>
            <span className={`text-[12px] font-medium ${different ? 'text-destructive' : unavailable ? 'text-amber-700' : 'text-muted-foreground'}`}>{STATUS_LABELS[check.status]}</span>
          </div>
          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{check.detail}</p>
          {check.links.length > 0 ? (
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[12.5px]">
              {check.links.map((link) => <a key={link.url} href={link.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary underline">Proof: {link.label}<ExternalLink className="h-3 w-3" /></a>)}
            </p>
          ) : <p className="mt-1 text-[12px] text-muted-foreground">No external source exists for this planner choice.</p>}
        </div>
      </div>
    </li>
  );
}

export default function AssumptionsPanel({ inputs, asm, setAsm, lastCalculationCheck, onCalculationCheck }: Props) {
  const [report, setReport] = useState<Report | null>(null);
  const [rateError, setRateError] = useState<{ key: keyof Assumptions; message: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [sourceCpiPeriod, setSourceCpiPeriod] = useState<string | null>(null);

  const runVerification = async (update: boolean) => {
    if (checking) return;
    setChecking(true);
    setActionError(null);
    try {
      const sourceReport = await verifySources(update ? REVIEWED_ASSUMPTIONS : asm);
      setSourceCpiPeriod(sourceReport.observedInflationPeriod);
      const next = update ? { ...REVIEWED_ASSUMPTIONS, inflation: sourceReport.observedInflationRate ?? REVIEWED_ASSUMPTIONS.inflation } : asm;
      const changes = update ? changesBetween(asm, next) : [];
      if (update) setAsm(next);
      setReport({ checks: verify(next, inputs), sourceChecks: sourceReport.checks, changes, updated: update });
      onCalculationCheck();
    } catch {
      setActionError('The source check could not be completed. Your saved rates were not changed. Please try again or open the official proof links below.');
    } finally {
      setChecking(false);
    }
  };

  const changeRate = (key: keyof Assumptions, value: number) => {
    setReport(null);
    const label = ASSUMPTION_SOURCES.find((source) => source.key === key)?.label ?? String(key);
    if (!Number.isFinite(value) || value < 0) {
      setRateError({ key, message: `${label} must be non-negative. Enter 0 or a positive percentage. Your previous ${pct(asm[key], 2)} remains in use.` });
      return;
    }
    const maximum = rateMaximum(key);
    if (value > maximum) {
      setRateError({ key, message: `${label} allows 0%–${maximum * 100}%. Your previous ${pct(asm[key], 2)} remains in use; nothing was recalculated.` });
      return;
    }
    setRateError(null);
    setAsm({ ...asm, [key]: value });
  };

  const differentSources = report?.sourceChecks.filter((check) => check.status === 'different').length ?? 0;
  const unavailableSources = report?.sourceChecks.filter((check) => check.status === 'unavailable').length ?? 0;

  return (
    <div className="hairline-card p-5 no-print" data-testid="assumptions-panel">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-semibold">Rates, observed data, and planning choices</h3>
          <p className="mt-1 max-w-[72ch] text-sm leading-relaxed text-muted-foreground">Observed inflation is not editable. Forecasts, tax rules, market references, and planner choices are labeled separately so they are not mistaken for observed facts.</p>
        </div>
        <span className="rounded-full bg-secondary px-3 py-1 text-[12px] text-muted-foreground">Rate set reviewed: {ASSUMPTION_REVIEW_DATE}</span>
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button type="button" disabled={checking} aria-busy={checking} onClick={() => runVerification(true)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground cursor-pointer disabled:cursor-wait disabled:opacity-70"><RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} />{checking ? 'Checking official sources…' : 'Update & verify'}</button>
        <button type="button" disabled={checking} onClick={() => runVerification(false)} className="min-h-11 rounded-md border border-input bg-card px-4 py-2.5 text-sm font-medium cursor-pointer disabled:cursor-wait disabled:opacity-70">{checking ? 'Checking official sources…' : 'Verify current numbers'}</button>
      </div>
      {rateError && <p role="alert" data-testid="rate-error" className="mt-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">{rateError.message}</p>}
      {actionError && <p role="alert" data-testid="source-action-error" className="mt-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">{actionError}</p>}

      {report && (
        <div className="mt-4 rounded-md border border-input p-4" role="status" aria-live="polite" data-testid="assumption-verification-report">
          <div className="flex items-center gap-2">
            {report.checks.every((c) => c.pass) ? <CheckCircle2 className="h-5 w-5 stat-good" /> : <XCircle className="h-5 w-5 text-destructive" />}
            <h4 className="font-display text-base font-semibold">{report.checks.filter((c) => c.pass).length}/{report.checks.length} arithmetic checks passed {report.updated ? 'after update' : 'for your current numbers'}</h4>
          </div>
          {report.updated && <div className="mt-3 text-sm"><strong>Values changed:</strong>{report.changes.length === 0 ? <span> None—you already had the reviewed set.</span> : <ul className="mt-1 list-disc pl-5 text-muted-foreground">{report.changes.map((line) => <li key={line}>{line}</li>)}</ul>}</div>}
          <ul className="mt-3 space-y-2">
            {report.checks.map((check) => <li key={check.label} className="flex items-start gap-2 text-sm">{check.pass ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 stat-good" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />}<div><strong>{check.label}:</strong> <span className="text-muted-foreground">{check.detail}</span></div></li>)}
          </ul>

          <div className="mt-5 border-t border-border pt-4" data-testid="external-source-report">
            <h5 className="font-display text-base font-semibold">External source checks</h5>
            <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">Each row separates the current source evidence from what the model uses. Forecasts and planning choices are not presented as observed reality.</p>
            {differentSources > 0 && <p className="mt-2 rounded-md bg-destructive/5 px-3 py-2 text-[13px] text-destructive">{differentSources} model {differentSources === 1 ? 'rate differs' : 'rates differ'} from the retrieved source. Review the red rows before relying on them.</p>}
            {unavailableSources > 0 && (
              <div data-testid="packaged-source-notice" className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-md bg-amber-50 px-3 py-2 text-[13px] text-amber-800">
                <p className="max-w-[72ch]">Using packaged references for {unavailableSources} unavailable live {unavailableSources === 1 ? 'source' : 'sources'}. No live match is claimed; official proof links remain available.</p>
                <button type="button" disabled={checking} onClick={() => runVerification(false)} className="min-h-11 rounded-md border border-amber-800/30 bg-card px-3 py-2 font-medium text-amber-900 cursor-pointer disabled:cursor-wait disabled:opacity-70">{checking ? 'Retrying…' : 'Retry live sources'}</button>
              </div>
            )}
            <ul className="mt-3">
              {report.sourceChecks.map((check) => <SourceCheckRow key={check.id} check={check} />)}
            </ul>
          </div>
          <p className="mt-3 text-[12.5px] leading-relaxed text-muted-foreground">Arithmetic checks verify model consistency. Source checks verify retrieved evidence, not future returns, insurance illustrations, or legal/tax outcomes.</p>
        </div>
      )}

      <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground" data-testid="panel-last-calculation-check">
        Last calculation check: {lastCalculationCheck ? <time dateTime={lastCalculationCheck}>{formatCalculationCheck(lastCalculationCheck)}</time> : 'Not run yet'}
      </p>
      <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">Both buttons check calculations and public sources. Update also applies the reviewed rates and latest observed CPI. OECD inflation is retrieved directly. Other public source URLs use the AllOrigins read-only relay because browsers block direct cross-site reads. Your planner inputs are never sent with these requests.</p>

      <div className="mt-5 space-y-5">
        {ASSUMPTION_SOURCES.map(({ key, label, editable, kind, basis, asOf, links }) => (
          <div key={key} className="border-t border-border/60 pt-4 first:border-t-0 first:pt-0">
            <label className="flex flex-wrap items-center justify-between gap-3 text-sm font-medium">
              <span>{label}<span className="ml-2 text-[12px] font-normal text-muted-foreground">({KIND_LABELS[kind]})</span>{key === 'inflation' && <span data-testid="cpi-observation-badge" className="ml-2 inline-flex rounded-full bg-secondary px-2 py-0.5 text-[11px] font-normal text-muted-foreground">{sourceCpiPeriod ? `Source observation: ${observationMonth(sourceCpiPeriod)}` : Math.abs(asm.inflation - REVIEWED_ASSUMPTIONS.inflation) < 1e-9 ? 'Packaged observation: September 2026' : 'Updated CPI saved — verify for observation month'}</span>}</span>
              <span className="flex flex-col items-end gap-1">
                <span className="flex items-center gap-2">
                  <input aria-label={`${label} percentage`} aria-describedby={`${key}-range`} aria-invalid={rateError?.key === key} type="number" step={0.1} min={0} max={rateMaximum(key) * 100} disabled={!editable || checking} value={+(asm[key] * 100).toFixed(2)} onChange={(e) => changeRate(key, (+e.target.value || 0) / 100)} className="min-h-11 w-28 rounded-md border border-input bg-card px-2 py-1.5 text-right font-num disabled:opacity-70" />
                  <span className="text-muted-foreground">%</span>
                </span>
                <span id={`${key}-range`} className="text-[11px] font-normal text-muted-foreground">{editable ? `Permitted range: 0–${rateMaximum(key) * 100}%` : 'Read only'}</span>
              </span>
            </label>
            <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">{basis}</p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
              <span className="font-medium text-foreground/80">Source:</span> {links.length > 0 ? links.map((link, i) => <span key={link.url}>{i > 0 && ' · '}<a href={link.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary underline">{link.label}<ExternalLink className="h-3 w-3" /></a></span>) : 'Planner modeling choice — no external quote'}
              <br />{asOf}.
            </p>
          </div>
        ))}
      </div>

    </div>
  );
}
