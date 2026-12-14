import type { ApiError } from '../../../../src/core/api';
import { formatErrorMessage } from '../strings';
import { Button, SectionMessage } from './ui';

export interface ErrorState {
  message?: string;
  error?: ApiError;
  retryable: boolean;
}

export function ErrorBanner({
  state,
  onRetry,
  onDismiss,
}: {
  state: ErrorState;
  onRetry?: () => void;
  onDismiss?: () => void;
}) {
  const text = state.error ? formatErrorMessage(state.error) : state.message ?? 'Something went wrong.';
  const hint = state.error?.hint;

  return (
    <SectionMessage
      appearance="danger"
      title="Action could not be completed"
      testId="error-banner"
      actions={
        <>
          {state.retryable && onRetry && (
            <Button variant="primary" testId="btn-error-retry" onClick={onRetry}>
              Retry
            </Button>
          )}
          {onDismiss && (
            <Button variant="secondary" onClick={onDismiss}>
              Dismiss
            </Button>
          )}
        </>
      }
    >
      <div>{text}</div>
      {hint && <div>{hint}</div>}
    </SectionMessage>
  );
}
