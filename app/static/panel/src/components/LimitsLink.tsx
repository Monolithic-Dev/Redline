import { useState } from 'react';
import { LIMITS_BULLETS } from '../strings';

export const SUBMISSION_LIMITS_TEXT =
  "Redline reviews changes that come through it. It cannot block edits made in Jira's editor, by automation, by other apps or by Atlassian's own tools; for protected issues it flags large losses afterwards.";

export function LimitsLink() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        className="rl-btn rl-btn--link"
        data-testid="limits-link"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        What Redline can and can&apos;t do
      </button>
      {open && (
        <section className="rl-card" data-testid="limits-content" aria-label="Limits and guarantees">
          <strong>Limits and guarantees</strong>
          <p>{SUBMISSION_LIMITS_TEXT}</p>
          <ul>
            {LIMITS_BULLETS.map((bullet) => (
              <li key={bullet}>{bullet}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
