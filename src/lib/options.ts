export type LayoutMode = 'reports' | 'workspaces' | 'split' | 'goal' | 'scenario' | 'timeline' | 'table' | 'mobile';
export type ControlMode = 'hybrid' | 'log' | 'direct' | 'reverse' | 'presets';

export const LAYOUT_OPTIONS: Array<{ id: LayoutMode; label: string; description: string }> = [
  { id: 'reports', label: 'A · Reports first', description: 'Summary bar, compact choices, then the full 30-year schedule on one page.' },
  { id: 'workspaces', label: 'B · Three workspaces', description: 'Switch between Plan, 30-Year Schedule, and Compare without losing your inputs.' },
  { id: 'split', label: 'C · Controls left, results right', description: 'High-impact choices on the left and the live schedule on the right.' },
  { id: 'goal', label: 'D · Goal first', description: 'See what you have, what you want, the gap, and three ways to close it.' },
  { id: 'scenario', label: 'E · Scenario first', description: 'Your starting plan stays visible while you compare alternatives underneath.' },
  { id: 'timeline', label: 'F · Timeline first', description: 'Put purchases and named events directly on the projection timeline.' },
  { id: 'table', label: 'G · Table first', description: 'Exact numbers by default; optional visuals stay off unless you enable them.' },
  { id: 'mobile', label: 'H · Mobile-first summary', description: 'A compact verdict and next action before the detailed plan.' },
];

export const CONTROL_OPTIONS: Array<{ id: ControlMode; label: string; description: string }> = [
  { id: 'hybrid', label: 'A · Hybrid slider + number', description: 'Explore with a slider or type an exact amount. The maximum expands to your money.' },
  { id: 'log', label: 'B · Magnitude-stepped slider', description: 'Logarithmic scaling for values from thousands to billions, with an exact-entry option.' },
  { id: 'direct', label: 'C · Direct numeric entry', description: 'Formatted number entry with quick-pick amounts and no fixed cap.' },
  { id: 'reverse', label: 'D · Reverse target', description: 'Enter desired yearly cash and see the invested amount required to support it.' },
  { id: 'presets', label: 'E · Editable presets', description: 'Start from a flat, stepped, delayed, or one-time pattern and edit every amount.' },
];

export function loadLayoutMode(): LayoutMode {
  try {
    const value = localStorage.getItem('lotteryStack.layoutMode') as LayoutMode | null;
    return LAYOUT_OPTIONS.some((o) => o.id === value) ? value! : 'reports';
  } catch { return 'reports'; }
}

export function loadControlMode(): ControlMode {
  try {
    const value = localStorage.getItem('lotteryStack.controlMode') as ControlMode | null;
    return CONTROL_OPTIONS.some((o) => o.id === value) ? value! : 'hybrid';
  } catch { return 'hybrid'; }
}
