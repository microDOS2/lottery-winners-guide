import { GLOSSARY } from '../lib/content';
import { SectionTitle } from '../components/widgets';
import { FlowDiagram } from '../components/viz';
import { useExplain } from '../explainNav';
import FirstYearChecklist from '../components/FirstYearChecklist';

export function GuideView() {
  return (
    <div className="mx-auto max-w-4xl space-y-10">
      <SectionTitle
        num="04"
        title={<>The first year, <span className="sig-italic">step by step</span></>}
        blurb="From winning to receiving tax-free income every month. The sequence matters as much as the pieces."
      />

      <div className="hairline-card p-5">
        <FlowDiagram compact />
      </div>

      <FirstYearChecklist />
    </div>
  );
}

export function GlossaryView() {
  const open = useExplain();
  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <SectionTitle
        num="07"
        title={<>Plain-English <span className="sig-italic">glossary</span></>}
        blurb="Every term on this site, translated. The longer why — the trade, the rates, what each plan gives up — is on Explanations."
      />
      <button type="button" onClick={() => open('trade')} className="text-sm font-medium text-primary underline cursor-pointer">
        Open Explanations
      </button>
      <dl className="grid gap-3 md:grid-cols-2">
        {GLOSSARY.map((g) => (
          <div key={g.term} className="hairline-card p-4">
            <dt className="font-display text-[15px] font-semibold">{g.term}</dt>
            <dd className="mt-1 text-[14px] leading-relaxed text-muted-foreground">{g.def}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
