import { CONTROL_OPTIONS, LAYOUT_OPTIONS, type ControlMode, type LayoutMode } from '../lib/options';

interface Props {
  layout: LayoutMode;
  setLayout: (mode: LayoutMode) => void;
  control: ControlMode;
  setControl: (mode: ControlMode) => void;
}

export default function DashboardOptions({ layout, setLayout, control, setControl }: Props) {
  return (
    <div className="hairline-card flex flex-wrap items-end gap-3 p-4" data-testid="dashboard-options">
      <div className="mr-2">
        <div className="font-display text-base font-semibold">View options</div>
        <p className="mt-0.5 text-[12px] text-muted-foreground">Switch layouts and controls without losing your plan.</p>
      </div>
      <label className="text-[12px] font-medium text-muted-foreground">Layout
        <select aria-label="Layout mode" value={layout} onChange={(e) => setLayout(e.target.value as LayoutMode)} className="mt-1 block min-w-56 rounded-md border border-input bg-card px-3 py-2 text-sm font-normal text-foreground">
          {LAYOUT_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
      </label>
      <label className="text-[12px] font-medium text-muted-foreground">Amount controls
        <select aria-label="Amount control mode" value={control} onChange={(e) => setControl(e.target.value as ControlMode)} className="mt-1 block min-w-56 rounded-md border border-input bg-card px-3 py-2 text-sm font-normal text-foreground">
          {CONTROL_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
      </label>
      <p className="max-w-[46ch] text-[12px] leading-relaxed text-muted-foreground">
        {LAYOUT_OPTIONS.find((option) => option.id === layout)?.description}<br />
        {CONTROL_OPTIONS.find((option) => option.id === control)?.description}
      </p>
    </div>
  );
}
