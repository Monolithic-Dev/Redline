import { useState } from 'react';
import { LIMITS_BULLETS, SUBMISSION_LIMITS_TEXT } from '../strings';

export { SUBMISSION_LIMITS_TEXT };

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
