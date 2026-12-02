import type { ScenarioSlot } from '../sections/CalculatorView';

export default function ScenarioNoteEditor({ slot, onChange }: { slot: ScenarioSlot; onChange: (note: string) => void }) {
  const edited = slot.updatedAt ? new Date(slot.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : 'Not dated';
  return (
    <div className="rounded-md border border-input p-3">
      <label className="block text-[12.5px] font-medium">Note for {slot.name}
        <input
          aria-label={`Note for ${slot.name}`}
          value={slot.note ?? ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Why this setup? (optional)"
          className="mt-1 w-full rounded-md border border-input bg-card px-3 py-2 text-sm font-normal"
        />
      </label>
      <p className="mt-1 text-[12px] text-muted-foreground">Last edited: {edited}</p>
    </div>
  );
}
