import type { StackResult } from '../lib/calc';

export default function PlanHealth({ result }: { result: StackResult }) {
  const incomplete = result.missing.length > 0;
  const status = incomplete ? 'Incomplete choices' : result.depletedYear ? `Shortfall around year ${result.depletedYear}` : 'Ready for review';
  const className = incomplete || result.depletedYear ? 'border-destructive/50 text-destructive' : 'border-success/50 stat-good';
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-[12.5px]">
      <button
        type="button"
        title="Plan status only. It does not replace the projection. View the 30-year numbers."
        onClick={() => document.getElementById('reports-title')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
        className={`inline-flex rounded-full border px-2.5 py-1 font-medium cursor-pointer ${className}`}
        aria-label="Plan status. View the 30-year schedule"
      >
        Plan status: {status}
      </button>
      <span className="text-muted-foreground">Status only; the 30-year numbers explain why.</span>
    </div>
  );
}
