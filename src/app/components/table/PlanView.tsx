import { ParsedPlan, PLAN_HEADINGS } from '../../utils/plan-format';
import type { Wiki } from '../useWiki';
import WikiMarkdown, { WikiInline } from '../WikiMarkdown';
import { useT } from '../../i18n/lang';

interface PlanViewProps {
  plan: ParsedPlan;
  // The clue being written to the plan file
  pending: string | null;
  // After the recap is saved, ticks would end up in the next session's notes
  locked: boolean;
  onTick: (text: string, revealed: boolean) => void;
  linkProps: Wiki['linkProps'];
}

// Characters were reviewed while preparing: at the table they come last
const ORDER = [...PLAN_HEADINGS.filter(h => !['Characters', 'Strong start', 'Secrets and clues'].includes(h)), 'Characters'] as const;

export default function PlanView({ plan, pending, locked, onTick, linkProps }: PlanViewProps) {
  const t = useT();
  const clues = plan.clues.filter(c => c.mark !== 'discarded');
  const start = plan.sections['Strong start'].trim();
  const markdown = (body: string) => <WikiMarkdown body={body} title="" dmMode {...linkProps} />;

  return (
    <div className="plan">
      {start && <div className="plan-start">{markdown(start)}</div>}
      <div className="plan-columns">
        {clues.length > 0 && (
          <section>
            <h3>{t.x('Secrets and clues · {n}/{n2}', { n: clues.filter(c => c.mark === 'revealed').length, n2: clues.length })}</h3>
            {clues.map((clue, i) => (
              <div key={`${i}-${clue.text}`} className={`plan-clue${clue.mark === 'revealed' ? ' revealed' : ''}`}>
                <input
                  type="checkbox"
                  id={`clue-${i}`}
                  checked={clue.mark === 'revealed'}
                  disabled={locked || pending !== null}
                  onChange={e => onTick(clue.text, e.target.checked)}
                />
                <label htmlFor={`clue-${i}`}><WikiInline text={clue.text} {...linkProps} /></label>
              </div>
            ))}
          </section>
        )}
        {ORDER.filter(h => plan.sections[h].trim()).map(h => (
          <section key={h}>
            <h3>{t(h)}</h3>
            {markdown(plan.sections[h])}
          </section>
        ))}
        {plan.other.map((s, i) => (
          <section key={`other-${i}`}>
            <h3>{s.heading}</h3>
            {markdown(s.body)}
          </section>
        ))}
      </div>
    </div>
  );
}
