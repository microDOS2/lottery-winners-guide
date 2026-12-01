import { useMemo } from 'react';
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  BarChart, Bar,
} from 'recharts';
import { fmt, fmtCompact, HORIZON } from '../lib/calc';
import { SCENARIO_COLORS, type ScenarioWithResult } from '../lib/scenarioTypes';

export type { ScenarioEntry, ScenarioWithResult } from '../lib/scenarioTypes';

const tipStyle = {
  backgroundColor: 'hsl(40 60% 99%)',
  border: '1px solid hsl(38 28% 86%)',
  borderRadius: 10,
  fontSize: 14,
  color: 'hsl(25 55% 10%)',
};

export function ScenarioLines({ scenarios, baselineLetter }: { scenarios: ScenarioWithResult[]; baselineLetter?: string }) {
  const data = useMemo(() => {
    const rows: Array<Record<string, number>> = [];
    for (let y = 1; y <= HORIZON; y++) {
      const row: Record<string, number> = { year: y };
      for (const s of scenarios) row[s.letter] = Math.round(s.result.projection[y - 1]?.end ?? 0);
      rows.push(row);
    }
    return rows;
  }, [scenarios]);

  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
        <CartesianGrid stroke="hsl(38 28% 90%)" vertical={false} />
        <XAxis dataKey="year" tick={{ fontSize: 12.5, fill: 'hsl(33 9% 38%)' }} tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis tickFormatter={(v: number) => fmtCompact(v)} tick={{ fontSize: 12.5, fill: 'hsl(33 9% 38%)' }} tickLine={false} axisLine={false} width={64} />
        <Tooltip contentStyle={tipStyle} formatter={(v: number, name: string) => [fmt(v), `Scenario ${name}`]} labelFormatter={(l) => `Year ${l}`} />
        <Legend iconType="plainline" formatter={(v: string) => <span style={{ color: 'hsl(25 55% 10%)', fontSize: 13 }}>Scenario {v}</span>} />
        {scenarios.map((s, i) => (
          <Line key={s.letter} type="monotone" dataKey={s.letter} stroke={SCENARIO_COLORS[i % 5]} strokeWidth={s.letter === baselineLetter ? 2.2 : s.best ? 3 : 1.8} dot={false} strokeOpacity={s.best ? 1 : 0.75} strokeDasharray={s.letter === baselineLetter ? '6 4' : undefined} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function ScenarioBars({ scenarios }: { scenarios: ScenarioWithResult[] }) {
  const data = scenarios.map((s) => ({
    name: s.letter,
    'Yearly cash estimate /yr': Math.round(s.result.capacity),
    [`Net worth @${HORIZON}y`]: Math.round(s.result.stackEnd),
    'Edge over taxable': Math.round(Math.max(0, s.result.advantage)),
  }));
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
        <CartesianGrid stroke="hsl(38 28% 90%)" vertical={false} />
        <XAxis dataKey="name" tick={{ fontSize: 12, fill: 'hsl(25 55% 10%)' }} tickLine={false} axisLine={false} tickMargin={8} />
        <YAxis tickFormatter={(v: number) => fmtCompact(v)} tick={{ fontSize: 12.5, fill: 'hsl(33 9% 38%)' }} tickLine={false} axisLine={false} width={64} />
        <Tooltip contentStyle={tipStyle} formatter={(v: number, name: string) => [fmt(v), name]} />
        <Legend formatter={(v: string) => <span style={{ color: 'hsl(25 55% 10%)', fontSize: 13 }}>{v}</span>} />
        <Bar dataKey="Yearly cash estimate /yr" fill="#E5604A" radius={[4, 4, 0, 0]} />
        <Bar dataKey={`Net worth @${HORIZON}y`} fill="#4C7A3F" radius={[4, 4, 0, 0]} />
        <Bar dataKey="Edge over taxable" fill="#D9A441" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
