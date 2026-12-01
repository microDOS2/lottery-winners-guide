import type { StackResult } from '../lib/calc';

export default function MissingChoices({ result }: { result: StackResult }) {
  if (result.missing.length === 0) return null;
  return (
    <p className="rounded-md bg-accent px-3 py-2 text-sm leading-relaxed text-accent-foreground" role="status">
      <strong>Incomplete choices:</strong> {result.missing.join(', ')}. No value is selected for you, so the results are not a finished plan.
    </p>
  );
}
