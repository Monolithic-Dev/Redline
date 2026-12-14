import { useState } from 'react';
import type { ReactNode } from 'react';
import type { LozengeAppearance } from '../strings';
import { LIMITS_BULLETS } from '../strings';

export interface ButtonProps {
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'danger' | 'link';
  type?: 'button' | 'submit';
  disabled?: boolean;
  onClick?: () => void;
  testId?: string;
  ariaLabel?: string;
  title?: string;
  className?: string;
}

export function Button({
  children,
  variant = 'secondary',
  type = 'button',
  disabled = false,
  onClick,
  testId,
  ariaLabel,
  title,
  className,
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`rl-btn rl-btn--${variant}${className ? ` ${className}` : ''}`}
      disabled={disabled}
      onClick={onClick}
      data-testid={testId}
      aria-label={ariaLabel}
      title={title}
    >
      {children}
    </button>
  );
}

const LOZENGE_CLASS: Record<LozengeAppearance, string> = {
  default: 'rl-lozenge--neutral',
  inprogress: 'rl-lozenge--info',
  moved: 'rl-lozenge--warning',
  new: 'rl-lozenge--info',
  removed: 'rl-lozenge--danger',
  success: 'rl-lozenge--success',
};

export function Lozenge({
  children,
  appearance = 'default',
  testId,
}: {
  children: ReactNode;
  appearance?: LozengeAppearance;
  testId?: string;
}) {
  return (
    <span className={`rl-lozenge ${LOZENGE_CLASS[appearance]}`} data-testid={testId}>
      {children}
    </span>
  );
}

export function SectionMessage({
  appearance = 'info',
  title,
  children,
  testId,
  actions,
}: {
  appearance?: 'info' | 'warning' | 'danger' | 'success';
  title?: string;
  children?: ReactNode;
  testId?: string;
  actions?: ReactNode;
}) {
  const role = appearance === 'danger' ? 'alert' : 'status';
  return (
    <section className={`rl-banner rl-banner--${appearance}`} role={role} data-testid={testId}>
      {title && <strong>{title}</strong>}
      {children && <div>{children}</div>}
      {actions && <div className="rl-actions">{actions}</div>}
    </section>
  );
}

export function Spinner({ label = 'Loading…', testId }: { label?: string; testId?: string }) {
  return (
    <div className="rl-spinner" role="status" aria-live="polite" data-testid={testId}>
      <span className="rl-spinner__dot" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function LimitsLink() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <Button
        variant="link"
        testId="limits-link"
        onClick={() => setOpen((prev) => !prev)}
      >
        What Redline does not do
      </Button>
      {open && (
        <div className="rl-card" data-testid="limits-content">
          <strong>Limits and guarantees</strong>
          <ul>
            {LIMITS_BULLETS.map((bullet) => (
              <li key={bullet}>{bullet}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
